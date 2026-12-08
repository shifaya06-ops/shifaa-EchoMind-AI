import React, { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  MemoryCategory,
  UserMemoryItem,
  UserPreferenceItem,
} from '../types/echomind.ts';

const CATEGORY_OPTIONS: Array<{ value: 'all' | MemoryCategory; label: string }> = [
  { value: 'all', label: 'All Tiers' },
  { value: 'short_term', label: 'Short-Term' },
  { value: 'episodic', label: 'Episodic' },
  { value: 'semantic', label: 'Semantic' },
  { value: 'task', label: 'Task Memory' },
];

const CATEGORY_LABEL: Record<string, string> = {
  short_term: 'Short-Term',
  episodic: 'Episodic',
  semantic: 'Semantic',
  task: 'Task Memory',
};

export function MemoryDashboard() {
  const [memories, setMemories] = useState<UserMemoryItem[]>([]);
  const [preferences, setPreferences] = useState<UserPreferenceItem[]>([]);
  const [filter, setFilter] = useState<'all' | MemoryCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<UserMemoryItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [newCategory, setNewCategory] = useState<MemoryCategory>('semantic');
  const [newKey, setNewKey] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newImportance, setNewImportance] = useState(7);

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editKey, setEditKey] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editImportance, setEditImportance] = useState(5);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [memRes, prefRes] = await Promise.all([
        apiRequest<{ memories: UserMemoryItem[] }>('/api/memories'),
        apiRequest<{ preferences: UserPreferenceItem[] }>('/api/preferences'),
      ]);
      setMemories(memRes.memories || []);
      setPreferences(prefRes.preferences || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const res = await apiRequest<{ results: UserMemoryItem[] }>(
        '/api/memories/search',
        {
          method: 'POST',
          body: JSON.stringify({ query: q }),
        }
      );
      setSearchResults(res.results || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSearching(false);
    }
  };

  const handleCreateMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim() || !newContent.trim()) return;
    setError(null);
    try {
      const res = await apiRequest<{ memory: UserMemoryItem }>('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          category: newCategory,
          memoryKey: newKey.trim(),
          content: newContent.trim(),
          importance: newImportance,
        }),
      });
      setMemories((prev) => [res.memory, ...prev]);
      setNewKey('');
      setNewContent('');
      setShowCreate(false);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveEdit = async (id: number) => {
    setError(null);
    try {
      const res = await apiRequest<{ memory: UserMemoryItem }>(
        `/api/memories/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            memoryKey: editKey.trim(),
            content: editContent.trim(),
            importance: editImportance,
          }),
        }
      );
      setMemories((prev) => prev.map((m) => (m.id === id ? res.memory : m)));
      setEditingId(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteMemory = async (id: number) => {
    try {
      await apiRequest(`/api/memories/${id}`, { method: 'DELETE' });
      setMemories((prev) => prev.filter((m) => m.id !== id));
      if (searchResults) {
        setSearchResults((prev) => prev?.filter((m) => m.id !== id) || null);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeletePreference = async (id: number) => {
    try {
      await apiRequest(`/api/preferences/${id}`, { method: 'DELETE' });
      setPreferences((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const visibleMemories = (searchResults ?? memories).filter((m) =>
    filter === 'all' ? true : m.category === filter
  );

  const countByCategory = (cat: 'all' | MemoryCategory) =>
    cat === 'all'
      ? memories.length
      : memories.filter((m) => m.category === cat).length;

  return (
    <div className="h-full overflow-y-auto px-6 py-6 md:px-10">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header & Add button */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-100">
              Four-Tier Memory Vault
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Inspect, search semantically, edit, or delete memories extracted across conversations.
            </p>
          </div>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-sm font-medium transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Memory</span>
          </button>
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Create Memory Form */}
        {showCreate && (
          <form
            onSubmit={handleCreateMemory}
            className="p-5 rounded-xl bg-[#101421] border border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Store New Memory
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                className="px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="semantic">Semantic Memory</option>
                <option value="episodic">Episodic Memory</option>
                <option value="short_term">Short-Term Memory</option>
                <option value="task">Task Memory</option>
              </select>
              <input
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Memory title or key"
                className="px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                required
              />
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm">
                <span className="text-slate-400 text-xs shrink-0">Importance:</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={newImportance}
                  onChange={(e) => setNewImportance(Number(e.target.value))}
                  className="w-full bg-transparent text-slate-200 font-mono tabular-nums focus:outline-none"
                />
              </div>
            </div>
            <textarea
              rows={2}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Write the fact, preference, or event to remember..."
              className="w-full px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
              >
                Save Memory
              </button>
            </div>
          </form>
        )}

        {/* Semantic Search + Category Filter */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#101421] border border-slate-800 overflow-x-auto">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setFilter(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  filter === opt.value
                    ? 'bg-indigo-600/25 text-indigo-200 border border-indigo-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label} ({countByCategory(opt.value)})
              </button>
            ))}
          </div>

          <form onSubmit={handleSemanticSearch} className="flex items-center gap-2">
            <div className="relative flex-1 md:w-72">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value.trim()) setSearchResults(null);
                }}
                placeholder="Semantic vector search..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#101421] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              {searching ? 'Searching...' : 'Search'}
            </button>
          </form>
        </div>

        {/* Memory List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-24 rounded-xl bg-slate-900/50 border border-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        ) : visibleMemories.length === 0 ? (
          <div className="py-12 text-center rounded-xl bg-[#101421] border border-slate-800/90">
            <p className="text-sm font-medium text-slate-300">
              {searchResults
                ? 'No matching memories found for your semantic query.'
                : 'No memories stored in this tier yet.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Chat with EchoMind AI or click Add Memory to store facts, goals, and context.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 rounded-xl bg-[#101421] border border-slate-800/90 overflow-hidden">
            {visibleMemories.map((mem) => (
              <div
                key={mem.id}
                className="p-4 md:px-5 hover:bg-[#14192A]/60 transition-colors"
              >
                {editingId === mem.id ? (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={editKey}
                        onChange={(e) => setEditKey(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[#090B12] border border-slate-700 text-sm text-slate-100"
                      />
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={editImportance}
                        onChange={(e) => setEditImportance(Number(e.target.value))}
                        className="w-24 px-3 py-1.5 rounded-lg bg-[#090B12] border border-slate-700 text-sm font-mono tabular-nums text-slate-100"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#090B12] border border-slate-700 text-sm text-slate-100"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1 text-xs text-slate-400 hover:text-slate-200"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleSaveEdit(mem.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 text-xs font-medium text-white"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h4 className="font-display text-sm font-semibold text-slate-100">
                        {mem.memoryKey}
                      </h4>
                      <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                        {mem.content}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="text-indigo-300/90">
                          {CATEGORY_LABEL[mem.category] || mem.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Importance {mem.importance}/10
                        </span>
                        {typeof mem.similarity === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-emerald-400">
                              {Math.round(mem.similarity * 100)}% semantic match
                            </span>
                          </>
                        )}
                        {mem.entitiesJson?.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Entities: {mem.entitiesJson.join(', ')}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => {
                          setEditingId(mem.id);
                          setEditKey(mem.memoryKey);
                          setEditContent(mem.content);
                          setEditImportance(mem.importance);
                        }}
                        title="Edit memory"
                        className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteMemory(mem.id)}
                        title="Delete memory"
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Learned User Preferences */}
        <section className="space-y-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-100">
              Learned User Preferences
            </h3>
            <p className="text-xs text-slate-400">
              Automatically inferred preferences used to personalize response style and recommendations.
            </p>
          </div>
          {preferences.length === 0 ? (
            <div className="p-5 rounded-xl bg-[#101421] border border-slate-800/90 text-xs text-slate-500">
              No explicit user preferences learned yet. Mention your preferences in chat to record them automatically.
            </div>
          ) : (
            <div className="rounded-xl bg-[#101421] border border-slate-800/90 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Preference</th>
                    <th className="py-2.5 px-4 font-medium">Value</th>
                    <th className="py-2.5 px-4 font-medium text-right">Confidence</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {preferences.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-200">
                        {p.preferenceKey}
                      </td>
                      <td className="py-2.5 px-4 text-slate-300">
                        {p.preferenceValue}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">
                        {Math.round(p.confidence * 100)}%
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          onClick={() => handleDeletePreference(p.id)}
                          className="text-slate-400 hover:text-rose-300 transition-colors"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
