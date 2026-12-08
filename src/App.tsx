import { useEffect, useState } from 'react';
import {
  BarChart3,
  Brain,
  CheckSquare,
  Eraser,
  GitFork,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { apiRequest } from './lib/api.ts';
import { ConversationItem } from './types/echomind.ts';
import { EchoMindLogo } from './components/EchoMindLogo.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';
import { MemoryDashboard } from './components/MemoryDashboard.tsx';
import { TasksView } from './components/TasksView.tsx';
import { KnowledgeGraphView } from './components/KnowledgeGraphView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';

type WorkspaceTab =
  | 'chat'
  | 'memories'
  | 'tasks'
  | 'graph'
  | 'analytics'
  | 'settings';

function SignInScreen() {
  const { signInWithGoogle, authError } = useAuth();

  return (
    <div className="min-h-screen bg-[#090B12] text-slate-100 flex flex-col justify-center px-6 py-12">
      <div className="max-w-4xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-center gap-3">
            <EchoMindLogo size={36} />
            <span className="font-display text-xl font-semibold tracking-tight text-slate-100 whitespace-nowrap">
              EchoMind AI
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-100 text-balance leading-[1.15]">
            Conversational intelligence with persistent memory and real action.
          </h1>

          <p className="text-[15px] text-slate-400 leading-relaxed max-w-xl">
            Unlike stateless chat interfaces, EchoMind AI learns across sessions, resolves contradictions, automates deadlines into tracked tasks, and speaks both English and Tamil.
          </p>

          <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-300">
            <div className="p-3.5 rounded-xl bg-[#101421] border border-slate-800/90">
              <p className="font-display font-semibold text-slate-100">
                Four-Tier Memory Vault
              </p>
              <p className="mt-1 text-slate-400">
                Short-term, episodic, semantic, and task memory with vector retrieval.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#101421] border border-slate-800/90">
              <p className="font-display font-semibold text-slate-100">
                Contradiction & Task Engine
              </p>
              <p className="mt-1 text-slate-400">
                Detects conflicting statements and turns commitments into tasks.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 p-6 sm:p-8 rounded-2xl bg-[#101421] border border-slate-800/90 space-y-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-100">
              Access Your Workspace
            </h2>
            <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
              Sign in to keep your conversations, semantic memories, tasks, and knowledge graph isolated to your personal account.
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {authError}
            </div>
          )}

          <button
            onClick={signInWithGoogle}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-medium text-sm transition-all cursor-pointer"
          >
            Continue with Google
          </button>

          <p className="text-[11px] text-slate-500 text-center">
            Secured with Firebase Authentication and isolated PostgreSQL storage.
          </p>
        </div>
      </div>
    </div>
  );
}

function WorkspaceShell() {
  const { firebaseUser, userSettings, signOut, refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [languageOverride, setLanguageOverride] = useState<'auto' | 'en' | 'ta'>(
    userSettings?.preferredLanguage || 'auto'
  );
  const [chatResetKey, setChatResetKey] = useState(0);

  useEffect(() => {
    if (userSettings?.preferredLanguage) {
      setLanguageOverride(userSettings.preferredLanguage);
    }
  }, [userSettings?.preferredLanguage]);

  const loadConversations = async () => {
    try {
      const res = await apiRequest<{ conversations: ConversationItem[] }>(
        '/api/conversations'
      );
      setConversations(res.conversations || []);
    } catch (err) {
      console.error('Load conversations failed:', err);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  const handleNewConversation = async () => {
    try {
      const res = await apiRequest<{ conversation: ConversationItem }>(
        '/api/conversations',
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'New Conversation',
            language: languageOverride,
          }),
        }
      );
      setConversations((prev) => [res.conversation, ...prev]);
      setActiveConvId(res.conversation.id);
      setActiveTab('chat');
      setSidebarOpen(false);
    } catch (err) {
      console.error('Create conversation failed:', err);
    }
  };

  const handleDeleteConversation = async (id: number) => {
    try {
      await apiRequest(`/api/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
      }
    } catch (err) {
      console.error('Delete conversation failed:', err);
    }
  };

  const handleClearCurrentChat = async () => {
    if (!activeConvId) return;
    try {
      await apiRequest(`/api/conversations/${activeConvId}/messages`, {
        method: 'DELETE',
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConvId ? { ...c, title: 'New Conversation' } : c
        )
      );
      setChatResetKey((k) => k + 1);
    } catch (err) {
      console.error('Clear chat failed:', err);
    }
  };

  const handleLanguageChange = async (lang: 'auto' | 'en' | 'ta') => {
    setLanguageOverride(lang);
    try {
      await apiRequest('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ preferredLanguage: lang }),
      });
      await refreshProfile();
    } catch {
      // keep local override even if background sync fails
    }
  };

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof MessageSquare;
  }> = [
    { id: 'chat', label: 'Conversations', icon: MessageSquare },
    { id: 'memories', label: 'Memory Vault', icon: Brain },
    { id: 'tasks', label: 'Tasks & Goals', icon: CheckSquare },
    { id: 'graph', label: 'Knowledge Graph', icon: GitFork },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const activeConversation = conversations.find((c) => c.id === activeConvId);

  const headerTitle =
    activeTab === 'chat'
      ? activeConversation?.title || 'New Conversation'
      : navItems.find((n) => n.id === activeTab)?.label || 'EchoMind AI';

  return (
    <div className="h-screen w-full flex bg-[#090B12] text-slate-100 overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/60 z-30 lg:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[272px] shrink-0 bg-[#0D101B] border-r border-slate-800/80 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 py-4 flex items-center justify-between border-b border-slate-800/70">
          <div className="flex items-center gap-2.5">
            <EchoMindLogo size={28} />
            <span className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
              EchoMind AI
            </span>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New Conversation Button */}
        <div className="p-3">
          <button
            onClick={handleNewConversation}
            className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-all whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Conversation</span>
          </button>
        </div>

        {/* Workspace Navigation */}
        <nav className="px-2.5 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600/20 text-indigo-200 border border-indigo-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Conversation History */}
        <div className="mt-4 flex-1 min-h-0 flex flex-col border-t border-slate-800/70">
          <div className="px-4 py-2.5 text-[11px] font-medium text-slate-500">
            Recent Conversations
          </div>
          <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-0.5">
            {conversations.length === 0 ? (
              <p className="px-2 py-3 text-xs text-slate-500">
                No past conversations yet.
              </p>
            ) : (
              conversations.map((conv) => {
                const selected = activeTab === 'chat' && activeConvId === conv.id;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      selected
                        ? 'bg-slate-800/80 text-slate-100'
                        : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setActiveConvId(conv.id);
                        setActiveTab('chat');
                        setSidebarOpen(false);
                      }}
                      className="flex-1 text-left truncate"
                    >
                      {conv.title}
                    </button>
                    <button
                      onClick={() => handleDeleteConversation(conv.id)}
                      title="Delete conversation"
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-300 transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-200 truncate">
              {firebaseUser?.displayName || firebaseUser?.email?.split('@')[0]}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {firebaseUser?.email}
            </p>
          </div>
          <button
            onClick={signOut}
            title="Sign out"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Workspace Header */}
        <header className="shrink-0 px-4 md:px-6 py-2.5 border-b border-slate-800/80 bg-[#0B0E17] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-slate-200"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-sm md:text-base font-semibold text-slate-100 truncate max-w-[180px] sm:max-w-[260px]">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Language Selector */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#101421] border border-slate-800 text-xs">
              {(
                [
                  ['auto', 'Auto'],
                  ['en', 'EN'],
                  ['ta', 'தமிழ்'],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  onClick={() => handleLanguageChange(code)}
                  className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                    languageOverride === code
                      ? 'bg-indigo-600/25 text-indigo-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {activeTab === 'chat' && activeConvId && (
              <button
                onClick={handleClearCurrentChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101421] hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Clear Chat</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Viewport */}
        <main className="flex-1 min-h-0">
          {activeTab === 'chat' && (
            <ChatWorkspace
              key={`${activeConvId ?? 'new'}-${chatResetKey}`}
              conversationId={activeConvId}
              preferredLanguage={languageOverride}
              voiceAutoSpeak={Boolean(userSettings?.voiceAutoSpeak)}
              onConversationCreated={(id, title) => {
                setActiveConvId(id);
                setConversations((prev) => [
                  {
                    id,
                    title,
                    language: languageOverride,
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  },
                  ...prev,
                ]);
              }}
              onTitleUpdated={(id, title) => {
                setConversations((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, title } : c))
                );
              }}
              onIntelligenceSideEffects={loadConversations}
            />
          )}
          {activeTab === 'memories' && <MemoryDashboard />}
          {activeTab === 'tasks' && <TasksView />}
          {activeTab === 'graph' && <KnowledgeGraphView />}
          {activeTab === 'analytics' && <AnalyticsView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}

function RootRouter() {
  const { firebaseUser, loading } = useAuth();

  if (loading) {
    return (
      <div className="h-screen w-full bg-[#090B12] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <EchoMindLogo size={28} />
          <span>Loading EchoMind AI...</span>
        </div>
      </div>
    );
  }

  return firebaseUser ? <WorkspaceShell /> : <SignInScreen />;
}

export default function App() {
  return (
    <AuthProvider>
      <RootRouter />
    </AuthProvider>
  );
}
