import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  type ContradictionDetail,
  conversationSummaries,
  conversations,
  type MemoryReference,
  type MessageEntity,
  messages,
  tasks,
  userMemories,
  userPreferences,
} from '../db/schema.ts';

export interface ConversationMessageInput {
  role: string;
  content: string;
}

export async function listUserConversations(userId: number) {
  try {
    return await db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, userId))
      .orderBy(desc(conversations.updatedAt));
  } catch (error) {
    console.error('Failed to list conversations:', error);
    throw new Error('Failed to load conversations.', { cause: error });
  }
}

export async function createConversation(
  userId: number,
  title = 'New Conversation',
  language = 'en'
) {
  try {
    const [created] = await db
      .insert(conversations)
      .values({ userId, title, language })
      .returning();
    return created;
  } catch (error) {
    console.error('Failed to create conversation:', error);
    throw new Error('Failed to create conversation.', { cause: error });
  }
}

export async function getConversationForUser(userId: number, conversationId: number) {
  try {
    const rows = await db
      .select()
      .from(conversations)
      .where(
        and(eq(conversations.id, conversationId), eq(conversations.userId, userId))
      )
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to get conversation:', error);
    throw new Error('Failed to load conversation.', { cause: error });
  }
}

export async function updateConversationTitle(
  userId: number,
  conversationId: number,
  title: string,
  language?: string
) {
  try {
    await db
      .update(conversations)
      .set({
        title: title.slice(0, 120),
        ...(language ? { language } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(conversations.id, conversationId), eq(conversations.userId, userId))
      );
  } catch (error) {
    console.error('Failed to update conversation:', error);
    throw new Error('Failed to update conversation.', { cause: error });
  }
}

export async function deleteConversation(userId: number, conversationId: number) {
  try {
    const deleted = await db
      .delete(conversations)
      .where(
        and(eq(conversations.id, conversationId), eq(conversations.userId, userId))
      )
      .returning({ id: conversations.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete conversation:', error);
    throw new Error('Failed to delete conversation.', { cause: error });
  }
}

export async function clearConversationMessages(
  userId: number,
  conversationId: number
) {
  try {
    const conv = await getConversationForUser(userId, conversationId);
    if (!conv) return false;

    await db
      .delete(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.userId, userId)
        )
      );
    await db
      .delete(conversationSummaries)
      .where(
        and(
          eq(conversationSummaries.conversationId, conversationId),
          eq(conversationSummaries.userId, userId)
        )
      );
    await db
      .update(conversations)
      .set({ title: 'New Conversation', updatedAt: new Date() })
      .where(eq(conversations.id, conversationId));
    return true;
  } catch (error) {
    console.error('Failed to clear chat:', error);
    throw new Error('Failed to clear conversation.', { cause: error });
  }
}

export async function listConversationMessages(
  userId: number,
  conversationId: number
) {
  try {
    const conv = await getConversationForUser(userId, conversationId);
    if (!conv) return null;

    const rows = await db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.userId, userId)
        )
      )
      .orderBy(asc(messages.createdAt), asc(messages.id));

    const summaryRows = await db
      .select()
      .from(conversationSummaries)
      .where(
        and(
          eq(conversationSummaries.conversationId, conversationId),
          eq(conversationSummaries.userId, userId)
        )
      )
      .limit(1);

    return {
      conversation: conv,
      messages: rows,
      summary: summaryRows[0] ?? null,
    };
  } catch (error) {
    console.error('Failed to list messages:', error);
    throw new Error('Failed to load conversation messages.', { cause: error });
  }
}

export async function insertMessage(input: {
  conversationId: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  language?: string;
  intent?: string | null;
  entities?: MessageEntity[];
  confidenceScore?: number | null;
  confidenceReason?: string | null;
  contradictionFlag?: boolean;
  contradictionDetail?: ContradictionDetail | null;
  memoryRefs?: MemoryReference[];
  followUps?: string[];
}) {
  try {
    const [created] = await db
      .insert(messages)
      .values({
        conversationId: input.conversationId,
        userId: input.userId,
        role: input.role,
        content: input.content,
        language: input.language || 'en',
        intent: input.intent ?? null,
        entitiesJson: input.entities ?? [],
        confidenceScore: input.confidenceScore ?? null,
        confidenceReason: input.confidenceReason ?? null,
        contradictionFlag: input.contradictionFlag ?? false,
        contradictionDetail: input.contradictionDetail ?? null,
        memoryRefsJson: input.memoryRefs ?? [],
        followUpsJson: input.followUps ?? [],
      })
      .returning();

    await db
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, input.conversationId));

    return created;
  } catch (error) {
    console.error('Failed to insert message:', error);
    throw new Error('Failed to store message.', { cause: error });
  }
}

export async function resolveMessageContradiction(
  userId: number,
  messageId: number
) {
  try {
    const existing = await db
      .select()
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.userId, userId)))
      .limit(1);

    if (!existing.length || !existing[0].contradictionDetail) return null;

    const updatedDetail: ContradictionDetail = {
      ...existing[0].contradictionDetail,
      resolved: true,
    };

    const [updated] = await db
      .update(messages)
      .set({ contradictionDetail: updatedDetail })
      .where(and(eq(messages.id, messageId), eq(messages.userId, userId)))
      .returning();

    return updated;
  } catch (error) {
    console.error('Failed to resolve contradiction:', error);
    throw new Error('Failed to update contradiction status.', { cause: error });
  }
}

export async function getUserPreferences(userId: number) {
  try {
    return await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .orderBy(desc(userPreferences.updatedAt));
  } catch (error) {
    console.error('Failed to load preferences:', error);
    throw new Error('Failed to load user preferences.', { cause: error });
  }
}

export async function deleteUserPreference(userId: number, preferenceId: number) {
  try {
    const deleted = await db
      .delete(userPreferences)
      .where(
        and(eq(userPreferences.id, preferenceId), eq(userPreferences.userId, userId))
      )
      .returning({ id: userPreferences.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete preference:', error);
    throw new Error('Failed to remove preference.', { cause: error });
  }
}

export async function getUserTasks(userId: number) {
  try {
    return await db
      .select()
      .from(tasks)
      .where(eq(tasks.userId, userId))
      .orderBy(desc(tasks.updatedAt));
  } catch (error) {
    console.error('Failed to list tasks:', error);
    throw new Error('Failed to load tasks.', { cause: error });
  }
}

export async function createTask(input: {
  userId: number;
  conversationId?: number | null;
  title: string;
  description?: string;
  priority?: string;
  category?: string;
  deadline?: string | null;
  goalTag?: string | null;
}) {
  try {
    const [created] = await db
      .insert(tasks)
      .values({
        userId: input.userId,
        conversationId: input.conversationId ?? null,
        title: input.title.slice(0, 180),
        description: input.description ?? '',
        status: 'pending',
        priority: input.priority ?? 'medium',
        category: input.category ?? 'Action',
        deadline: input.deadline ?? null,
        goalTag: input.goalTag ?? null,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Failed to create task:', error);
    throw new Error('Failed to create task.', { cause: error });
  }
}

export async function updateTask(
  userId: number,
  taskId: number,
  updates: {
    title?: string;
    description?: string;
    status?: string;
    priority?: string;
    deadline?: string | null;
    goalTag?: string | null;
  }
) {
  try {
    const [updated] = await db
      .update(tasks)
      .set({
        ...(updates.title ? { title: updates.title.slice(0, 180) } : {}),
        ...(updates.description !== undefined
          ? { description: updates.description }
          : {}),
        ...(updates.status ? { status: updates.status } : {}),
        ...(updates.priority ? { priority: updates.priority } : {}),
        ...(updates.deadline !== undefined ? { deadline: updates.deadline } : {}),
        ...(updates.goalTag !== undefined ? { goalTag: updates.goalTag } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Failed to update task:', error);
    throw new Error('Failed to update task.', { cause: error });
  }
}

export async function deleteTask(userId: number, taskId: number) {
  try {
    const deleted = await db
      .delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning({ id: tasks.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete task:', error);
    throw new Error('Failed to delete task.', { cause: error });
  }
}

export async function upsertConversationSummary(input: {
  conversationId: number;
  userId: number;
  summaryText: string;
  keyTopics: string[];
  dominantIntent: string;
  patternInsight: string;
  messageCount: number;
}) {
  try {
    const [result] = await db
      .insert(conversationSummaries)
      .values({
        conversationId: input.conversationId,
        userId: input.userId,
        summaryText: input.summaryText,
        keyTopicsJson: input.keyTopics,
        dominantIntent: input.dominantIntent,
        patternInsight: input.patternInsight,
        messageCount: input.messageCount,
      })
      .onConflictDoUpdate({
        target: conversationSummaries.conversationId,
        set: {
          summaryText: input.summaryText,
          keyTopicsJson: input.keyTopics,
          dominantIntent: input.dominantIntent,
          patternInsight: input.patternInsight,
          messageCount: input.messageCount,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result;
  } catch (error) {
    console.error('Failed to upsert conversation summary:', error);
    throw new Error('Failed to update conversation summary.', { cause: error });
  }
}

export async function getAnalyticsData(userId: number) {
  try {
    const [allConvs, allMsgs, allMemories, allTasks, allSummaries, allPrefs] =
      await Promise.all([
        db.select().from(conversations).where(eq(conversations.userId, userId)),
        db.select().from(messages).where(eq(messages.userId, userId)),
        db
          .select({
            id: userMemories.id,
            category: userMemories.category,
            importance: userMemories.importance,
            createdAt: userMemories.createdAt,
          })
          .from(userMemories)
          .where(and(eq(userMemories.userId, userId), eq(userMemories.isActive, true))),
        db.select().from(tasks).where(eq(tasks.userId, userId)),
        db
          .select()
          .from(conversationSummaries)
          .where(eq(conversationSummaries.userId, userId))
          .orderBy(desc(conversationSummaries.updatedAt)),
        db
          .select()
          .from(userPreferences)
          .where(eq(userPreferences.userId, userId)),
      ]);

    const memoryByCategory = {
      short_term: 0,
      episodic: 0,
      semantic: 0,
      task: 0,
    };
    for (const m of allMemories) {
      if (m.category in memoryByCategory) {
        memoryByCategory[m.category as keyof typeof memoryByCategory]++;
      }
    }

    const intentCounts: Record<string, number> = {};
    let contradictionCount = 0;
    let totalConfidence = 0;
    let confidenceCount = 0;
    const languageCounts: Record<string, number> = { en: 0, ta: 0, mixed: 0 };

    for (const msg of allMsgs) {
      if (msg.intent) {
        intentCounts[msg.intent] = (intentCounts[msg.intent] || 0) + 1;
      }
      if (msg.contradictionFlag) contradictionCount++;
      if (typeof msg.confidenceScore === 'number') {
        totalConfidence += msg.confidenceScore;
        confidenceCount++;
      }
      if (msg.role === 'user') {
        const lang = msg.language in languageCounts ? msg.language : 'en';
        languageCounts[lang]++;
      }
    }

    const completedTasks = allTasks.filter((t) => t.status === 'completed').length;

    return {
      overview: {
        totalConversations: allConvs.length,
        totalMessages: allMsgs.length,
        totalMemories: allMemories.length,
        totalPreferences: allPrefs.length,
        totalTasks: allTasks.length,
        completedTasks,
        contradictionsDetected: contradictionCount,
        averageConfidence:
          confidenceCount > 0
            ? Number((totalConfidence / confidenceCount).toFixed(2))
            : 0,
      },
      memoryByCategory,
      intentDistribution: Object.entries(intentCounts)
        .map(([intent, count]) => ({ intent, count }))
        .sort((a, b) => b.count - a.count),
      languageCounts,
      recentSummaries: allSummaries.slice(0, 8),
    };
  } catch (error) {
    console.error('Failed to compute analytics:', error);
    throw new Error('Failed to load conversation analytics.', { cause: error });
  }
}

export async function buildKnowledgeGraphData(userId: number, userLabel: string) {
  try {
    const [mems, userTasksList, prefs] = await Promise.all([
      db
        .select({
          id: userMemories.id,
          category: userMemories.category,
          memoryKey: userMemories.memoryKey,
          content: userMemories.content,
          importance: userMemories.importance,
          entitiesJson: userMemories.entitiesJson,
        })
        .from(userMemories)
        .where(and(eq(userMemories.userId, userId), eq(userMemories.isActive, true)))
        .orderBy(desc(userMemories.importance))
        .limit(36),
      db
        .select()
        .from(tasks)
        .where(eq(tasks.userId, userId))
        .orderBy(desc(tasks.updatedAt))
        .limit(12),
      db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, userId))
        .limit(10),
    ]);

    const nodes: Array<{
      id: string;
      label: string;
      nodeType: 'root' | 'category' | 'memory' | 'entity' | 'task' | 'preference';
      category?: string;
      detail?: string;
      importance?: number;
    }> = [];
    const edges: Array<{ source: string; target: string; relation: string }> = [];

    nodes.push({
      id: 'user-core',
      label: userLabel || 'User Profile',
      nodeType: 'root',
      detail: 'Central personal intelligence hub',
    });

    const categories: Array<{ id: string; label: string }> = [
      { id: 'cat-short_term', label: 'Short-Term' },
      { id: 'cat-episodic', label: 'Episodic' },
      { id: 'cat-semantic', label: 'Semantic' },
      { id: 'cat-task', label: 'Task Memory' },
    ];

    for (const c of categories) {
      nodes.push({
        id: c.id,
        label: c.label,
        nodeType: 'category',
        category: c.id.replace('cat-', ''),
      });
      edges.push({ source: 'user-core', target: c.id, relation: 'organizes' });
    }

    const entitySet = new Set<string>();

    for (const m of mems) {
      const mId = `mem-${m.id}`;
      nodes.push({
        id: mId,
        label: m.memoryKey,
        nodeType: 'memory',
        category: m.category,
        detail: m.content,
        importance: m.importance,
      });
      const catNodeId = `cat-${m.category}`;
      edges.push({
        source: categories.some((c) => c.id === catNodeId) ? catNodeId : 'user-core',
        target: mId,
        relation: 'stores',
      });

      for (const ent of (m.entitiesJson || []).slice(0, 3)) {
        const clean = ent.trim();
        if (!clean) continue;
        const eId = `ent-${clean.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]+/gi, '_')}`;
        if (!entitySet.has(eId)) {
          entitySet.add(eId);
          nodes.push({
            id: eId,
            label: clean,
            nodeType: 'entity',
            detail: 'Extracted named entity',
          });
        }
        edges.push({ source: mId, target: eId, relation: 'mentions' });
      }
    }

    for (const p of prefs) {
      const pId = `pref-${p.id}`;
      nodes.push({
        id: pId,
        label: `${p.preferenceKey}: ${p.preferenceValue}`,
        nodeType: 'preference',
        detail: `Confidence ${Math.round(p.confidence * 100)}%`,
      });
      edges.push({ source: 'cat-semantic', target: pId, relation: 'prefers' });
    }

    for (const t of userTasksList) {
      const tId = `task-${t.id}`;
      nodes.push({
        id: tId,
        label: t.title,
        nodeType: 'task',
        detail: `${t.status} · ${t.priority}${t.deadline ? ` · Due ${t.deadline}` : ''}`,
      });
      edges.push({ source: 'cat-task', target: tId, relation: 'tracks' });
    }

    return { nodes, edges };
  } catch (error) {
    console.error('Failed to build knowledge graph:', error);
    throw new Error('Failed to generate knowledge graph.', { cause: error });
  }
}
