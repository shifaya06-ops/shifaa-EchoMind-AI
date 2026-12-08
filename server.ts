import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { type AuthRequest, createRateLimiter, requireAuth } from './src/middleware/auth.ts';
import { db } from './src/db/index.ts';
import { users } from './src/db/schema.ts';
import {
  clearConversationMessages,
  createConversation,
  createTask,
  deleteConversation,
  deleteTask,
  deleteUserPreference,
  getAnalyticsData,
  getConversationForUser,
  getUserPreferences,
  getUserTasks,
  insertMessage,
  listConversationMessages,
  listUserConversations,
  resolveMessageContradiction,
  updateConversationTitle,
  updateTask,
  buildKnowledgeGraphData,
} from './src/services/chatStore.ts';
import {
  createUserMemory,
  deleteUserMemory,
  listUserMemories,
  type MemoryCategory,
  searchMemories,
  updateUserMemory,
} from './src/services/memoryEngine.ts';
import { runConversationalIntelligence } from './src/services/intelligencePipeline.ts';
import { ai, assertGeminiConfigured, ttsAi } from './src/services/geminiClient.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '8mb' }));

const chatRateLimiter = createRateLimiter(25, 60_000);
const audioRateLimiter = createRateLimiter(20, 60_000);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'echomind-ai' });
});

// Profile & Settings
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

const updateSettingsSchema = z.object({
  preferredLanguage: z.enum(['auto', 'en', 'ta']).optional(),
  voiceAutoSpeak: z.boolean().optional(),
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }

    const userId = req.dbUser!.id;
    const [updated] = await db
      .update(users)
      .set(parsed.data)
      .where(eq(users.id, userId))
      .returning();

    res.json({ user: updated });
  } catch (error: any) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: error.message || 'Failed to update settings.' });
  }
});

// Conversations
app.get('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await listUserConversations(req.dbUser!.id);
    res.json({ conversations: list });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load conversations.' });
  }
});

const createConversationSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  language: z.enum(['auto', 'en', 'ta']).optional(),
});

app.post('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createConversationSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation data.' });
      return;
    }
    const conv = await createConversation(
      req.dbUser!.id,
      parsed.data.title || 'New Conversation',
      parsed.data.language || 'en'
    );
    res.status(201).json({ conversation: conv });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create conversation.' });
  }
});

app.delete('/api/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const ok = await deleteConversation(req.dbUser!.id, id);
    if (!ok) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete conversation.' });
  }
});

app.delete(
  '/api/conversations/:id/messages',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const ok = await clearConversationMessages(req.dbUser!.id, id);
      if (!ok) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ cleared: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to clear chat.' });
    }
  }
);

app.get(
  '/api/conversations/:id/messages',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const data = await listConversationMessages(req.dbUser!.id, id);
      if (!data) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to load messages.' });
    }
  }
);

const sendMessageSchema = z.object({
  content: z.string().min(1).max(6000),
  language: z.enum(['auto', 'en', 'ta']).optional(),
});

function formatFriendlyGeminiError(error: unknown): {
  status: number;
  message: string;
} {
  const raw = String((error as any)?.message || error || '');
  const lower = raw.toLowerCase();
  const code = Number((error as any)?.status || (error as any)?.code || 0);

  if (
    code === 503 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message:
        'Gemini AI is temporarily experiencing high demand. Please retry in a few seconds.',
    };
  }
  if (code === 429 || lower.includes('429') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      message:
        'Gemini free-tier request limit reached for the moment. Please wait a few seconds and try again.',
    };
  }
  if (
    code === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('gemini_api_key')
  ) {
    return {
      status: 500,
      message:
        'Gemini API key configuration issue. Please verify your key in Settings > Secrets.',
    };
  }
  if (lower.includes('empty_model_response') || lower.includes('unexpected token')) {
    return {
      status: 502,
      message:
        'Gemini AI returned an incomplete response. Please try sending your message again.',
    };
  }
  return {
    status: 500,
    message:
      'Unable to get a response from Gemini AI right now. Please try again shortly.',
  };
}

app.post(
  '/api/conversations/:id/messages',
  requireAuth,
  chatRateLimiter,
  async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params.id);
      if (!Number.isInteger(convId) || convId <= 0) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }

      const parsed = sendMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Message content is required (1–6000 chars).' });
        return;
      }

      const userId = req.dbUser!.id;
      const convData = await listConversationMessages(userId, convId);
      if (!convData) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }

      const userContent = parsed.data.content.trim();
      const langSetting = parsed.data.language || req.dbUser!.preferredLanguage || 'auto';

      const recentHistory = convData.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const pipeline = await runConversationalIntelligence({
        userId,
        conversationId: convId,
        userMessage: userContent,
        preferredLanguage: langSetting,
        recentMessages: recentHistory,
      });

      const savedUserMsg = await insertMessage({
        conversationId: convId,
        userId,
        role: 'user',
        content: userContent,
        language: pipeline.language,
        intent: pipeline.intent,
        entities: pipeline.entities,
      });

      const savedAssistantMsg = await insertMessage({
        conversationId: convId,
        userId,
        role: 'assistant',
        content: pipeline.reply,
        language: pipeline.language,
        intent: pipeline.intent,
        entities: pipeline.entities,
        confidenceScore: pipeline.confidenceScore,
        confidenceReason: pipeline.confidenceReason,
        contradictionFlag: Boolean(pipeline.contradictionDetail),
        contradictionDetail: pipeline.contradictionDetail,
        memoryRefs: pipeline.memoryRefs,
        followUps: pipeline.followUps,
      });

      if (
        convData.conversation.title === 'New Conversation' &&
        pipeline.conversationTitleSuggestion
      ) {
        await updateConversationTitle(
          userId,
          convId,
          pipeline.conversationTitleSuggestion,
          pipeline.language
        );
      }

      res.json({
        userMessage: savedUserMsg,
        assistantMessage: savedAssistantMsg,
        createdTasks: pipeline.createdTasks,
        createdMemoriesCount: pipeline.createdMemoriesCount,
        conversationTitle:
          convData.conversation.title === 'New Conversation' &&
          pipeline.conversationTitleSuggestion
            ? pipeline.conversationTitleSuggestion
            : convData.conversation.title,
      });
    } catch (error: unknown) {
      console.error('Chat pipeline error:', error);
      const friendly = formatFriendlyGeminiError(error);
      res.status(friendly.status).json({ error: friendly.message });
    }
  }
);

// Contradiction resolution
const resolveContradictionSchema = z.object({
  messageId: z.number().int().positive(),
  action: z.enum(['update_memory', 'dismiss']),
  memoryId: z.number().int().positive().optional(),
  newContent: z.string().min(1).max(1000).optional(),
});

app.post(
  '/api/contradictions/resolve',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const parsed = resolveContradictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid contradiction resolution payload.' });
        return;
      }
      const userId = req.dbUser!.id;
      if (
        parsed.data.action === 'update_memory' &&
        parsed.data.memoryId &&
        parsed.data.newContent
      ) {
        await updateUserMemory(userId, parsed.data.memoryId, {
          content: parsed.data.newContent,
        });
      }
      const updatedMessage = await resolveMessageContradiction(
        userId,
        parsed.data.messageId
      );
      res.json({ resolved: true, message: updatedMessage });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to resolve conflict.' });
    }
  }
);

// Memories
app.get('/api/memories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const category =
      typeof req.query.category === 'string' ? req.query.category : undefined;
    const memories = await listUserMemories(req.dbUser!.id, category);
    res.json({ memories });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load memories.' });
  }
});

const memoryCreateSchema = z.object({
  category: z.enum(['short_term', 'episodic', 'semantic', 'task']),
  memoryKey: z.string().min(1).max(120),
  content: z.string().min(1).max(2000),
  importance: z.number().int().min(1).max(10).optional(),
  entities: z.array(z.string()).optional(),
});

app.post('/api/memories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = memoryCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid memory payload.' });
      return;
    }
    const created = await createUserMemory({
      userId: req.dbUser!.id,
      category: parsed.data.category as MemoryCategory,
      memoryKey: parsed.data.memoryKey,
      content: parsed.data.content,
      importance: parsed.data.importance,
      entities: parsed.data.entities,
    });
    res.status(201).json({ memory: created });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to save memory.' });
  }
});

const memoryUpdateSchema = z.object({
  category: z.enum(['short_term', 'episodic', 'semantic', 'task']).optional(),
  memoryKey: z.string().min(1).max(120).optional(),
  content: z.string().min(1).max(2000).optional(),
  importance: z.number().int().min(1).max(10).optional(),
});

app.patch('/api/memories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    const parsed = memoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid memory update payload.' });
      return;
    }
    const updated = await updateUserMemory(req.dbUser!.id, id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }
    res.json({ memory: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update memory.' });
  }
});

app.delete('/api/memories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    const ok = await deleteUserMemory(req.dbUser!.id, id);
    if (!ok) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete memory.' });
  }
});

app.post('/api/memories/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }
    const results = await searchMemories(req.dbUser!.id, query, 12);
    res.json({ results });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Semantic search failed.' });
  }
});

// Preferences
app.get('/api/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const preferences = await getUserPreferences(req.dbUser!.id);
    res.json({ preferences });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load preferences.' });
  }
});

app.delete('/api/preferences/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid preference ID.' });
      return;
    }
    const ok = await deleteUserPreference(req.dbUser!.id, id);
    if (!ok) {
      res.status(404).json({ error: 'Preference not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to remove preference.' });
  }
});

// Tasks & Goals
app.get('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await getUserTasks(req.dbUser!.id);
    res.json({ tasks: list });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load tasks.' });
  }
});

const taskCreateSchema = z.object({
  title: z.string().min(1).max(180),
  description: z.string().max(1000).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  category: z.string().max(60).optional(),
  deadline: z.string().max(60).nullable().optional(),
  goalTag: z.string().max(80).nullable().optional(),
});

app.post('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = taskCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid task payload.' });
      return;
    }
    const created = await createTask({
      userId: req.dbUser!.id,
      ...parsed.data,
    });
    res.status(201).json({ task: created });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create task.' });
  }
});

const taskUpdateSchema = z.object({
  title: z.string().min(1).max(180).optional(),
  description: z.string().max(1000).optional(),
  status: z.enum(['pending', 'in_progress', 'completed']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  deadline: z.string().max(60).nullable().optional(),
  goalTag: z.string().max(80).nullable().optional(),
});

app.patch('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const parsed = taskUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid task update payload.' });
      return;
    }
    const updated = await updateTask(req.dbUser!.id, id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ task: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update task.' });
  }
});

app.delete('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const ok = await deleteTask(req.dbUser!.id, id);
    if (!ok) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete task.' });
  }
});

// Analytics & Knowledge Graph
app.get('/api/analytics', requireAuth, async (req: AuthRequest, res) => {
  try {
    const analytics = await getAnalyticsData(req.dbUser!.id);
    res.json(analytics);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load analytics.' });
  }
});

app.get('/api/knowledge-graph', requireAuth, async (req: AuthRequest, res) => {
  try {
    const label = req.dbUser!.displayName || req.dbUser!.email.split('@')[0];
    const graph = await buildKnowledgeGraphData(req.dbUser!.id, label);
    res.json(graph);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to build knowledge graph.' });
  }
});

// Voice Transcription & Speech Synthesis
const transcribeSchema = z.object({
  audioBase64: z.string().min(10),
  mimeType: z.string().default('audio/webm'),
});

app.post(
  '/api/audio/transcribe',
  requireAuth,
  audioRateLimiter,
  async (req: AuthRequest, res) => {
    try {
      assertGeminiConfigured();
      const parsed = transcribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid audio data is required.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: parsed.data.mimeType,
                data: parsed.data.audioBase64,
              },
            },
            {
              text: 'Transcribe this spoken audio accurately in its original language (English or Tamil). Return only the transcribed text.',
            },
          ],
        },
      });

      res.json({ transcript: (response.text || '').trim() });
    } catch (error: any) {
      console.error('Audio transcription failed:', error);
      res.status(500).json({ error: error.message || 'Audio transcription failed.' });
    }
  }
);

const speakSchema = z.object({
  text: z.string().min(1).max(2500),
});

app.post(
  '/api/audio/speak',
  requireAuth,
  audioRateLimiter,
  async (req: AuthRequest, res) => {
    try {
      assertGeminiConfigured();
      const parsed = speakSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Text is required for speech output.' });
        return;
      }

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: parsed.data.text,
                speechMetadata: {
                  style: 'Warm, intelligent, natural conversational assistant',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'Speech synthesis returned no audio.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (error: any) {
      console.error('Speech synthesis failed:', error);
      res.status(500).json({ error: error.message || 'Speech synthesis failed.' });
    }
  }
);

// Check active conversation helper for validation
app.get('/api/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const conv = await getConversationForUser(req.dbUser!.id, id);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ conversation: conv });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load conversation.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EchoMind AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
