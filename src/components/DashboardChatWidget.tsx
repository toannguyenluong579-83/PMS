import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Square,
  WifiOff,
} from 'lucide-react';
import {
  CHAT_ROLE_PRESETS,
  CHAT_ROLE_PRESET_LIST,
  ChatModelMode,
  ChatRolePresetId,
  ChatTurn,
  buildFullSystemInstruction,
  getChatModelForMode,
  sanitizeChatHistoryForApi,
} from '../core/aiChatHelpers';
import { PMSState } from '../core/pmsData';
import { getCurrentUser, getVisibleProjects } from '../core/pmsEngine';
import { streamPmsChat } from '../services/aiClient';

interface DashboardChatWidgetProps {
  state: PMSState;
  isOnline: boolean;
}

export const DashboardChatWidget: React.FC<DashboardChatWidgetProps> = ({
  state,
  isOnline,
}) => {
  const [rolePreset, setRolePreset] = useState<ChatRolePresetId>('director');
  const [modelMode, setModelMode] = useState<ChatModelMode>('standard');
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const threadRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const user = getCurrentUser(state);
  const visibleProjects = getVisibleProjects(state);
  const activePreset = CHAT_ROLE_PRESETS[rolePreset];
  const activeModel = getChatModelForMode(modelMode);

  useEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleCopy = async (turnId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(turnId);
      setTimeout(() => {
        setCopiedId((prev) => (prev === turnId ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const handleClearThread = () => {
    if (isStreaming) return;
    setMessages([]);
    setErrorMsg(null);
    setLastPrompt(null);
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || isStreaming) return;

    if (!isOnline) {
      setErrorMsg(
        'Đang ở chế độ ngoại tuyến. Vui lòng bật kết nối mạng để trò chuyện với trợ lý Gemini.'
      );
      return;
    }

    setErrorMsg(null);
    setLastPrompt(text);

    const nowLabel = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userTurnId = `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const modelTurnId = `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const historyForApi = sanitizeChatHistoryForApi(messages);
    const systemInstruction = buildFullSystemInstruction(state, rolePreset);

    const userTurn: ChatTurn = {
      id: userTurnId,
      role: 'user',
      text,
      createdAt: nowLabel,
      rolePreset,
    };
    const modelTurnPlaceholder: ChatTurn = {
      id: modelTurnId,
      role: 'model',
      text: '',
      createdAt: nowLabel,
      model: activeModel,
      rolePreset,
    };

    setInput('');
    setMessages((prev) => [...prev, userTurn, modelTurnPlaceholder]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const fullReply = await streamPmsChat({
        message: text,
        history: historyForApi,
        systemInstruction,
        model: activeModel,
        signal: controller.signal,
        onDelta: (delta) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === modelTurnId ? { ...m, text: m.text + delta } : m))
          );
        },
      });

      if (!fullReply.trim()) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === modelTurnId
              ? {
                  ...m,
                  text: 'Chưa nhận được nội dung phản hồi từ mô hình.',
                  error: true,
                }
              : m
          )
        );
      }
      setLastPrompt(null);
    } catch (err) {
      if (controller.signal.aborted) {
        setMessages((prev) =>
          prev
            .map((m) =>
              m.id === modelTurnId && !m.text.trim()
                ? { ...m, text: 'Đã dừng phản hồi theo yêu cầu.', error: true }
                : m
            )
        );
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Không thể kết nối tới trợ lý AI Gemini.';
        setErrorMsg(msg);
        setMessages((prev) => prev.filter((m) => !(m.id === modelTurnId && !m.text.trim())));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsStreaming(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const renderInlineBoldAndCode = (line: string): React.ReactNode[] => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return tokens.map((tok, i) => {
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return (
          <strong key={i} className="font-semibold text-slate-900 dark:text-white">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
        return (
          <code
            key={i}
            className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-[#0b6b63] dark:bg-slate-800 dark:text-[#3fb6a8]"
          >
            {tok.slice(1, -1)}
          </code>
        );
      }
      return tok;
    });
  };

  const renderAssistantMarkdown = (raw: string) => {
    const lines = raw.split('\n');
    return (
      <div className="space-y-1.5 break-words">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={idx} className="h-1" />;
          if (/^#{1,4}\s+/.test(trimmed)) {
            const headingText = trimmed.replace(/^#{1,4}\s+/, '');
            return (
              <div
                key={idx}
                className="pt-1 font-semibold text-slate-900 dark:text-slate-100"
              >
                {renderInlineBoldAndCode(headingText)}
              </div>
            );
          }
          if (/^[-*•]\s+/.test(trimmed)) {
            const itemText = trimmed.replace(/^[-*•]\s+/, '');
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]" />
                <span className="min-w-0 flex-1">{renderInlineBoldAndCode(itemText)}</span>
              </div>
            );
          }
          if (/^\d+\.\s+/.test(trimmed)) {
            return (
              <div key={idx} className="pl-1">
                {renderInlineBoldAndCode(trimmed)}
              </div>
            );
          }
          return <div key={idx}>{renderInlineBoldAndCode(trimmed)}</div>;
        })}
      </div>
    );
  };

  return (
    <section
      aria-label="Trợ lý AI Tổng quan"
      data-testid="dashboard-chat-widget"
      className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b]"
    >
      {/* Header & Role/Model Controls */}
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="h-4 w-4 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Trợ lý AI Tổng quan
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              · {activePreset.shortLabel} ·{' '}
              <span className="font-mono">{activeModel}</span> · Phạm vi {visibleProjects.length} dự án
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activePreset.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
          <select
            aria-label="Chọn vai trò trợ lý AI"
            value={rolePreset}
            disabled={isStreaming}
            onChange={(e) => setRolePreset(e.target.value as ChatRolePresetId)}
            className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 disabled:opacity-60 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
          >
            {CHAT_ROLE_PRESET_LIST.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Chọn tốc độ mô hình Gemini"
            className="inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-[#10171d]"
          >
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => setModelMode('standard')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium transition ${
                modelMode === 'standard'
                  ? 'bg-[#0b6b63] text-white dark:bg-[#3fb6a8] dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Tiêu chuẩn
            </button>
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => setModelMode('fast')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium transition ${
                modelMode === 'fast'
                  ? 'bg-[#0b6b63] text-white dark:bg-[#3fb6a8] dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Nhanh
            </button>
          </div>

          <button
            type="button"
            onClick={handleClearThread}
            disabled={isStreaming || messages.length === 0}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Hội thoại mới</span>
          </button>
        </div>
      </div>

      {/* Scrollable Multi-Turn Message Thread */}
      <div
        ref={threadRef}
        role="log"
        aria-live="polite"
        aria-label="Lịch sử hội thoại trợ lý AI"
        data-testid="dashboard-chat-thread"
        className="max-h-[340px] min-h-[180px] space-y-3 overflow-y-auto bg-slate-50/70 p-4 dark:bg-[#10171d]/60"
      >
        {messages.length === 0 ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-300">
              <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
              <div className="min-w-0 space-y-1">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  Xin chào {user.name}. Trợ lý đang hoạt động ở vai trò{' '}
                  <span className="text-[#0b6b63] dark:text-[#3fb6a8]">
                    {activePreset.label}
                  </span>
                  .
                </div>
                <p className="leading-relaxed text-slate-500 dark:text-slate-400">
                  Hỏi đáp nhiều lượt liên tiếp về tiến độ, dòng tiền, hồ sơ PL02, nhật ký hiện trường hoặc rủi ro trong phạm vi {visibleProjects.length} dự án bạn được phân quyền.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Gợi ý câu hỏi nhanh theo vai trò:
              </div>
              <div className="flex flex-wrap gap-2">
                {activePreset.quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-[#0b6b63]/50 hover:text-[#0b6b63] disabled:opacity-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:border-[#3fb6a8]/50 dark:hover:text-[#3fb6a8]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((turn, idx) => {
            const isUser = turn.role === 'user';
            const isLatestStreamingTurn =
              isStreaming && !isUser && idx === messages.length - 1;

            return (
              <div
                key={turn.id}
                className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed sm:max-w-[82%] ${
                    isUser
                      ? 'bg-[#0b6b63] text-white dark:bg-[#3fb6a8] dark:text-slate-950'
                      : turn.error
                      ? 'border border-red-200 bg-red-50/80 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200'
                      : 'border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100'
                  }`}
                >
                  <div
                    className={`mb-1 flex items-center justify-between gap-3 text-[11px] ${
                      isUser
                        ? 'text-white/80 dark:text-slate-900/75'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <span className="font-medium">
                      {isUser
                        ? user.name
                        : CHAT_ROLE_PRESETS[turn.rolePreset || rolePreset].shortLabel}
                    </span>
                    <span className="font-mono tabular-nums">
                      {turn.createdAt}
                      {turn.model ? ` · ${turn.model}` : ''}
                    </span>
                  </div>

                  {turn.text ? (
                    isUser ? (
                      <div className="whitespace-pre-wrap break-words">{turn.text}</div>
                    ) : (
                      renderAssistantMarkdown(turn.text)
                    )
                  ) : (
                    <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0b6b63] dark:text-[#3fb6a8]" />
                      <span>Đang phân tích dữ liệu dự án...</span>
                    </div>
                  )}

                  {!isUser && !isLatestStreamingTurn && turn.text && !turn.error && (
                    <div className="mt-2 flex justify-end border-t border-slate-100 pt-1.5 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => void handleCopy(turn.id, turn.text)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-[#0b6b63] dark:text-slate-400 dark:hover:text-[#3fb6a8]"
                      >
                        {copiedId === turn.id ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Đã sao chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Offline / Error Alert + Multi-Turn Input Composer */}
      <div className="space-y-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800">
        {!isOnline && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>
              Chế độ ngoại tuyến đang bật — trợ lý Gemini cần kết nối mạng để trả lời.
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">{errorMsg}</span>
            </div>
            {lastPrompt && isOnline && !isStreaming && (
              <button
                type="button"
                onClick={() => void sendMessage(lastPrompt)}
                className="shrink-0 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-[#18222b] dark:text-red-300"
              >
                Thử lại
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="dashboard-ai-chat-input" className="sr-only">
              Nhập câu hỏi cho trợ lý AI Tổng quan
            </label>
            <textarea
              id="dashboard-ai-chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!isOnline && !isStreaming}
              placeholder={
                messages.length > 0
                  ? 'Hỏi tiếp để đào sâu phân tích (Enter để gửi, Shift+Enter xuống dòng)...'
                  : 'Đặt câu hỏi về tiến độ, dòng tiền, hồ sơ PL02 hoặc rủi ro (Enter để gửi)...'
              }
              className="min-h-[44px] w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0b6b63] focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
            />
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopStreaming}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 transition hover:bg-red-100 sm:w-auto dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Dừng</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() || !isOnline}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0b6b63] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#095952] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto dark:bg-[#3fb6a8] dark:text-slate-950 dark:hover:bg-[#35a195]"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Gửi</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </section>
  );
};
