import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { userMemories, userPreferences } from '../db/schema.ts';
import { ai } from './geminiClient.ts';

export type MemoryCategory = 'short_term' | 'episodic' | 'semantic' | 'task';

export interface RankedMemory {
  id: number;
  category: string;
  memoryKey: string;
  content: string;
  importance: number;
  entities: string[];
  similarity: number;
  createdAt: Date;
}

function lexicalHashVector(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
  for (const tok of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      hash ^= tok.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function embedText(text: string): Promise<number[]> {
  const cleaned = text.trim();
  if (!cleaned) return lexicalHashVector('empty');
  try {
    if (process.env.GEMINI_API_KEY) {
      const result = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: cleaned,
      });
      const values = result.embeddings?.[0]?.values;
      if (values && values.length > 0) {
        return values;
      }
    }
  } catch (err) {
    console.warn('Embedding fallback to lexical vector:', err);
  }
  return lexicalHashVector(cleaned);
}

function lexicalOverlapScore(query: string, target: string): number {
  const qTokens = new Set(
    query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 2)
  );
  if (!qTokens.size) return 0;
  const tLower = target.toLowerCase();
  let hits = 0;
  for (const tok of qTokens) {
    if (tLower.includes(tok)) hits++;
  }
  return hits / qTokens.size;
}

export async function searchMemories(
  userId: number,
  queryText: string,
  limit = 8
): Promise<RankedMemory[]> {
  try {
    const allRows = await db
      .select()
      .from(userMemories)
      .where(and(eq(userMemories.userId, userId), eq(userMemories.isActive, true)))
      .orderBy(desc(userMemories.updatedAt));

    if (!allRows.length) return [];

    const queryEmbedding = await embedText(queryText);

    const scored: RankedMemory[] = allRows.map((row) => {
      const emb = Array.isArray(row.embeddingJson) ? row.embeddingJson : [];
      const vecSim =
        emb.length === queryEmbedding.length
          ? cosineSimilarity(queryEmbedding, emb)
          : 0;
      const lexSim = lexicalOverlapScore(
        queryText,
        `${row.memoryKey} ${row.content} ${(row.entitiesJson || []).join(' ')}`
      );
      const importanceBoost = (row.importance || 5) / 40;
      const combined = Math.max(vecSim, lexSim * 0.9) + importanceBoost;

      return {
        id: row.id,
        category: row.category,
        memoryKey: row.memoryKey,
        content: row.content,
        importance: row.importance,
        entities: row.entitiesJson || [],
        similarity: Number(Math.min(0.99, Math.max(0.05, combined)).toFixed(3)),
        createdAt: row.createdAt,
      };
    });

    scored.sort((a, b) => b.similarity - a.similarity);
    return scored.slice(0, limit);
  } catch (error) {
    console.error('Semantic memory search failed:', error);
    throw new Error('Failed to search saved memories.', { cause: error });
  }
}

export async function listUserMemories(userId: number, category?: string) {
  try {
    const conditions = [
      eq(userMemories.userId, userId),
      eq(userMemories.isActive, true),
    ];
    if (category && category !== 'all') {
      conditions.push(eq(userMemories.category, category));
    }

    return await db
      .select({
        id: userMemories.id,
        category: userMemories.category,
        memoryKey: userMemories.memoryKey,
        content: userMemories.content,
        importance: userMemories.importance,
        entitiesJson: userMemories.entitiesJson,
        sourceConversationId: userMemories.sourceConversationId,
        createdAt: userMemories.createdAt,
        updatedAt: userMemories.updatedAt,
      })
      .from(userMemories)
      .where(and(...conditions))
      .orderBy(desc(userMemories.updatedAt));
  } catch (error) {
    console.error('List memories failed:', error);
    throw new Error('Failed to load user memories.', { cause: error });
  }
}

export async function createUserMemory(input: {
  userId: number;
  category: MemoryCategory;
  memoryKey: string;
  content: string;
  importance?: number;
  entities?: string[];
  sourceConversationId?: number | null;
}) {
  try {
    const embedding = await embedText(`${input.memoryKey}: ${input.content}`);
    const [created] = await db
      .insert(userMemories)
      .values({
        userId: input.userId,
        category: input.category,
        memoryKey: input.memoryKey.slice(0, 120),
        content: input.content,
        importance: Math.min(10, Math.max(1, input.importance ?? 6)),
        entitiesJson: input.entities ?? [],
        embeddingJson: embedding,
        sourceConversationId: input.sourceConversationId ?? null,
      })
      .returning({
        id: userMemories.id,
        category: userMemories.category,
        memoryKey: userMemories.memoryKey,
        content: userMemories.content,
        importance: userMemories.importance,
        entitiesJson: userMemories.entitiesJson,
        sourceConversationId: userMemories.sourceConversationId,
        createdAt: userMemories.createdAt,
        updatedAt: userMemories.updatedAt,
      });
    return created;
  } catch (error) {
    console.error('Create memory failed:', error);
    throw new Error('Failed to save memory.', { cause: error });
  }
}

export async function updateUserMemory(
  userId: number,
  memoryId: number,
  updates: {
    category?: MemoryCategory;
    memoryKey?: string;
    content?: string;
    importance?: number;
  }
) {
  try {
    const existing = await db
      .select()
      .from(userMemories)
      .where(and(eq(userMemories.id, memoryId), eq(userMemories.userId, userId)))
      .limit(1);

    if (!existing.length) return null;

    const nextKey = updates.memoryKey ?? existing[0].memoryKey;
    const nextContent = updates.content ?? existing[0].content;
    const nextEmbedding =
      updates.content || updates.memoryKey
        ? await embedText(`${nextKey}: ${nextContent}`)
        : existing[0].embeddingJson;

    const [updated] = await db
      .update(userMemories)
      .set({
        ...(updates.category ? { category: updates.category } : {}),
        ...(updates.memoryKey ? { memoryKey: updates.memoryKey.slice(0, 120) } : {}),
        ...(updates.content ? { content: updates.content } : {}),
        ...(updates.importance !== undefined
          ? { importance: Math.min(10, Math.max(1, updates.importance)) }
          : {}),
        embeddingJson: nextEmbedding,
        updatedAt: new Date(),
      })
      .where(and(eq(userMemories.id, memoryId), eq(userMemories.userId, userId)))
      .returning({
        id: userMemories.id,
        category: userMemories.category,
        memoryKey: userMemories.memoryKey,
        content: userMemories.content,
        importance: userMemories.importance,
        entitiesJson: userMemories.entitiesJson,
        sourceConversationId: userMemories.sourceConversationId,
        createdAt: userMemories.createdAt,
        updatedAt: userMemories.updatedAt,
      });

    return updated ?? null;
  } catch (error) {
    console.error('Update memory failed:', error);
    throw new Error('Failed to update memory.', { cause: error });
  }
}

export async function deleteUserMemory(userId: number, memoryId: number) {
  try {
    const deleted = await db
      .delete(userMemories)
      .where(and(eq(userMemories.id, memoryId), eq(userMemories.userId, userId)))
      .returning({ id: userMemories.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Delete memory failed:', error);
    throw new Error('Failed to delete memory.', { cause: error });
  }
}

export async function upsertPreference(
  userId: number,
  preferenceKey: string,
  preferenceValue: string,
  confidence = 0.9
) {
  try {
    const existing = await db
      .select()
      .from(userPreferences)
      .where(
        and(
          eq(userPreferences.userId, userId),
          eq(userPreferences.preferenceKey, preferenceKey)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(userPreferences)
        .set({
          preferenceValue,
          confidence,
          updatedAt: new Date(),
        })
        .where(eq(userPreferences.id, existing[0].id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(userPreferences)
      .values({
        userId,
        preferenceKey,
        preferenceValue,
        confidence,
        source: 'conversation',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Preference upsert failed:', error);
    throw new Error('Failed to store user preference.', { cause: error });
  }
}
