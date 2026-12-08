import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  ChatMessage,
  ConversationSummary,
} from '../types/echomind.ts';
import { SafeMarkdown } from './SafeMarkdown.tsx';

interface ChatWorkspaceProps {
  conversationId: number | null;
  preferredLanguage: 'auto' | 'en' | 'ta';
  voiceAutoSpeak: boolean;
  onConversationCreated: (newConvId: number, title: string) => void;
  onTitleUpdated: (convId: number, title: string) => void;
  onIntelligenceSideEffects: () => void;
}

const STARTER_PROMPTS = [
  {
    title: 'Remember my goals & schedule',
    prompt:
      'Remember that I am building a healthcare analytics SaaS in TypeScript, I prefer concise technical explanations, and I need to finish the API security audit by Friday.',
    meta: 'Semantic memory · Task extraction',
  },
  {
    title: 'Test contradiction awareness',
    prompt:
      'Actually, I switched my primary backend deadline to next Wednesday and I now prefer detailed step-by-step walkthroughs instead of short answers.',
    meta: 'Contradiction detection · Memory update',
  },
  {
    title: 'Converse in Tamil (தமிழ்)',
    prompt:
      'வணக்கம் EchoMind! என் தினசரி படிப்பு மற்றும் வேலை பணிகளை திட்டமிட உதவுங்கள். நாளை காலை 9 மணிக்கு ஒரு முக்கியமான மீட்டிங் உள்ளது.',
    meta: 'Multilingual · Episodic & Task memory',
  },
  {
    title: 'Recall personalized context',
    prompt:
      'Based on what you remember about my current projects, preferences, and deadlines, what should I focus on first today?',
    meta: 'Semantic vector retrieval · Confidence check',
  },
];

export function ChatWorkspace({
  conversationId,
  preferredLanguage,
  voiceAutoSpeak,
  onConversationCreated,
  onTitleUpdated,
  onIntelligenceSideEffects,
}: ChatWorkspaceProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [summary, setSummary] = useState<ConversationSummary | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedMemoryMsgId, setExpandedMemoryMsgId] = useState<number | null>(null);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [latestTasksNotice, setLatestTasksNotice] = useState<
    Array<{ id: number; title: string; deadline: string | null }>
  >([]);

  // Voice Input & Speech Output states
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<number | null>(null);
  const [loadingAudioMsgId, setLoadingAudioMsgId] = useState<number | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setSummary(null);
      setLatestTasksNotice([]);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setError(null);
    apiRequest<{
      messages: ChatMessage[];
      summary: ConversationSummary | null;
    }>(`/api/conversations/${conversationId}/messages`)
      .then((data) => {
        if (cancelled) return;
        setMessages(data.messages || []);
        setSummary(data.summary || null);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const stopAudioPlayback = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    setSpeakingMsgId(null);
  };

  const handleSpeakMessage = async (msgId: number, text: string) => {
    if (speakingMsgId === msgId) {
      stopAudioPlayback();
      return;
    }
    stopAudioPlayback();
    setLoadingAudioMsgId(msgId);
    try {
      const res = await apiRequest<{ audioBase64: string; mimeType: string }>(
        '/api/audio/speak',
        {
          method: 'POST',
          body: JSON.stringify({ text: text.slice(0, 2200) }),
        }
      );
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      activeAudioRef.current = audio;
      setSpeakingMsgId(msgId);
      audio.onended = () => {
        setSpeakingMsgId(null);
        activeAudioRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingMsgId(null);
        activeAudioRef.current = null;
      };
      await audio.play();
    } catch (err: any) {
      setError(err.message || 'Could not play speech audio.');
    } finally {
      setLoadingAudioMsgId(null);
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const content = (overrideText ?? input).trim();
    if (!content || sending) return;

    setError(null);
    setLastFailedPrompt(null);
    setSending(true);
    setLatestTasksNotice([]);
    if (!overrideText) setInput('');

    let targetConvId = conversationId;
    let optimisticUserId: number | null = null;

    try {
      if (!targetConvId) {
        const created = await apiRequest<{ conversation: { id: number; title: string } }>(
          '/api/conversations',
          {
            method: 'POST',
            body: JSON.stringify({
              title: 'New Conversation',
              language: preferredLanguage,
            }),
          }
        );
        targetConvId = created.conversation.id;
        onConversationCreated(targetConvId, created.conversation.title);
      }

      const optimisticUserId = Date.now();
      const optimisticUser: ChatMessage = {
        id: optimisticUserId,
        conversationId: targetConvId,
        role: 'user',
        content,
        language: preferredLanguage === 'ta' ? 'ta' : 'en',
        intent: null,
        entitiesJson: [],
        confidenceScore: null,
        confidenceReason: null,
        contradictionFlag: false,
        contradictionDetail: null,
        memoryRefsJson: [],
        followUpsJson: [],
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);

      const result = await apiRequest<{
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
        createdTasks: Array<{ id: number; title: string; deadline: string | null }>;
        conversationTitle: string;
      }>(`/api/conversations/${targetConvId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content,
          language: preferredLanguage,
        }),
      });

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUserId),
        result.userMessage,
        result.assistantMessage,
      ]);

      if (result.conversationTitle) {
        onTitleUpdated(targetConvId, result.conversationTitle);
      }
      if (result.createdTasks?.length) {
        setLatestTasksNotice(result.createdTasks);
      }
      onIntelligenceSideEffects();

      apiRequest<{ summary: ConversationSummary | null }>(
        `/api/conversations/${targetConvId}/messages`
      )
        .then((d) => setSummary(d.summary))
        .catch(() => {});

      if (voiceAutoSpeak && result.assistantMessage?.content) {
        handleSpeakMessage(
          result.assistantMessage.id,
          result.assistantMessage.content
        );
      }
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id <= 0 || m.role !== 'user' || m.content !== content || m.id !== prev[prev.length - 1]?.id));
      setLastFailedPrompt(content);
      setError(err?.message || 'Unable to generate a response right now. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size < 400) return;

        setTranscribing(true);
        try {
          const reader = new FileReader();
          const base64: string = await new Promise((resolve, reject) => {
            reader.onloadend = () => {
              const str = String(reader.result || '');
              const idx = str.indexOf(',');
              resolve(idx >= 0 ? str.slice(idx + 1) : str);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          const res = await apiRequest<{ transcript: string }>(
            '/api/audio/transcribe',
            {
              method: 'POST',
              body: JSON.stringify({
                audioBase64: base64,
                mimeType: blob.type || 'audio/webm',
              }),
            }
          );

          if (res.transcript) {
            setInput((prev) =>
              prev ? `${prev.trim()} ${res.transcript}` : res.transcript
            );
          }
        } catch (err: any) {
          setError(err.message || 'Voice transcription failed.');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone permission is required for voice input.');
    }
  };

  const handleResolveContradiction = async (
    msg: ChatMessage,
    action: 'update_memory' | 'dismiss'
  ) => {
    if (!msg.contradictionDetail) return;
    setResolvingId(msg.id);
    try {
      await apiRequest('/api/contradictions/resolve', {
        method: 'POST',
        body: JSON.stringify({
          messageId: msg.id,
          action,
          memoryId: msg.contradictionDetail.memoryId,
          newContent: msg.contradictionDetail.newClaim,
        }),
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id && m.contradictionDetail
            ? {
                ...m,
                contradictionDetail: { ...m.contradictionDetail, resolved: true },
              }
            : m
        )
      );
      onIntelligenceSideEffects();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setResolvingId(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Optional rolling summary strip */}
      {summary && (
        <div className="border-b border-slate-800/80 bg-[#0D111C] px-6 py-2.5">
          <button
            onClick={() => setShowSummary((v) => !v)}
            className="w-full flex items-center justify-between text-left text-xs text-slate-400 hover:text-slate-200 transition-colors"
          >
            <span className="flex items-center gap-2 font-medium">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>Session Summary & Pattern Analysis</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                {summary.messageCount} messages
              </span>
            </span>
            {showSummary ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          {showSummary && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 grid gap-2 text-xs text-slate-300">
              <p className="leading-relaxed">{summary.summaryText}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-400">
                <span>Dominant intent: {summary.dominantIntent}</span>
                {summary.keyTopicsJson?.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Topics: {summary.keyTopicsJson.join(', ')}</span>
                  </>
                )}
              </div>
              {summary.patternInsight && (
                <p className="text-indigo-300/90">
                  Pattern note: {summary.patternInsight}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Message Stream */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {loadingMessages ? (
            <div className="space-y-4 py-8">
              <div className="h-16 rounded-xl bg-slate-900/60 border border-slate-800/70 animate-pulse" />
              <div className="h-28 rounded-xl bg-slate-900/60 border border-slate-800/70 animate-pulse" />
            </div>
          ) : messages.length === 0 ? (
            <div className="py-10 md:py-16">
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-slate-100 tracking-tight text-balance">
                Conversational intelligence that remembers, reasons, and acts.
              </h2>
              <p className="mt-2.5 text-sm md:text-[15px] text-slate-400 max-w-xl leading-relaxed">
                Start a conversation in English or Tamil. EchoMind AI tracks context across sessions, flags conflicting facts, and turns commitments into tracked tasks.
              </p>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => handleSendMessage(item.prompt)}
                    className="text-left p-4 rounded-xl bg-[#101421] hover:bg-[#151B2C] border border-slate-800/90 hover:border-indigo-500/40 transition-colors group"
                  >
                    <p className="font-display text-sm font-semibold text-slate-100 group-hover:text-indigo-300 transition-colors">
                      {item.title}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {item.prompt}
                    </p>
                    <p className="mt-3 text-[11px] text-slate-500">
                      {item.meta}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastAssistant =
                !isUser && idx === messages.length - 1 && !sending;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] md:max-w-[85%] rounded-2xl px-4 py-3.5 ${
                      isUser
                        ? 'bg-gradient-to-br from-violet-600/25 to-indigo-600/25 border border-indigo-500/35 text-slate-100'
                        : 'bg-[#101421] border border-slate-800/90 text-slate-200'
                    }`}
                  >
                    {isUser ? (
                      <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </p>
                    ) : (
                      <SafeMarkdown content={msg.content} />
                    )}

                    {/* Contradiction Detection Alert */}
                    {!isUser && msg.contradictionFlag && msg.contradictionDetail && (
                      <div className="mt-3.5 p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/5 text-xs">
                        <div className="flex items-center gap-2 font-display font-semibold text-amber-300">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>Contradiction Detected Against Stored Memory</span>
                        </div>
                        <p className="mt-1.5 text-slate-300 leading-relaxed">
                          {msg.contradictionDetail.explanation}
                        </p>
                        <div className="mt-2.5 grid gap-1 text-slate-400 font-mono text-[11px]">
                          <div>
                            <span className="text-slate-500">Stored: </span>
                            <span>{msg.contradictionDetail.previousFact}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Latest: </span>
                            <span className="text-amber-200">
                              {msg.contradictionDetail.newClaim}
                            </span>
                          </div>
                        </div>
                        {!msg.contradictionDetail.resolved ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {msg.contradictionDetail.memoryId && (
                              <button
                                disabled={resolvingId === msg.id}
                                onClick={() =>
                                  handleResolveContradiction(msg, 'update_memory')
                                }
                                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-medium transition-colors whitespace-nowrap"
                              >
                                Update Saved Memory
                              </button>
                            )}
                            <button
                              disabled={resolvingId === msg.id}
                              onClick={() => handleResolveContradiction(msg, 'dismiss')}
                              className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-300 font-medium transition-colors whitespace-nowrap"
                            >
                              Keep Both Facts
                            </button>
                          </div>
                        ) : (
                          <p className="mt-2.5 text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Conflict resolved</span>
                          </p>
                        )}
                      </div>
                    )}

                    {/* Assistant Metadata & Controls (Zero-Pill unboxed format) */}
                    {!isUser && (
                      <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>Intent: {msg.intent || 'general'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Confidence:{' '}
                            {msg.confidenceScore
                              ? `${Math.round(msg.confidenceScore * 100)}%`
                              : '85%'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {msg.language === 'ta'
                              ? 'தமிழ்'
                              : msg.language === 'mixed'
                              ? 'English / தமிழ்'
                              : 'English'}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {msg.memoryRefsJson?.length > 0 && (
                            <button
                              onClick={() =>
                                setExpandedMemoryMsgId((cur) =>
                                  cur === msg.id ? null : msg.id
                                )
                              }
                              className="text-indigo-300 hover:text-indigo-200 transition-colors whitespace-nowrap"
                            >
                              {expandedMemoryMsgId === msg.id
                                ? 'Hide Memory Context'
                                : `Memory Context (${msg.memoryRefsJson.length})`}
                            </button>
                          )}

                          <button
                            onClick={() => handleSpeakMessage(msg.id, msg.content)}
                            disabled={loadingAudioMsgId === msg.id}
                            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                            title="Listen to AI speech response"
                          >
                            {loadingAudioMsgId === msg.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : speakingMsgId === msg.id ? (
                              <VolumeX className="w-3.5 h-3.5 text-indigo-400" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {speakingMsgId === msg.id ? 'Stop' : 'Listen'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Expandable Retrieved Memory Trace */}
                    {!isUser &&
                      expandedMemoryMsgId === msg.id &&
                      msg.memoryRefsJson?.length > 0 && (
                        <div className="mt-2.5 pt-2.5 border-t border-slate-800/70 space-y-1.5 text-xs">
                          <p className="text-slate-400 font-medium">
                            Retrieved semantic memories used for this response:
                          </p>
                          {msg.memoryRefsJson.map((ref) => (
                            <div
                              key={ref.memoryId}
                              className="flex items-baseline justify-between gap-3 text-slate-300 py-1 border-b border-slate-800/40 last:border-0"
                            >
                              <span className="truncate">
                                [{ref.category}] {ref.content}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-indigo-300 shrink-0">
                                {Math.round(ref.similarity * 100)}% match
                              </span>
                            </div>
                          ))}
                          {msg.confidenceReason && (
                            <p className="text-slate-500 pt-1">
                              Confidence note: {msg.confidenceReason}
                            </p>
                          )}
                        </div>
                      )}
                  </div>

                  {/* Follow-up suggestions */}
                  {isLastAssistant && msg.followUpsJson?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 max-w-[92%]">
                      {msg.followUpsJson.map((q, i) => (
                        <button
                          key={i}
                          onClick={() => handleSendMessage(q)}
                          className="text-left text-xs px-3 py-1.5 rounded-lg bg-[#101421] hover:bg-[#171E31] border border-slate-800 hover:border-indigo-500/40 text-slate-300 hover:text-indigo-200 transition-colors"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Automated tasks confirmation banner */}
          {latestTasksNotice.length > 0 && (
            <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/30 text-xs text-emerald-200">
              <p className="font-display font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Automated {latestTasksNotice.length}{' '}
                  {latestTasksNotice.length === 1 ? 'task' : 'tasks'} into Tasks & Goals:
                </span>
              </p>
              <div className="mt-1.5 space-y-1 pl-6 text-slate-300">
                {latestTasksNotice.map((t) => (
                  <div key={t.id}>
                    {t.title}
                    {t.deadline ? ` · Due ${t.deadline}` : ''}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Typing / Thinking Indicator */}
          {sending && (
            <div className="flex items-start">
              <div className="px-4 py-3 rounded-2xl bg-[#101421] border border-slate-800/90 text-xs text-slate-400 flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                <span>
                  Analyzing intent, searching memory, and generating response...
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Friendly Error Bar */}
      {error && (
        <div className="mx-auto w-full max-w-3xl px-4 pb-2">
          <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="font-medium text-rose-100">{error}</p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => handleSendMessage(lastFailedPrompt)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-100 font-medium whitespace-nowrap"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-rose-300 hover:text-white underline px-1"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Message Composer */}
      <div className="border-t border-slate-800/80 bg-[#0B0E17] px-4 md:px-8 py-4">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-end gap-2.5 rounded-2xl bg-[#111625] border border-slate-800 focus-within:border-indigo-500/60 p-2.5 transition-colors">
            <button
              type="button"
              onClick={handleToggleRecording}
              disabled={transcribing || sending}
              title={recording ? 'Stop voice recording' : 'Speak in English or Tamil'}
              className={`shrink-0 h-10 w-10 rounded-xl flex items-center justify-center transition-colors ${
                recording
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'bg-slate-800/70 hover:bg-slate-800 text-slate-300'
              }`}
            >
              {transcribing ? (
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              ) : recording ? (
                <Square className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                recording
                  ? 'Listening... click stop when finished'
                  : transcribing
                  ? 'Transcribing voice...'
                  : 'Message EchoMind AI in English or தமிழ்...'
              }
              className="flex-1 bg-transparent text-[15px] text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none py-2 px-1 max-h-40"
            />

            <button
              type="button"
              onClick={() => handleSendMessage()}
              disabled={!input.trim() || sending}
              className="shrink-0 h-10 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium text-sm flex items-center gap-1.5 transition-all whitespace-nowrap"
            >
              <span>Send</span>
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 text-center">
            Memories, preferences, and extracted tasks stay isolated to your account in PostgreSQL.
          </p>
        </div>
      </div>
    </div>
  );
}
