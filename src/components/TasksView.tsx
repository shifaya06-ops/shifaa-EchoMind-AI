import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { TaskItem } from '../types/echomind.ts';

const STATUS_TABS: Array<{ value: 'all' | TaskItem['status']; label: string }> = [
  { value: 'all', label: 'All Tasks' },
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];

export function TasksView() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | TaskItem['status']>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [deadline, setDeadline] = useState('');
  const [goalTag, setGoalTag] = useState('');

  useEffect(() => {
    setLoading(true);
    apiRequest<{ tasks: TaskItem[] }>('/api/tasks')
      .then((d) => setTasks(d.tasks || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    try {
      const res = await apiRequest<{ task: TaskItem }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          priority,
          deadline: deadline.trim() || null,
          goalTag: goalTag.trim() || null,
        }),
      });
      setTasks((prev) => [res.task, ...prev]);
      setTitle('');
      setDescription('');
      setDeadline('');
      setGoalTag('');
      setShowAdd(false);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStatusChange = async (
    task: TaskItem,
    nextStatus: TaskItem['status']
  ) => {
    try {
      const res = await apiRequest<{ task: TaskItem }>(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/tasks/${id}`, { method: 'DELETE' });
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const visibleTasks = tasks.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (
      search.trim() &&
      !`${t.title} ${t.description} ${t.goalTag || ''}`
        .toLowerCase()
        .includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const priorityLabel = (p: string) => {
    if (p === 'high') return <span className="text-rose-400">High priority</span>;
    if (p === 'low') return <span className="text-slate-400">Low priority</span>;
    return <span className="text-amber-400">Medium priority</span>;
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-6 md:px-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-100">
              Tasks & Goal Tracking
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Commitments and deadlines automatically captured from your conversations or added manually.
            </p>
          </div>
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-sm font-medium transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Task</span>
          </button>
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        {showAdd && (
          <form
            onSubmit={handleCreate}
            className="p-5 rounded-xl bg-[#101421] border border-slate-800 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Create Task or Goal
              </h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Task or milestone title"
                className="md:col-span-2 px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                required
              />
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as 'low' | 'medium' | 'high')
                }
                className="px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional notes or acceptance criteria"
                className="md:col-span-2 px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={goalTag}
                onChange={(e) => setGoalTag(e.target.value)}
                placeholder="Goal area (e.g. Launch Q2)"
                className="px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
              >
                Save Task
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#101421] border border-slate-800 overflow-x-auto">
            {STATUS_TABS.map((tab) => {
              const count =
                tab.value === 'all'
                  ? tasks.length
                  : tasks.filter((t) => t.status === tab.value).length;
              return (
                <button
                  key={tab.value}
                  onClick={() => setStatusFilter(tab.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    statusFilter === tab.value
                      ? 'bg-indigo-600/25 text-indigo-200 border border-indigo-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter tasks or goals..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#101421] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Tasks Table / List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl bg-slate-900/50 border border-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="py-12 text-center rounded-xl bg-[#101421] border border-slate-800/90">
            <p className="text-sm font-medium text-slate-300">
              No tasks match the selected view.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Mention a deadline or action item in chat, or click New Task above.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 rounded-xl bg-[#101421] border border-slate-800/90 overflow-hidden">
            {visibleTasks.map((task) => {
              const isDone = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className="p-4 md:px-5 flex items-start justify-between gap-4 hover:bg-[#14192A]/60 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <button
                      onClick={() =>
                        handleStatusChange(
                          task,
                          isDone ? 'pending' : 'completed'
                        )
                      }
                      className="mt-0.5 text-slate-400 hover:text-indigo-300 transition-colors shrink-0"
                      title={isDone ? 'Mark pending' : 'Mark completed'}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : task.status === 'in_progress' ? (
                        <Clock className="w-5 h-5 text-indigo-400" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <h4
                        className={`font-display text-sm font-semibold ${
                          isDone
                            ? 'line-through text-slate-500'
                            : 'text-slate-100'
                        }`}
                      >
                        {task.title}
                      </h4>
                      {task.description && (
                        <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                          {task.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {priorityLabel(task.priority)}
                        {task.goalTag && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-indigo-300">
                              Goal: {task.goalTag}
                            </span>
                          </>
                        )}
                        {task.deadline && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-300">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              Due {task.deadline}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={task.status}
                      onChange={(e) =>
                        handleStatusChange(
                          task,
                          e.target.value as TaskItem['status']
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#090B12] border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      onClick={() => handleDelete(task.id)}
                      title="Delete task"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
