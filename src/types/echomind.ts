export interface ConversationItem {
  id: number;
  title: string;
  language: string;
  createdAt: string;
  updatedAt: string;
}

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

export interface ChatMessage {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  intent: string | null;
  entitiesJson: MessageEntity[];
  confidenceScore: number | null;
  confidenceReason: string | null;
  contradictionFlag: boolean;
  contradictionDetail: ContradictionDetail | null;
  memoryRefsJson: MemoryReference[];
  followUpsJson: string[];
  createdAt: string;
}

export interface ConversationSummary {
  id: number;
  conversationId: number;
  summaryText: string;
  keyTopicsJson: string[];
  dominantIntent: string;
  patternInsight: string;
  messageCount: number;
  updatedAt: string;
}

export type MemoryCategory = 'short_term' | 'episodic' | 'semantic' | 'task';

export interface UserMemoryItem {
  id: number;
  category: MemoryCategory;
  memoryKey: string;
  content: string;
  importance: number;
  entitiesJson: string[];
  sourceConversationId: number | null;
  createdAt: string;
  updatedAt: string;
  similarity?: number;
}

export interface UserPreferenceItem {
  id: number;
  preferenceKey: string;
  preferenceValue: string;
  confidence: number;
  source: string;
  updatedAt: string;
}

export interface TaskItem {
  id: number;
  conversationId: number | null;
  title: string;
  description: string;
  status: 'pending' | 'in_progress' | 'completed';
  priority: 'low' | 'medium' | 'high';
  category: string;
  deadline: string | null;
  goalTag: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyticsResponse {
  overview: {
    totalConversations: number;
    totalMessages: number;
    totalMemories: number;
    totalPreferences: number;
    totalTasks: number;
    completedTasks: number;
    contradictionsDetected: number;
    averageConfidence: number;
  };
  memoryByCategory: {
    short_term: number;
    episodic: number;
    semantic: number;
    task: number;
  };
  intentDistribution: Array<{ intent: string; count: number }>;
  languageCounts: { en: number; ta: number; mixed: number };
  recentSummaries: ConversationSummary[];
}

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  nodeType: 'root' | 'category' | 'memory' | 'entity' | 'task' | 'preference';
  category?: string;
  detail?: string;
  importance?: number;
}

export interface KnowledgeGraphEdge {
  source: string;
  target: string;
  relation: string;
}

export interface KnowledgeGraphResponse {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
}
