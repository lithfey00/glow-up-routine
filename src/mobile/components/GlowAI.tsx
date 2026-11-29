import { useCallback, useEffect, useRef, useState } from 'react';
import * as Icons from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useMobileApp } from '../context/MobileAppContext';
import { haptic } from '../lib/haptics';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

const WELCOME_MESSAGE =
  "Hi gorgeous! I'm Glow AI, your personal glow-up companion. I can help you build self-care routines, skincare tips, daily motivation, healthy habits, and a personalized glow-up plan. Ask me anything in Dutch or English!";

const SUGGESTIONS = [
  'Make me a morning glow-up routine',
  'Geef me motivatie voor vandaag',
  'Suggest a 5-min skincare routine',
  'Help me build a healthy habit',
];

const GLOW_FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/glow-ai`;

export function GlowAI() {
  const { sessionId, userStats, prefs, completedToday, buddyXp } = useMobileApp();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    const { data, error } = await supabase
      .from('glow_ai_messages')
      .select('id, role, content, created_at')
      .eq('user_id', sessionId)
      .order('created_at', { ascending: true })
      .limit(50);

    if (error) {
      setError('Could not load your chat history.');
      setLoadingHistory(false);
      return;
    }
    setError(null);
    setMessages((data || []) as ChatMessage[]);
    setLoadingHistory(false);
  }, [sessionId]);

  useEffect(() => {
    if (open && messages.length === 0 && !loadingHistory) {
      loadHistory();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setInput('');
    setError(null);
    haptic('selection');

    const userMsg: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const context = {
        focus: prefs?.focus,
        timeBudget: prefs?.timeBudget,
        level: userStats?.level,
        streak: userStats?.current_streak,
        glowPoints: userStats?.glow_points,
        totalCompleted: userStats?.total_completed,
        todayCompleted: completedToday.size,
        buddyStage: undefined as string | undefined,
        buddyXp,
      };

      const response = await fetch(GLOW_FUNCTION_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          messages: [...messages, { role: 'user', content: trimmed }].map((m) => ({
            role: m.role,
            content: m.content,
          })),
          user_id: sessionId,
          context,
          language: 'nl',
          allowPersonalData: true,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        const errMsg = (errBody && typeof errBody.error === 'string') ? errBody.error : `Request failed (${response.status})`;
        throw new Error(errMsg);
      }

      const data = await response.json();
      if (!data || typeof data.reply !== 'string') {
        const errMsg = (data && typeof data.error === 'string') ? data.error : 'Glow AI returned an unexpected response.';
        throw new Error(errMsg);
      }

      const assistantMsg: ChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      setError(msg);
      haptic('error');
    } finally {
      setLoading(false);
    }
  }, [loading, messages, sessionId, prefs, userStats, completedToday, buddyXp]);

  const handleOpen = () => {
    haptic('selection');
    setOpen(true);
  };

  const handleClose = () => {
    haptic('selection');
    setOpen(false);
  };

  const handleSuggestion = (s: string) => {
    handleSend(s);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSend(input);
  };

  if (!open) {
    return (
      <button
        onClick={handleOpen}
        aria-label="Open Glow AI chat"
        className="fixed right-4 bottom-24 z-50 w-14 h-14 rounded-full bg-gradient-to-br from-pink-500 to-violet-500 shadow-xl shadow-pink-300/50 dark:shadow-purple-900/50 flex items-center justify-center hover:scale-110 active:scale-95 transition-all animate-float"
      >
        <span className="absolute inset-0 rounded-full bg-gradient-to-br from-pink-400 to-violet-400 opacity-60 blur-md animate-glow-pulse" />
        <Icons.Sparkles className="relative w-6 h-6 text-white" fill="white" />
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-gradient-to-br from-pink-50 via-violet-50 to-blue-50 dark:from-slate-900 dark:via-purple-950 dark:to-slate-900 animate-fade-in">
      {/* Header */}
      <div className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl border-b border-pink-100 dark:border-purple-900/40">
        <div className="mx-auto max-w-md flex items-center gap-3">
          <div className="relative w-10 h-10 rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 flex items-center justify-center shadow-lg flex-shrink-0">
            <Icons.Sparkles className="w-5 h-5 text-white" fill="white" />
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white dark:border-slate-900" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold bg-gradient-to-r from-pink-600 to-violet-600 dark:from-pink-300 dark:to-purple-300 bg-clip-text text-transparent">
              Glow AI
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-purple-300/60 truncate">Your personal glow-up companion</p>
          </div>
          <button
            onClick={handleClose}
            aria-label="Close chat"
            className="w-9 h-9 rounded-xl bg-white/80 dark:bg-slate-800/80 flex items-center justify-center text-gray-500 dark:text-purple-300/70 hover:scale-105 active:scale-95 transition-all"
          >
            <Icons.X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 scrollbar-none">
        <div className="mx-auto max-w-md space-y-3">
          {loadingHistory && messages.length === 0 && (
            <div className="flex items-center justify-center py-12">
              <Icons.Loader2 className="w-6 h-6 text-pink-400 animate-spin" />
            </div>
          )}

          {!loadingHistory && messages.length === 0 && (
            <div className="animate-fade-in space-y-4">
              <div className="flex justify-start">
                <div className="flex gap-2 max-w-[85%]">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-pink-500 to-violet-500 flex items-center justify-center flex-shrink-0 self-end">
                    <Icons.Sparkles className="w-4 h-4 text-white" fill="white" />
                  </div>
                  <div className="rounded-2xl rounded-bl-md bg-white/80 dark:bg-slate-800/80 px-4 py-3 shadow-sm">
                    <p className="text-sm text-gray-700 dark:text-purple-100 leading-relaxed">{WELCOME_MESSAGE}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-400 dark:text-purple-300/60 px-1">Try asking:</p>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSuggestion(s)}
                    className="w-full text-left px-4 py-2.5 rounded-2xl bg-white/70 dark:bg-slate-800/60 border border-pink-100 dark:border-purple-900/40 text-sm text-gray-600 dark:text-purple-200/80 hover:scale-[1.02] active:scale-100 transition-all"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}>
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-pink-500 to-violet-500 flex items-center justify-center flex-shrink-0 self-end mr-2">
                  <Icons.Sparkles className="w-4 h-4 text-white" fill="white" />
                </div>
              )}
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-3 shadow-sm text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'rounded-br-md bg-gradient-to-r from-pink-500 to-violet-500 text-white'
                    : 'rounded-bl-md bg-white/80 dark:bg-slate-800/80 text-gray-700 dark:text-purple-100'
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start animate-fade-in">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-pink-500 to-violet-500 flex items-center justify-center flex-shrink-0 self-end mr-2">
                <Icons.Sparkles className="w-4 h-4 text-white" fill="white" />
              </div>
              <div className="rounded-2xl rounded-bl-md bg-white/80 dark:bg-slate-800/80 px-4 py-3.5 shadow-sm">
                <div className="flex gap-1">
                  <span className="w-2 h-2 rounded-full bg-pink-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 rounded-full bg-violet-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 rounded-full bg-pink-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="flex justify-center animate-fade-in">
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800/50 max-w-[90%]">
                <Icons.AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
                <p className="text-xs text-rose-600 dark:text-rose-300">{error}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input */}
      <div className="px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl border-t border-pink-100 dark:border-purple-900/40">
        <form onSubmit={handleSubmit} className="mx-auto max-w-md flex items-end gap-2">
          <div className="flex-1 bg-white dark:bg-slate-800 rounded-2xl border border-pink-100 dark:border-purple-900/40 px-4 py-2.5 focus-within:ring-2 focus-within:ring-pink-300 dark:focus-within:ring-pink-500/40 transition-all">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend(input);
                }
              }}
              rows={1}
              placeholder="Type your message…"
              disabled={loading}
              className="w-full bg-transparent text-sm text-gray-700 dark:text-purple-100 placeholder:text-gray-400 dark:placeholder:text-purple-300/40 resize-none outline-none max-h-24"
            />
          </div>
          <button
            type="submit"
            disabled={!input.trim() || loading}
            aria-label="Send message"
            className="w-11 h-11 rounded-2xl bg-gradient-to-r from-pink-500 to-violet-500 text-white flex items-center justify-center shadow-lg disabled:opacity-40 disabled:shadow-none hover:scale-105 active:scale-95 transition-all flex-shrink-0"
          >
            {loading ? <Icons.Loader2 className="w-5 h-5 animate-spin" /> : <Icons.Send className="w-5 h-5" />}
          </button>
        </form>
        <p className="mx-auto max-w-md text-center text-[10px] text-gray-400 dark:text-purple-300/40 mt-1.5">
          Glow AI gives friendly self-care tips — not medical advice.
        </p>
      </div>
    </div>
  );
}
