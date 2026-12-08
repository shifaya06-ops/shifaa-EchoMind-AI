import { Type } from '@google/genai';
import { ai, assertGeminiConfigured } from './geminiClient.ts';
import {
  createUserMemory,
  listUserMemories,
  type MemoryCategory,
  type RankedMemory,
  searchMemories,
  upsertPreference,
} from './memoryEngine.ts';
import {
  type ConversationMessageInput,
  getUserPreferences,
  getUserTasks,
  upsertConversationSummary,
  createTask,
} from './chatStore.ts';

export interface IntelligenceOutput {
  reply: string;
  detectedLanguage: 'en' | 'ta' | 'mixed';
  intent: string;
  entities: Array<{ name: string; type: string }>;
  confidenceScore: number;
  confidenceReason: string;
  contradiction: {
    detected: boolean;
    memoryId?: number;
    previousFact: string;
    newClaim: string;
    explanation: string;
  } | null;
  extractedMemories: Array<{
    category: MemoryCategory;
    memoryKey: string;
    content: string;
    importance: number;
    entities: string[];
  }>;
  extractedPreferences: Array<{
    key: string;
    value: string;
    confidence: number;
  }>;
  extractedTasks: Array<{
    title: string;
    description: string;
    priority: 'low' | 'medium' | 'high';
    category: string;
    deadline: string | null;
    goalTag: string | null;
  }>;
  followUpQuestions: string[];
  conversationTitleSuggestion: string;
  summaryUpdate: {
    summaryText: string;
    keyTopics: string[];
    dominantIntent: string;
    patternInsight: string;
  };
}

export interface PipelineResult {
  reply: string;
  language: string;
  intent: string;
  entities: Array<{ name: string; type: string }>;
  confidenceScore: number;
  confidenceReason: string;
  contradictionDetail: {
    memoryId?: number;
    previousFact: string;
    newClaim: string;
    explanation: string;
    resolved?: boolean;
  } | null;
  memoryRefs: Array<{
    memoryId: number;
    category: string;
    content: string;
    similarity: number;
  }>;
  followUps: string[];
  createdTasks: Array<{
    id: number;
    title: string;
    priority: string;
    deadline: string | null;
    goalTag: string | null;
  }>;
  createdMemoriesCount: number;
  conversationTitleSuggestion: string;
}

const FREE_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

function isTransientModelError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

function isModelUnavailableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  return (
    status === 503 ||
    status === 404 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('not_found')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateIntelligenceJsonWithRetry(
  prompt: string,
  systemInstruction: string
): Promise<string> {
  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      reply: { type: Type.STRING },
      detectedLanguage: { type: Type.STRING },
      intent: { type: Type.STRING },
      entities: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            type: { type: Type.STRING },
          },
          required: ['name', 'type'],
        },
      },
      confidenceScore: { type: Type.NUMBER },
      confidenceReason: { type: Type.STRING },
      contradiction: {
        type: Type.OBJECT,
        properties: {
          detected: { type: Type.BOOLEAN },
          memoryId: { type: Type.INTEGER },
          previousFact: { type: Type.STRING },
          newClaim: { type: Type.STRING },
          explanation: { type: Type.STRING },
        },
        required: ['detected', 'previousFact', 'newClaim', 'explanation'],
      },
      extractedMemories: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            memoryKey: { type: Type.STRING },
            content: { type: Type.STRING },
            importance: { type: Type.INTEGER },
            entities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['category', 'memoryKey', 'content', 'importance', 'entities'],
        },
      },
      extractedPreferences: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            key: { type: Type.STRING },
            value: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
          },
          required: ['key', 'value', 'confidence'],
        },
      },
      extractedTasks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            priority: { type: Type.STRING },
            category: { type: Type.STRING },
            deadline: { type: Type.STRING },
            goalTag: { type: Type.STRING },
          },
          required: ['title', 'description', 'priority', 'category'],
        },
      },
      followUpQuestions: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      conversationTitleSuggestion: { type: Type.STRING },
      summaryUpdate: {
        type: Type.OBJECT,
        properties: {
          summaryText: { type: Type.STRING },
          keyTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
          dominantIntent: { type: Type.STRING },
          patternInsight: { type: Type.STRING },
        },
        required: ['summaryText', 'keyTopics', 'dominantIntent', 'patternInsight'],
      },
    },
    required: [
      'reply',
      'detectedLanguage',
      'intent',
      'entities',
      'confidenceScore',
      'confidenceReason',
      'contradiction',
      'extractedMemories',
      'extractedPreferences',
      'extractedTasks',
      'followUpQuestions',
      'conversationTitleSuggestion',
      'summaryUpdate',
    ],
  };

  let lastError: unknown = null;

  for (const modelName of FREE_GEMINI_MODELS) {
    const delays = [0, 800, 1800, 3200];
    for (let attempt = 0; attempt < delays.length; attempt++) {
      if (delays[attempt] > 0) {
        const jitter = Math.floor(Math.random() * 250);
        await sleep(delays[attempt] + jitter);
      }

      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
          },
        });

        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('EMPTY_MODEL_RESPONSE');
        }
        return text;
      } catch (err) {
        lastError = err;
        console.warn(
          `Gemini attempt ${attempt + 1}/${delays.length} failed on ${modelName}:`,
          (err as any)?.message || err
        );

        // Retry only on transient 503/429/network errors or empty response
        if (
          isTransientModelError(err) ||
          (err as any)?.message === 'EMPTY_MODEL_RESPONSE'
        ) {
          continue;
        }
        // Non-transient error (e.g. invalid API key 400/403)
        if (!isModelUnavailableError(err)) {
          throw err;
        }
      }
    }

    // If model is still 503/unavailable after retries, continue loop to next supported free-tier model
    if (!isModelUnavailableError(lastError)) {
      break;
    }
  }

  throw lastError;
}

export async function runConversationalIntelligence(params: {
  userId: number;
  conversationId: number;
  userMessage: string;
  preferredLanguage: string;
  recentMessages: ConversationMessageInput[];
}): Promise<PipelineResult> {
  assertGeminiConfigured();

  const [relevantMemories, allRecentMemories, preferences, openTasks] =
    await Promise.all([
      searchMemories(params.userId, params.userMessage, 8),
      listUserMemories(params.userId),
      getUserPreferences(params.userId),
      getUserTasks(params.userId),
    ]);

  const seenIds = new Set<number>();
  const contextMemories: RankedMemory[] = [];
  for (const m of relevantMemories) {
    seenIds.add(m.id);
    contextMemories.push(m);
  }
  for (const m of allRecentMemories.slice(0, 12)) {
    if (!seenIds.has(m.id)) {
      seenIds.add(m.id);
      contextMemories.push({
        id: m.id,
        category: m.category,
        memoryKey: m.memoryKey,
        content: m.content,
        importance: m.importance,
        entities: m.entitiesJson || [],
        similarity: 0.4,
        createdAt: m.createdAt,
      });
    }
  }

  const languageDirective =
    params.preferredLanguage === 'ta'
      ? 'Respond fluently in Tamil (தமிழ்). You may retain technical nouns in English when natural.'
      : params.preferredLanguage === 'en'
      ? 'Respond in clear, natural English.'
      : 'Detect the user language (English, Tamil தமிழ், or mixed Tanglish) and reply in the same language naturally.';

  const memoryBlock = contextMemories.length
    ? contextMemories
        .map(
          (m) =>
            `[ID:${m.id} | ${m.category} | importance:${m.importance}] ${m.memoryKey}: ${m.content}`
        )
        .join('\n')
    : 'No saved memories yet.';

  const prefBlock = preferences.length
    ? preferences
        .map((p) => `- ${p.preferenceKey}: ${p.preferenceValue}`)
        .join('\n')
    : 'No explicit preferences recorded yet.';

  const taskBlock = openTasks.length
    ? openTasks
        .slice(0, 10)
        .map(
          (t) =>
            `- [${t.status}] ${t.title}${t.deadline ? ` (due ${t.deadline})` : ''}`
        )
        .join('\n')
    : 'No active tasks.';

  const historyBlock = params.recentMessages.length
    ? params.recentMessages
        .slice(-12)
        .map((m) => `${m.role === 'user' ? 'User' : 'EchoMind'}: ${m.content}`)
        .join('\n')
    : 'New conversation.';

  const systemInstruction = `You are EchoMind AI, a self-learning conversational intelligence assistant.
Core capabilities you execute on every turn:
1. Natural, personalized, deeply helpful dialogue grounded in retrieved long-term memory and active tasks.
2. ${languageDirective}
3. Intent recognition & named entity extraction.
4. Contradiction detection: Carefully compare the user's newest message against the Saved Memories and Preferences below. If the user's message directly contradicts an existing saved fact, preference, date, deadline, dietary rule, location, or decision, set contradiction.detected = true, reference the exact conflicting memoryId (if any) and previousFact, explain the conflict tactfully inside your reply, and ask how they'd like to resolve it. Do NOT invent contradictions when none exist.
5. Four-tier memory extraction: Extract genuinely memorable facts/updates from the user's message into:
   - short_term: active session focus or transient context
   - episodic: events, meetings, experiences, timelines
   - semantic: enduring personal facts, skills, background, relationships, preferences
   - task: commitments, deliverables, goals, deadlines
   Only extract clear, non-redundant facts worth remembering. If none, return an empty array.
6. Conversation-to-task automation: Whenever the user states an action item, goal, reminder, or deadline, extract structured tasks in extractedTasks (ISO date YYYY-MM-DD or clear deadline string if mentioned, else null).
7. Confidence calibration: Provide confidenceScore (0.0 to 1.0) and a brief, honest confidenceReason based on available context and factual certainty.
8. Follow-up generation: Provide 2 to 3 crisp, relevant follow-up questions/prompts the user might ask next.
9. Conversation summarization: Provide an updated rolling summary, keyTopics, dominantIntent, and a brief conversational patternInsight.`;

  const prompt = `### Saved Long-Term Memories
${memoryBlock}

### User Preferences
${prefBlock}

### Active Tasks & Goals
${taskBlock}

### Recent Session Context
${historyBlock}

### Latest User Message
${params.userMessage}`;

  const rawText = await generateIntelligenceJsonWithRetry(prompt, systemInstruction);
  const parsed = JSON.parse(rawText) as IntelligenceOutput;

  let createdMemoriesCount = 0;
  const validCategories = new Set<string>([
    'short_term',
    'episodic',
    'semantic',
    'task',
  ]);
  for (const mem of (parsed.extractedMemories || []).slice(0, 4)) {
    if (!mem.content?.trim()) continue;
    const cat: MemoryCategory = validCategories.has(mem.category)
      ? (mem.category as MemoryCategory)
      : 'semantic';
    await createUserMemory({
      userId: params.userId,
      category: cat,
      memoryKey: mem.memoryKey || 'User insight',
      content: mem.content.trim(),
      importance: mem.importance || 6,
      entities: mem.entities || [],
      sourceConversationId: params.conversationId,
    });
    createdMemoriesCount++;
  }

  for (const pref of (parsed.extractedPreferences || []).slice(0, 3)) {
    if (!pref.key?.trim() || !pref.value?.trim()) continue;
    await upsertPreference(
      params.userId,
      pref.key.trim(),
      pref.value.trim(),
      Math.min(1, Math.max(0.1, pref.confidence || 0.85))
    );
  }

  const createdTasks: PipelineResult['createdTasks'] = [];
  const validPriorities = new Set(['low', 'medium', 'high']);
  for (const t of (parsed.extractedTasks || []).slice(0, 3)) {
    if (!t.title?.trim()) continue;
    const priority = validPriorities.has(t.priority) ? t.priority : 'medium';
    const saved = await createTask({
      userId: params.userId,
      conversationId: params.conversationId,
      title: t.title.trim(),
      description: t.description?.trim() || '',
      priority,
      category: t.category?.trim() || 'Action',
      deadline: t.deadline?.trim() || null,
      goalTag: t.goalTag?.trim() || null,
    });
    createdTasks.push({
      id: saved.id,
      title: saved.title,
      priority: saved.priority,
      deadline: saved.deadline,
      goalTag: saved.goalTag,
    });
  }

  if (parsed.summaryUpdate?.summaryText) {
    await upsertConversationSummary({
      conversationId: params.conversationId,
      userId: params.userId,
      summaryText: parsed.summaryUpdate.summaryText,
      keyTopics: parsed.summaryUpdate.keyTopics || [],
      dominantIntent: parsed.summaryUpdate.dominantIntent || parsed.intent || 'general',
      patternInsight: parsed.summaryUpdate.patternInsight || '',
      messageCount: params.recentMessages.length + 2,
    });
  }

  const contradictionDetail =
    parsed.contradiction && parsed.contradiction.detected
      ? {
          memoryId: parsed.contradiction.memoryId,
          previousFact: parsed.contradiction.previousFact,
          newClaim: parsed.contradiction.newClaim,
          explanation: parsed.contradiction.explanation,
          resolved: false,
        }
      : null;

  const memoryRefs = relevantMemories.slice(0, 4).map((m) => ({
    memoryId: m.id,
    category: m.category,
    content: m.content,
    similarity: m.similarity,
  }));

  return {
    reply: parsed.reply || 'I have processed your message.',
    language: parsed.detectedLanguage || 'en',
    intent: parsed.intent || 'general',
    entities: parsed.entities || [],
    confidenceScore: Math.min(1, Math.max(0.1, parsed.confidenceScore || 0.85)),
    confidenceReason:
      parsed.confidenceReason || 'Based on active session and stored memory context.',
    contradictionDetail,
    memoryRefs,
    followUps: (parsed.followUpQuestions || []).slice(0, 3),
    createdTasks,
    createdMemoriesCount,
    conversationTitleSuggestion: parsed.conversationTitleSuggestion || '',
  };
}
