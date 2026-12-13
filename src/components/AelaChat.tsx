import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  Loader2,
  Maximize2,
  Minus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AelaActionLink,
  AelaClientError,
  AelaHistoryTurn,
  MAX_AELA_MESSAGE_LENGTH,
  sendAelaMessage,
} from '../services/aela';

interface AelaChatProps {
  onOpenHire?: () => void;
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AelaActionLink[];
  isWelcome?: boolean;
}

type PanelMode = 'closed' | 'open' | 'minimized';

const WELCOME_MESSAGE: ChatMessageItem = {
  id: 'aela-welcome',
  role: 'assistant',
  isWelcome: true,
  content:
    "Hi, I'm Aela — Jethro Samson's portfolio assistant. Ask me about his software work, AI and Web3 projects, tech stack, or how to start a project together.",
};

const SUGGESTED_QUESTIONS: string[] = [
  'Who is Jethro Samson?',
  'What projects has he built?',
  'Can he build an AI application?',
  'Does he work on Web3 projects?',
  'How can I hire him?',
];

function createMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isSafeExternalHref(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const AelaChat: React.FC<AelaChatProps> = ({ onOpenHire }) => {
  const [panelMode, setPanelMode] = useState<PanelMode>('closed');
  const [messages, setMessages] = useState<ChatMessageItem[]>([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [errorState, setErrorState] = useState<{
    message: string;
    canRetry: boolean;
    lastAttemptText?: string;
    isUnconfigured?: boolean;
    isRateLimited?: boolean;
    retryAfterSeconds?: number;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const isCoolingDown = cooldownSeconds > 0;

  React.useEffect(() => {
    if (!isCoolingDown) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCoolingDown]);

  const hasUserMessages = messages.some((m) => m.role === 'user');
  const userMessageCount = messages.filter((m) => m.role === 'user').length;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el && panelMode === 'open') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, isSending, errorState, panelMode]);

  useEffect(() => {
    if (panelMode === 'open') {
      const timer = setTimeout(() => {
        textareaRef.current?.focus();
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [panelMode]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && panelMode === 'open') {
        setPanelMode('minimized');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [panelMode]);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  const handleActionTrigger = (action: AelaActionLink) => {
    if (action.kind === 'hire') {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setPanelMode('minimized');
      }
      onOpenHire?.();
      return;
    }

    if (action.kind === 'section' && /^#[a-zA-Z0-9_-]+$/.test(action.target)) {
      const targetEl = document.getElementById(action.target.slice(1));
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth' });
        if (typeof window !== 'undefined' && window.innerWidth < 640) {
          setPanelMode('minimized');
        }
      }
      return;
    }

    if (action.kind === 'external' && isSafeExternalHref(action.target)) {
      window.open(action.target, '_blank', 'noopener,noreferrer');
    }
  };

  const renderInlineContent = (text: string): React.ReactNode[] => {
    // Parse markdown links [label](url), bare https URLs, and **bold** spans safely without HTML injection
    const tokenRegex =
      /(\[([^\]]+)\]\(((?:https:\/\/[^\s)]+|#[a-zA-Z0-9_-]+))\)|https:\/\/[^\s)]+|\*\*([^*]+)\*\*)/g;
    const nodes: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let partKey = 0;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(text.slice(lastIndex, match.index));
      }

      if (match[2] && match[3]) {
        const label = match[2];
        const href = match[3];
        if (href.startsWith('#')) {
          nodes.push(
            <button
              key={`link-${partKey++}`}
              type="button"
              onClick={() => handleActionTrigger({ label, kind: 'section', target: href })}
              className="text-[#0071E3] hover:underline font-medium inline cursor-pointer"
            >
              {label}
            </button>
          );
        } else if (isSafeExternalHref(href)) {
          nodes.push(
            <a
              key={`ext-${partKey++}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0071E3] hover:underline font-medium inline-flex items-center gap-0.5"
            >
              <span>{label}</span>
              <ArrowUpRight className="w-3 h-3 inline flex-shrink-0" />
            </a>
          );
        } else {
          nodes.push(label);
        }
      } else if (match[0].startsWith('https://')) {
        const cleanUrl = match[0].replace(/[.,!?;:]+$/, '');
        const trailing = match[0].slice(cleanUrl.length);
        if (isSafeExternalHref(cleanUrl)) {
          nodes.push(
            <React.Fragment key={`url-${partKey++}`}>
              <a
                href={cleanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0071E3] hover:underline font-medium break-all"
              >
                {cleanUrl.replace(/^https?:\/\//, '')}
              </a>
              {trailing}
            </React.Fragment>
          );
        } else {
          nodes.push(match[0]);
        }
      } else if (match[4]) {
        nodes.push(
          <strong key={`bold-${partKey++}`} className="font-semibold text-[#111827]">
            {match[4]}
          </strong>
        );
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex));
    }

    return nodes;
  };

  const renderMessageFormatted = (content: string) => {
    const lines = content.split(/\r?\n/);
    return (
      <div className="space-y-1.5 leading-relaxed">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          if (!trimmed) {
            return <div key={`sp-${idx}`} className="h-1" />;
          }

          const bulletMatch = trimmed.match(/^(?:[-•*])\s+(.+)$/);
          if (bulletMatch) {
            return (
              <div key={`li-${idx}`} className="flex items-start gap-2 pl-0.5">
                <span className="mt-[7px] w-1 h-1 rounded-full bg-[#0071E3] flex-shrink-0" />
                <span>{renderInlineContent(bulletMatch[1])}</span>
              </div>
            );
          }

          return <p key={`p-${idx}`}>{renderInlineContent(trimmed)}</p>;
        })}
      </div>
    );
  };

  const submitPrompt = async (rawText: string, skipAppendUser = false) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending || inFlightRef.current || cooldownSeconds > 0) return;

    if (trimmed.length > MAX_AELA_MESSAGE_LENGTH) {
      setErrorState({
        message: `Please keep your message within ${MAX_AELA_MESSAGE_LENGTH} characters.`,
        canRetry: false,
      });
      return;
    }

    // Preserve previous turns before appending the current user message
    // (on retry of an already-appended user turn, exclude the trailing user turn)
    setErrorState(null);

    const historySource = skipAppendUser ? messages.slice(0, -1) : messages;
    const historyTurns: AelaHistoryTurn[] = historySource
      .filter((m) => !m.isWelcome)
      .map((m) => ({ role: m.role, content: m.content }));

    if (!skipAppendUser) {
      const userMsg: ChatMessageItem = {
        id: createMessageId(),
        role: 'user',
        content: trimmed,
      };
      setMessages((prev) => [...prev, userMsg]);
      setInputValue('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }

    inFlightRef.current = true;
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setIsSending(true);
    try {
      const result = await sendAelaMessage({
        message: trimmed,
        history: historyTurns,
        website: honeypot,
        signal: controller.signal,
      });

      const assistantMsg: ChatMessageItem = {
        id: createMessageId(),
        role: 'assistant',
        content: result.reply,
        actions: result.actions,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }

      if (err instanceof AelaClientError) {
        const isUnconfigured = err.code === 'AI_NOT_CONFIGURED' || err.status === 503;
        const isRateLimited =
          err.status === 429 || err.code === 'RATE_LIMITED' || err.code === 'AI_RATE_LIMITED';
        const waitSeconds = isRateLimited
          ? typeof err.retryAfterSeconds === 'number' && err.retryAfterSeconds > 0
            ? Math.ceil(err.retryAfterSeconds)
            : 30
          : 0;
        if (isRateLimited && waitSeconds > 0) {
          setCooldownSeconds(waitSeconds);
        }
        setErrorState({
          message: err.message,
          canRetry: !isUnconfigured && err.status !== 400 && err.status !== 403,
          lastAttemptText: trimmed,
          isUnconfigured,
          isRateLimited,
          retryAfterSeconds: waitSeconds > 0 ? waitSeconds : undefined,
        });
      } else {
        setErrorState({
          message: 'Something went wrong while contacting Aela. Please try again.',
          canRetry: true,
          lastAttemptText: trimmed,
        });
      }
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
        inFlightRef.current = false;
        setIsSending(false);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPrompt(inputValue);
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (inputValue.trim() && !isSending && !inFlightRef.current && cooldownSeconds <= 0) {
        void submitPrompt(inputValue);
      }
    }
  };

  const handleResetChat = () => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    inFlightRef.current = false;
    setIsSending(false);
    setErrorState(null);
    setInputValue('');
    setMessages([WELCOME_MESSAGE]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleCloseChat = () => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    inFlightRef.current = false;
    setIsSending(false);
    setPanelMode('closed');
  };

  const handleRetryLast = () => {
    if (!errorState?.lastAttemptText || isSending || inFlightRef.current || cooldownSeconds > 0) {
      return;
    }
    // Remove duplicate trailing user message from history calculation cleanly before retrying
    const retryText = errorState.lastAttemptText;
    const prevMessages = messages;
    const lastMsg = prevMessages[prevMessages.length - 1];
    const alreadyAppended = lastMsg?.role === 'user' && lastMsg.content === retryText;
    void submitPrompt(retryText, alreadyAppended);
  };

  return (
    <div className="fixed bottom-3.5 right-3.5 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end">
      <AnimatePresence mode="wait">
        {panelMode === 'open' ? (
          <motion.section
            key="aela-panel"
            role="dialog"
            aria-label="Aela AI Portfolio Assistant"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ type: 'spring', damping: 28, stiffness: 340 }}
            className="w-[calc(100vw-1.75rem)] sm:w-[392px] h-[min(76dvh,580px)] max-h-[calc(100dvh-5.25rem)] bg-white rounded-[22px] border border-black/[0.08] shadow-[0_20px_55px_-12px_rgba(15,23,42,0.18)] flex flex-col overflow-hidden"
          >
            {/* Apple-inspired Clean Header */}
            <header className="px-4 py-3.5 border-b border-[#E5E7EB]/80 bg-white/95 flex items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#EFF6FF] border border-[#0071E3]/15 text-[#0071E3] flex items-center justify-center flex-shrink-0">
                  <Sparkles className="w-4 h-4 stroke-[2]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-[14px] font-semibold text-[#111827] tracking-[-0.01em] leading-none">
                      Aela
                    </h2>
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#0071E3]/80 flex-shrink-0"
                      title="Ready"
                    />
                  </div>
                  <p className="text-[11.5px] text-[#6B7280] mt-1 leading-none truncate">
                    Jethro&apos;s Portfolio Assistant
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 flex-shrink-0">
                {hasUserMessages && (
                  <button
                    type="button"
                    onClick={handleResetChat}
                    title="Start new conversation"
                    aria-label="Reset conversation"
                    className="w-7 h-7 rounded-full text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPanelMode('minimized')}
                  title="Minimize"
                  aria-label="Minimize Aela assistant"
                  className="w-7 h-7 rounded-full text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleCloseChat}
                  title="Close"
                  aria-label="Close Aela assistant"
                  className="w-7 h-7 rounded-full text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Message Thread */}
            <div
              ref={scrollContainerRef}
              aria-live="polite"
              className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-white"
            >
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[86%] text-[13.5px] px-3.5 py-2.5 ${
                        isUser
                          ? 'bg-[#0071E3] text-white rounded-[18px] rounded-br-[5px] shadow-sm'
                          : 'bg-[#F5F5F7] text-[#1D1D1F] rounded-[18px] rounded-bl-[5px] border border-black/[0.04]'
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap leading-relaxed break-words">
                          {msg.content}
                        </p>
                      ) : (
                        renderMessageFormatted(msg.content)
                      )}
                    </div>

                    {!isUser && msg.actions && msg.actions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2 max-w-[90%]">
                        {msg.actions.map((action) => (
                          <button
                            key={`${action.kind}-${action.target}`}
                            type="button"
                            onClick={() => handleActionTrigger(action)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[#EFF6FF] text-[#0071E3] hover:bg-[#DBEAFE] border border-[#0071E3]/15 transition-colors cursor-pointer"
                          >
                            <span>{action.label}</span>
                            {action.kind === 'external' && (
                              <ArrowUpRight className="w-3 h-3" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </motion.div>
                );
              })}

              {/* Starter Suggested Questions */}
              {!hasUserMessages && !isSending && (
                <div className="pt-1">
                  <p className="text-[11px] font-medium text-[#86868B] mb-2 pl-0.5">
                    Suggested questions
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTED_QUESTIONS.map((question) => (
                      <button
                        key={question}
                        type="button"
                        onClick={() => void submitPrompt(question)}
                        className="text-left px-3 py-1.5 rounded-full text-[12px] font-medium bg-[#F5F5F7] hover:bg-[#E8F1FC] text-[#1D1D1F] hover:text-[#0071E3] border border-black/[0.06] hover:border-[#0071E3]/25 transition-colors cursor-pointer"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Typing Indicator */}
              {isSending && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-start"
                >
                  <div className="bg-[#F5F5F7] border border-black/[0.04] rounded-[18px] rounded-bl-[5px] px-4 py-3 inline-flex items-center gap-1.5">
                    <span className="sr-only">Aela is thinking</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#86868B] animate-bounce [animation-delay:-0.25s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#86868B] animate-bounce [animation-delay:-0.12s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#86868B] animate-bounce" />
                  </div>
                </motion.div>
              )}

              {/* Graceful Error State */}
              {errorState && !isSending && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#F5F5F7] border border-black/[0.08] p-3 text-[12.5px] text-[#374151] space-y-2"
                >
                  <p className="leading-snug">{errorState.message}</p>
                  {errorState.isRateLimited && (
                    <p className="text-[11.5px] text-[#6B7280]">
                      {cooldownSeconds > 0
                        ? `Available again in ${cooldownSeconds}s.`
                        : 'You can try sending your message again.'}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {errorState.canRetry && cooldownSeconds <= 0 && (
                      <button
                        type="button"
                        onClick={handleRetryLast}
                        className="px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-white border border-black/[0.09] text-[#111827] hover:bg-gray-50 transition-colors cursor-pointer"
                      >
                        Try again
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleActionTrigger({
                          label: 'Open Hire Me',
                          kind: 'hire',
                          target: 'hire-modal',
                        })
                      }
                      className="px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[#EFF6FF] text-[#0071E3] hover:bg-[#DBEAFE] transition-colors cursor-pointer"
                    >
                      Open Hire Me
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleActionTrigger({
                          label: 'Contact Section',
                          kind: 'section',
                          target: '#contact',
                        })
                      }
                      className="px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-white border border-black/[0.09] text-[#111827] hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      Go to Contact
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleFormSubmit}
              className="px-3.5 pt-2.5 pb-3 border-t border-[#E5E7EB]/80 bg-[#FAFAFA] flex-shrink-0"
            >
              {/* Hidden Bot Honeypot */}
              <input
                type="text"
                name="website"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />

              <div className="bg-white border border-black/[0.1] focus-within:border-[#0071E3] focus-within:ring-2 focus-within:ring-[#0071E3]/15 rounded-[18px] pl-3.5 pr-2 py-2 flex items-end gap-2 transition-all">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  maxLength={MAX_AELA_MESSAGE_LENGTH}
                  value={inputValue}
                  onChange={handleTextareaChange}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder="Ask Aela about Jethro..."
                  aria-label="Message Aela"
                  disabled={isSending}
                  className="flex-1 bg-transparent resize-none text-[13.5px] text-[#111827] placeholder-[#86868B] focus:outline-none max-h-[108px] leading-snug py-1 disabled:opacity-60"
                />

                <button
                  type="submit"
                  disabled={!inputValue.trim() || isSending || cooldownSeconds > 0}
                  aria-label={
                    isSending
                      ? 'Sending message'
                      : cooldownSeconds > 0
                        ? `Wait ${cooldownSeconds}s to send`
                        : 'Send message'
                  }
                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-all ${
                    inputValue.trim() && !isSending && cooldownSeconds <= 0
                      ? 'bg-[#0071E3] hover:bg-[#0062C4] text-white cursor-pointer shadow-sm'
                      : 'bg-[#E5E7EB] text-[#9CA3AF] cursor-not-allowed'
                  }`}
                >
                  {isSending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUp className="w-4 h-4 stroke-[2.25]" />
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between px-1 mt-1.5 text-[10.5px] text-[#86868B]">
                <span>Public portfolio assistant</span>
                {inputValue.length >= 450 && (
                  <span className="tabular-nums">
                    {inputValue.length}/{MAX_AELA_MESSAGE_LENGTH}
                  </span>
                )}
              </div>
            </form>
          </motion.section>
        ) : panelMode === 'minimized' ? (
          <motion.div
            key="aela-minimized"
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ type: 'spring', damping: 28, stiffness: 340 }}
            className="bg-white/95 backdrop-blur-md rounded-full border border-black/[0.09] shadow-[0_10px_30px_-8px_rgba(15,23,42,0.18)] pl-2.5 pr-2 py-1.5 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setPanelMode('open')}
              className="flex items-center gap-2 pr-1 cursor-pointer group"
              aria-label="Restore Aela chat"
            >
              <span className="w-7 h-7 rounded-full bg-[#EFF6FF] border border-[#0071E3]/15 text-[#0071E3] flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-3.5 h-3.5 stroke-[2]" />
              </span>
              <div className="text-left">
                <div className="text-[12.5px] font-semibold text-[#111827] leading-none group-hover:text-[#0071E3] transition-colors">
                  Aela
                </div>
                <div className="text-[10.5px] text-[#6B7280] leading-none mt-1">
                  {userMessageCount > 0
                    ? `${userMessageCount} ${userMessageCount === 1 ? 'question' : 'questions'}`
                    : 'Minimized'}
                </div>
              </div>
              <Maximize2 className="w-3.5 h-3.5 text-[#6B7280] group-hover:text-[#111827] ml-1" />
            </button>
            <button
              type="button"
              onClick={handleCloseChat}
              aria-label="Close Aela assistant"
              className="w-6 h-6 rounded-full text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ) : (
          <motion.button
            key="aela-launcher"
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onClick={() => setPanelMode('open')}
            aria-label="Open Aela AI assistant"
            className="group bg-white/95 backdrop-blur-md hover:bg-white text-[#111827] rounded-full border border-black/[0.09] shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18)] hover:shadow-[0_14px_34px_-6px_rgba(15,23,42,0.22)] hover:-translate-y-0.5 active:translate-y-0 pl-2 pr-4 py-2 inline-flex items-center gap-2.5 transition-all duration-200 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-full bg-[#0071E3] text-white flex items-center justify-center flex-shrink-0 transition-transform duration-200 group-hover:scale-105">
              <Sparkles className="w-3.5 h-3.5 stroke-[2]" />
            </span>
            <span className="text-[13px] font-semibold tracking-[-0.01em] text-[#111827]">
              Ask Aela
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};
