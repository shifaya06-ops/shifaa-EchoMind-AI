import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.ts';
import { AnalyticsResponse } from '../types/echomind.ts';

export function AnalyticsView() {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<AnalyticsResponse>('/api/analytics')
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="h-full overflow-y-auto px-6 py-6 md:px-10">
        <div className="max-w-5xl mx-auto space-y-4">
          <div className="h-24 rounded-xl bg-slate-900/50 border border-slate-800/70 animate-pulse" />
          <div className="h-64 rounded-xl bg-slate-900/50 border border-slate-800/70 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="h-full px-6 py-10 md:px-10">
        <div className="max-w-5xl mx-auto p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {error || 'Unable to load analytics.'}
        </div>
      </div>
    );
  }

  const maxMemory = Math.max(
    1,
    data.memoryByCategory.short_term,
    data.memoryByCategory.episodic,
    data.memoryByCategory.semantic,
    data.memoryByCategory.task
  );
  const maxIntent = Math.max(
    1,
    ...(data.intentDistribution.map((i) => i.count) || [1])
  );

  const kpis = [
    {
      label: 'Conversations',
      value: data.overview.totalConversations,
      sub: `${data.overview.totalMessages} messages exchanged`,
    },
    {
      label: 'Stored Memories',
      value: data.overview.totalMemories,
      sub: `${data.overview.totalPreferences} learned preferences`,
    },
    {
      label: 'Tasks Completed',
      value: `${data.overview.completedTasks}/${data.overview.totalTasks}`,
      sub: `${data.overview.contradictionsDetected} contradictions flagged`,
    },
    {
      label: 'Average Confidence',
      value: `${Math.round(data.overview.averageConfidence * 100)}%`,
      sub: 'Calibrated across assistant replies',
    },
  ];

  const memoryRows = [
    { label: 'Short-Term Memory', count: data.memoryByCategory.short_term },
    { label: 'Episodic Memory', count: data.memoryByCategory.episodic },
    { label: 'Semantic Memory', count: data.memoryByCategory.semantic },
    { label: 'Task Memory', count: data.memoryByCategory.task },
  ];

  return (
    <div className="h-full overflow-y-auto px-6 py-6 md:px-10">
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-100">
            Conversation Analytics & Patterns
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Quantitative breakdown of memory growth, recognized user intents, language mix, and conversation summaries.
          </p>
        </div>

        {/* 4-column KPI strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((kpi) => (
            <div
              key={kpi.label}
              className="p-5 rounded-xl bg-[#101421] border border-slate-800/90"
            >
              <p className="text-xs text-slate-400">{kpi.label}</p>
              <p className="mt-2 font-display text-2xl font-semibold text-slate-100 tabular-nums">
                {kpi.value}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {kpi.sub}
              </p>
            </div>
          ))}
        </div>

        {/* Memory Tiers & Intent Distribution */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-[#101421] border border-slate-800/90 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-100">
              Memory Tier Distribution
            </h3>
            <div className="space-y-3.5">
              {memoryRows.map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{row.label}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {row.count}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500"
                      style={{
                        width: `${Math.max(4, (row.count / maxMemory) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
              <span>Language Mix (User Turns)</span>
              <span className="font-mono tabular-nums text-slate-300">
                EN {data.languageCounts.en} · TA {data.languageCounts.ta} · Mixed{' '}
                {data.languageCounts.mixed}
              </span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-[#101421] border border-slate-800/90 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-100">
              Recognized Intent Patterns
            </h3>
            {data.intentDistribution.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                No intent data recorded yet. Start chatting to analyze conversational patterns.
              </p>
            ) : (
              <div className="space-y-3">
                {data.intentDistribution.slice(0, 6).map((item) => (
                  <div key={item.intent} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{item.intent}</span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-500/80"
                        style={{
                          width: `${Math.max(5, (item.count / maxIntent) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Conversation Summaries */}
        <section className="space-y-3">
          <h3 className="font-display text-lg font-semibold text-slate-100">
            Conversation Summaries & Insights
          </h3>
          {data.recentSummaries.length === 0 ? (
            <div className="p-5 rounded-xl bg-[#101421] border border-slate-800/90 text-xs text-slate-500">
              Conversation summaries are generated automatically as you chat.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 rounded-xl bg-[#101421] border border-slate-800/90 overflow-hidden">
              {data.recentSummaries.map((sum) => (
                <div key={sum.id} className="p-4 md:px-5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="text-indigo-300 font-medium">
                      Dominant intent: {sum.dominantIntent}
                    </span>
                    <span className="font-mono tabular-nums">
                      {sum.messageCount} messages
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {sum.summaryText}
                  </p>
                  {sum.patternInsight && (
                    <p className="text-xs text-slate-400">
                      Pattern: {sum.patternInsight}
                    </p>
                  )}
                  {sum.keyTopicsJson?.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Topics: {sum.keyTopicsJson.join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
