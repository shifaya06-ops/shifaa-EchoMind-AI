import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface MessageEntity {
  name: string;
  type: string;
}

export interface ContradictionDetail {
  memoryId?: number;
  previousFact: string;
  newClaim: string;
  explanation: string;
  resolved?: boolean;
}

export interface MemoryReference {
  memoryId: number;
  category: string;
  content: string;
  similarity: number;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  preferredLanguage: text('preferred_language').notNull().default('auto'),
  voiceAutoSpeak: boolean('voice_auto_speak').notNull().default(false),
  preferredModelMode: text('preferred_model_mode').notNull().default('cloud_intelligence'),
  ollamaEndpoint: text('ollama_endpoint').notNull().default('http://localhost:11434'),
  ollamaModel: text('ollama_model').notNull().default('qwen2.5:3b'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    language: text('language').notNull().default('en'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('conversations_user_idx').on(table.userId)]
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(),
    content: text('content').notNull(),
    language: text('language').notNull().default('en'),
    intent: text('intent'),
    entitiesJson: jsonb('entities_json').$type<MessageEntity[]>().default([]).notNull(),
    confidenceScore: real('confidence_score'),
    confidenceReason: text('confidence_reason'),
    contradictionFlag: boolean('contradiction_flag').notNull().default(false),
    contradictionDetail: jsonb('contradiction_detail').$type<ContradictionDetail | null>(),
    memoryRefsJson: jsonb('memory_refs_json').$type<MemoryReference[]>().default([]).notNull(),
    followUpsJson: jsonb('follow_ups_json').$type<string[]>().default([]).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_conv_idx').on(table.conversationId),
    index('messages_user_idx').on(table.userId),
  ]
);

export const userMemories = pgTable(
  'user_memories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sourceConversationId: integer('source_conversation_id').references(
      () => conversations.id,
      { onDelete: 'set null' }
    ),
    category: text('category').notNull(), // 'short_term' | 'episodic' | 'semantic' | 'task'
    memoryKey: text('memory_key').notNull(),
    content: text('content').notNull(),
    importance: integer('importance').notNull().default(5),
    entitiesJson: jsonb('entities_json').$type<string[]>().default([]).notNull(),
    embeddingJson: jsonb('embedding_json').$type<number[]>().default([]).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('user_memories_user_cat_idx').on(table.userId, table.category),
  ]
);

export const userPreferences = pgTable(
  'user_preferences',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    preferenceKey: text('preference_key').notNull(),
    preferenceValue: text('preference_value').notNull(),
    confidence: real('confidence').notNull().default(0.9),
    source: text('source').notNull().default('conversation'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('user_prefs_user_idx').on(table.userId)]
);

export const tasks = pgTable(
  'tasks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: integer('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('pending'), // 'pending' | 'in_progress' | 'completed'
    priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high'
    category: text('category').notNull().default('Action'),
    deadline: text('deadline'),
    goalTag: text('goal_tag'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('tasks_user_status_idx').on(table.userId, table.status)]
);

export const conversationSummaries = pgTable(
  'conversation_summaries',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    summaryText: text('summary_text').notNull(),
    keyTopicsJson: jsonb('key_topics_json').$type<string[]>().default([]).notNull(),
    dominantIntent: text('dominant_intent').notNull().default('general'),
    patternInsight: text('pattern_insight').notNull().default(''),
    messageCount: integer('message_count').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('conv_summaries_user_idx').on(table.userId)]
);

export const usersRelations = relations(users, ({ many }) => ({
  conversations: many(conversations),
  memories: many(userMemories),
  preferences: many(userPreferences),
  tasks: many(tasks),
  summaries: many(conversationSummaries),
}));

export const conversationsRelations = relations(conversations, ({ one, many }) => ({
  user: one(users, {
    fields: [conversations.userId],
    references: [users.id],
  }),
  messages: many(messages),
  summary: one(conversationSummaries, {
    fields: [conversations.id],
    references: [conversationSummaries.conversationId],
  }),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  user: one(users, {
    fields: [messages.userId],
    references: [users.id],
  }),
}));

export const userMemoriesRelations = relations(userMemories, ({ one }) => ({
  user: one(users, {
    fields: [userMemories.userId],
    references: [users.id],
  }),
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(users, {
    fields: [userPreferences.userId],
    references: [users.id],
  }),
}));

export const tasksRelations = relations(tasks, ({ one }) => ({
  user: one(users, {
    fields: [tasks.userId],
    references: [users.id],
  }),
  conversation: one(conversations, {
    fields: [tasks.conversationId],
    references: [conversations.id],
  }),
}));

export const conversationSummariesRelations = relations(
  conversationSummaries,
  ({ one }) => ({
    conversation: one(conversations, {
      fields: [conversationSummaries.conversationId],
      references: [conversations.id],
    }),
    user: one(users, {
      fields: [conversationSummaries.userId],
      references: [users.id],
    }),
  })
);
