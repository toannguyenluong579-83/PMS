import React, { useEffect, useState } from 'react';
import { ArrowRight, Search, Sparkles, X } from 'lucide-react';
import { PMSState } from '../core/pmsData';
import { SearchResultItem } from '../core/pmsEngine';
import { runContextualSearch } from '../services/aiClient';

interface ContextualSearchModalProps {
  open: boolean;
  state: PMSState;
  isOnline: boolean;
  onClose: () => void;
  onNavigate: (targetView: string) => void;
}

const SUGGESTED_QUERIES = [
  'vượt tổng mức đầu tư',
  'thiếu thiết bị đầm dùi',
  'chậm giải phóng mặt bằng',
  'thanh toán đợt 3',
  'thay đổi cao độ tuyến N2',
];

export const ContextualSearchModal: React.FC<ContextualSearchModalProps> = ({
  open,
  state,
  isOnline,
  onClose,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [usedAI, setUsedAI] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (!query.trim()) {
      setResults([]);
      setAiInsight(null);
      setUsedAI(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      const res = await runContextualSearch(state, query, isOnline);
      if (!cancelled) {
        setResults(res.results);
        setAiInsight(res.aiInsight);
        setUsedAI(res.usedAI);
        setLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open, state, isOnline]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-3 pt-12 backdrop-blur-xs sm:p-6 sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm ngữ cảnh thông minh"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#18222b]">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <Search className="h-5 w-5 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo ngữ cảnh: 'vượt ngân sách', 'thiếu thiết bị', 'hồ sơ cốt thép'..."
            aria-label="Nhập nội dung tìm kiếm ngữ cảnh"
            className="w-full border-0 bg-transparent p-0 text-sm text-slate-900 placeholder-slate-400 focus:outline-none dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm"
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4">
          {!query.trim() && (
            <div>
              <div className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                Gợi ý truy vấn ngữ cảnh
              </div>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUERIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuery(q)}
                    className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#0b6b63] hover:text-[#0b6b63] dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300 dark:hover:border-[#3fb6a8] dark:hover:text-[#3fb6a8]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading && (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Đang phân tích ngữ cảnh dữ liệu {isOnline ? 'với AI' : 'ngoại tuyến'}...
            </div>
          )}

          {!loading && aiInsight && (
            <div className="mb-3 flex items-start gap-2.5 rounded-lg border border-[#0b6b63]/30 bg-[#e6f1ef]/70 p-3 text-xs leading-relaxed text-slate-800 dark:border-[#3fb6a8]/30 dark:bg-[#17302f]/60 dark:text-slate-100">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
              <div>
                <span className="font-semibold">Tổng hợp ngữ cảnh: </span>
                {aiInsight}
              </div>
            </div>
          )}

          {!loading && query.trim() && results.length === 0 && (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Không tìm thấy kết quả phù hợp với “{query}”.
            </div>
          )}

          {!loading && results.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.targetView);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 rounded-lg"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-[#0b6b63] dark:text-[#3fb6a8]">
                        {item.typeLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{item.projectCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.matchReason}</span>
                    </div>
                    <div className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                      {item.subtitle}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-400">
          <span>
            {usedAI
              ? 'Chế độ tìm kiếm ngữ cảnh Gemini AI'
              : isOnline
              ? 'Tìm kiếm chỉ mục cục bộ & ngữ nghĩa'
              : 'Tìm kiếm ngoại tuyến trên kho mã hóa cục bộ'}
          </span>
          <span className="hidden sm:inline">Esc để đóng</span>
        </div>
      </div>
    </div>
  );
};
