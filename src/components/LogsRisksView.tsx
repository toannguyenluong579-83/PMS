import React, { useState } from 'react';
import { Download, FileDown, Paperclip, Trash2 } from 'lucide-react';
import {
  FormAttachment,
  PMSState,
  RiskItem,
  SiteLog,
  formatViDate,
} from '../core/pmsData';
import {
  canEditProject,
  canRole,
  formatAttachmentSize,
  getCurrentDateIso,
  getCurrentUser,
  getVisibleProjects,
} from '../core/pmsEngine';
import {
  downloadFormAttachment,
  readFormAttachmentFiles,
} from '../services/fileAttachments';

interface LogsViewProps {
  state: PMSState;
  onAddLog: (input: {
    pj: string;
    d: string;
    w: string;
    crew: number;
    work: string;
    issue: string;
    attachments?: FormAttachment[];
  }) => void;
  onConfirmLog: (logId: string) => void;
  onAttachLogFiles?: (logId: string, attachments: FormAttachment[]) => void;
  onRemoveLogAttachment?: (logId: string, attachmentId: string) => void;
  onNotify?: (msg: string) => void;
}

export const LogsView: React.FC<LogsViewProps> = ({
  state,
  onAddLog,
  onConfirmLog,
  onAttachLogFiles,
  onRemoveLogAttachment,
  onNotify,
}) => {
  const user = getCurrentUser(state);
  const visibleProjects = getVisibleProjects(state);
  const editableProjects = visibleProjects.filter((p) => canEditProject(user, p.code));
  const isEngineer = canRole(user, 'E') && editableProjects.length > 0;
  const isSupervisor = canRole(user, 'G');

  const [pj, setPj] = useState(editableProjects[0]?.code || visibleProjects[0]?.code || 'DA001');
  const selectedPj = editableProjects.some((p) => p.code === pj)
    ? pj
    : editableProjects[0]?.code || '';
  const [d, setD] = useState(() => getCurrentDateIso());
  const [w, setW] = useState('Nắng');
  const [crew, setCrew] = useState('');
  const [work, setWork] = useState('');
  const [issue, setIssue] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<FormAttachment[]>([]);
  const [readingFiles, setReadingFiles] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const visibleLogs = state.logs.filter((l) =>
    visibleProjects.some((p) => p.code === l.pj)
  );

  const handleDraftFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setReadingFiles(true);
    try {
      const { attachments, rejectedNames, quotaError } = await readFormAttachmentFiles({
        files,
        actor: user,
        stepIndex: 0,
      });
      if (attachments.length > 0) {
        setDraftAttachments((prev) => [...prev, ...attachments]);
      }
      if (quotaError) {
        setErr(quotaError);
      } else if (rejectedNames.length > 0) {
        setErr(
          `Tệp vượt giới hạn 10 MB không được đính kèm: ${rejectedNames.join(', ')}`
        );
      } else {
        setErr(null);
      }
    } finally {
      setReadingFiles(false);
    }
  };

  const handleRowFilesSelected = async (log: SiteLog, files: FileList | null) => {
    if (!files || files.length === 0 || !onAttachLogFiles) return;
    const { attachments, rejectedNames, quotaError } = await readFormAttachmentFiles({
      files,
      actor: user,
      stepIndex: log.ok ? 1 : 0,
    });
    if (attachments.length > 0) {
      onAttachLogFiles(log.id, attachments);
    }
    if (quotaError) {
      onNotify?.(quotaError);
    } else if (rejectedNames.length > 0) {
      onNotify?.(
        `Tệp vượt giới hạn 10 MB không được đính kèm: ${rejectedNames.join(', ')}`
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!work.trim()) {
      setErr('Vui lòng nhập công việc đã làm trong ngày.');
      return;
    }
    if (!selectedPj) {
      setErr('Bạn không có quyền chỉnh sửa dự án nào.');
      return;
    }
    setErr(null);
    onAddLog({
      pj: selectedPj,
      d,
      w,
      crew: Number(crew) || 0,
      work: work.trim(),
      issue: issue.trim(),
      attachments: draftAttachments,
    });
    setWork('');
    setIssue('');
    setCrew('');
    setDraftAttachments([]);
  };

  return (
    <div className="min-w-0 w-full max-w-full space-y-6 overflow-x-hidden">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
          Nhật ký thi công <span className="text-sm font-normal text-slate-500">(Mẫu số 8)</span>
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Ghi nhận nhân lực, thời tiết, ảnh/biên bản công trường ngoại tuyến và xác nhận giám sát
        </p>
      </div>

      {isEngineer && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <select
              aria-label="Dự án nhật ký"
              value={selectedPj}
              onChange={(e) => setPj(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              {editableProjects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Ngày nhật ký"
              value={d}
              onChange={(e) => setD(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <select
              aria-label="Thời tiết"
              value={w}
              onChange={(e) => setW(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              <option>Nắng</option>
              <option>Mưa</option>
              <option>Nhiều mây</option>
            </select>
            <input
              type="number"
              placeholder="Nhân lực"
              aria-label="Số nhân lực"
              value={crew}
              onChange={(e) => setCrew(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <input
              type="text"
              placeholder="Công việc đã làm *"
              aria-label="Công việc đã làm"
              value={work}
              onChange={(e) => setWork(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 lg:col-span-2 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
          </div>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="text"
              placeholder="Vướng mắc, an toàn lao động (nếu có)"
              aria-label="Vướng mắc, an toàn"
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              className="min-h-[40px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <label className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-[#0b6b63] hover:text-[#0b6b63] sm:w-auto dark:border-slate-600 dark:bg-[#10171d] dark:text-slate-200 dark:hover:border-[#3fb6a8] dark:hover:text-[#3fb6a8]">
              <Paperclip className="h-3.5 w-3.5" />
              <span>{readingFiles ? 'Đang đọc tệp...' : 'Đính kèm tệp (≤10 MB)'}</span>
              <input
                type="file"
                multiple
                aria-label="Đính kèm tệp nhật ký thi công"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.txt,.csv"
                onChange={(e) => {
                  handleDraftFilesSelected(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
            <button
              type="submit"
              disabled={readingFiles}
              className="min-h-[40px] w-full whitespace-nowrap rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] disabled:opacity-50 sm:w-auto dark:bg-[#3fb6a8] dark:text-slate-950"
            >
              Ghi nhật ký
            </button>
          </div>

          {draftAttachments.length > 0 && (
            <div className="mt-3 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-[#10171d]/70">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Tệp đính kèm sẽ lưu cùng nhật ký ({draftAttachments.length}):
              </div>
              <div className="flex flex-wrap gap-2">
                {draftAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
                  >
                    <Paperclip className="h-3 w-3 text-[#0b6b63] dark:text-[#3fb6a8]" />
                    <span className="max-w-[200px] truncate font-medium">{att.fileName}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {formatAttachmentSize(att.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftAttachments((prev) => prev.filter((x) => x.id !== att.id))
                      }
                      aria-label={`Bỏ tệp ${att.fileName}`}
                      className="rounded p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {err && (
            <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
              {err}
            </p>
          )}
        </form>
      )}

      <div className="space-y-3 md:hidden">
        {visibleLogs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#18222b]">
            Chưa có nhật ký.
          </div>
        ) : (
          visibleLogs.map((l) => {
            const canAttachToRow =
              Boolean(onAttachLogFiles) &&
              canEditProject(user, l.pj) &&
              canRole(user, 'E', 'G', 'D', 'I');
            const canRemoveFromRow =
              Boolean(onRemoveLogAttachment) &&
              canEditProject(user, l.pj) &&
              canRole(user, 'E', 'G', 'D', 'I');
            const attachments = l.attachments || [];

            return (
              <div
                key={`${l.id}-mobile`}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                        {l.pj}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {formatViDate(l.d)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {l.w} · <span className="font-mono">{l.crew}</span> nhân công
                    </div>
                  </div>

                  {l.ok ? (
                    <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Đã xác nhận
                    </span>
                  ) : isSupervisor && canEditProject(user, l.pj) ? (
                    <button
                      type="button"
                      onClick={() => onConfirmLog(l.id)}
                      className="min-h-[34px] shrink-0 rounded-lg bg-[#0b6b63] px-3 py-1 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                    >
                      Xác nhận
                    </button>
                  ) : (
                    <span className="shrink-0 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      Chờ xác nhận
                    </span>
                  )}
                </div>

                <div className="text-sm text-slate-900 dark:text-slate-100">{l.work}</div>
                {l.issue && (
                  <div className="text-xs text-amber-700 dark:text-amber-300">
                    Vướng mắc: {l.issue}
                  </div>
                )}

                {(attachments.length > 0 || canAttachToRow) && (
                  <div className="space-y-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                    {attachments.map((att) => (
                      <div
                        key={`${att.id}-m`}
                        className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                      >
                        <button
                          type="button"
                          onClick={async () => {
                            if (!(await downloadFormAttachment(att))) {
                              onNotify?.(
                                'Không thể tải tệp (thiếu dữ liệu gốc hoặc chưa có bản đệm ngoại tuyến).'
                              );
                            }
                          }}
                          aria-label={`Tải tệp ${att.fileName}`}
                          className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-left hover:text-[#0b6b63] dark:hover:text-[#3fb6a8]"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate font-medium">{att.fileName}</span>
                        </button>
                        <span className="shrink-0 font-mono text-[10px] text-slate-400">
                          {formatAttachmentSize(att.sizeBytes)}
                        </span>
                        {canRemoveFromRow && (
                          <button
                            type="button"
                            onClick={() => onRemoveLogAttachment?.(l.id, att.id)}
                            aria-label={`Xóa tệp ${att.fileName} khỏi ${l.id}`}
                            className="rounded p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    {canAttachToRow && (
                      <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#0b6b63] hover:text-[#0b6b63] dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200">
                        <Paperclip className="h-3.5 w-3.5" />
                        <span>Thêm tệp</span>
                        <input
                          type="file"
                          multiple
                          aria-label={`Đính kèm tệp cho nhật ký ${l.id}`}
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.txt,.csv"
                          onChange={(e) => {
                            handleRowFilesSelected(l, e.target.files);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
        <table className="w-full min-w-[780px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th className="px-4 py-3 font-medium">Ngày</th>
              <th className="px-4 py-3 font-medium">Dự án</th>
              <th className="px-4 py-3 font-medium">Thời tiết · nhân lực</th>
              <th className="px-4 py-3 font-medium">Công việc</th>
              <th className="px-4 py-3 font-medium">Vướng mắc</th>
              <th className="px-4 py-3 font-medium">Tệp đính kèm</th>
              <th className="px-4 py-3 font-medium">Giám sát</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleLogs.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-sm text-slate-500">
                  Chưa có nhật ký.
                </td>
              </tr>
            ) : (
              visibleLogs.map((l) => {
                const canAttachToRow =
                  Boolean(onAttachLogFiles) &&
                  canEditProject(user, l.pj) &&
                  canRole(user, 'E', 'G', 'D', 'I');
                const canRemoveFromRow =
                  Boolean(onRemoveLogAttachment) &&
                  canEditProject(user, l.pj) &&
                  canRole(user, 'E', 'G', 'D', 'I');
                const attachments = l.attachments || [];

                return (
                  <tr key={l.id}>
                    <td className="px-4 py-3 align-top font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {formatViDate(l.d)}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {l.pj}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-slate-600 dark:text-slate-300">
                      {l.w} · <span className="font-mono">{l.crew}</span>
                    </td>
                    <td className="px-4 py-3 align-top text-slate-900 dark:text-slate-100">
                      {l.work}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-slate-600 dark:text-slate-300">
                      {l.issue || '–'}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="space-y-1.5">
                        {attachments.length > 0 ? (
                          <div className="flex flex-col gap-1">
                            {attachments.map((att) => (
                              <div
                                key={att.id}
                                className="inline-flex max-w-[240px] items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                              >
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!(await downloadFormAttachment(att))) {
                                      onNotify?.(
                                        'Không thể tải tệp (thiếu dữ liệu gốc hoặc chưa có bản đệm ngoại tuyến).'
                                      );
                                    }
                                  }}
                                  title={`Tải xuống ${att.fileName}`}
                                  aria-label={`Tải tệp ${att.fileName}`}
                                  className="inline-flex min-w-0 flex-1 items-center gap-1 text-left hover:text-[#0b6b63] dark:hover:text-[#3fb6a8]"
                                >
                                  <Download className="h-3 w-3 shrink-0" />
                                  <span className="truncate font-medium">{att.fileName}</span>
                                </button>
                                <span className="shrink-0 font-mono text-[10px] text-slate-400">
                                  {formatAttachmentSize(att.sizeBytes)}
                                </span>
                                {canRemoveFromRow && (
                                  <button
                                    type="button"
                                    onClick={() => onRemoveLogAttachment?.(l.id, att.id)}
                                    aria-label={`Xóa tệp ${att.fileName} khỏi ${l.id}`}
                                    className="rounded p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Chưa có tệp</span>
                        )}

                        {canAttachToRow && (
                          <label className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0b6b63] hover:text-[#0b6b63] dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:border-[#3fb6a8] dark:hover:text-[#3fb6a8]">
                            <Paperclip className="h-3 w-3" />
                            <span>Thêm tệp</span>
                            <input
                              type="file"
                              multiple
                              aria-label={`Đính kèm tệp cho nhật ký ${l.id}`}
                              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.txt,.csv"
                              onChange={(e) => {
                                handleRowFilesSelected(l, e.target.files);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {l.ok ? (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          Đã xác nhận
                        </span>
                      ) : isSupervisor && canEditProject(user, l.pj) ? (
                        <button
                          type="button"
                          onClick={() => onConfirmLog(l.id)}
                          className="min-h-[36px] rounded-lg bg-[#0b6b63] px-3 py-1 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                        >
                          Xác nhận
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                          Chờ xác nhận
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface RisksViewProps {
  state: PMSState;
  onAddRisk: (input: {
    pj: string;
    ty: RiskItem['ty'];
    t: string;
    lv: RiskItem['lv'];
    amt: number;
  }) => void;
  onResolveRisk: (id: number) => void;
  onNotify?: (msg: string) => void;
}

export const RisksView: React.FC<RisksViewProps> = ({
  state,
  onAddRisk,
  onResolveRisk,
  onNotify,
}) => {
  const user = getCurrentUser(state);
  const visibleProjects = getVisibleProjects(state);
  const editableProjects = visibleProjects.filter((p) => canEditProject(user, p.code));
  const canResolve = canRole(user, 'D', 'I');

  const [pj, setPj] = useState(editableProjects[0]?.code || visibleProjects[0]?.code || 'DA001');
  const selectedPj = editableProjects.some((p) => p.code === pj)
    ? pj
    : editableProjects[0]?.code || '';
  const [ty, setTy] = useState<RiskItem['ty']>('Rủi ro');
  const [t, setT] = useState('');
  const [lv, setLv] = useState<RiskItem['lv']>('Cao');
  const [amt, setAmt] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const visibleRisks = state.risks.filter((r) =>
    visibleProjects.some((p) => p.code === r.pj)
  );

  const handleExportRisksPdf = async () => {
    setExportingPdf(true);
    try {
      const { exportRisksReportPdf } = await import('../services/pdfExport');
      const fileName = await exportRisksReportPdf(state);
      onNotify?.(`Đã xuất báo cáo rủi ro PDF: ${fileName}`);
    } catch {
      onNotify?.('Không thể xuất file PDF. Vui lòng thử lại.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!t.trim()) {
      setErr('Vui lòng nhập nội dung rủi ro hoặc phát sinh.');
      return;
    }
    if (!selectedPj) {
      setErr('Bạn không có quyền chỉnh sửa dự án nào.');
      return;
    }
    setErr(null);
    onAddRisk({
      pj: selectedPj,
      ty,
      t: t.trim(),
      lv,
      amt: Number(amt) || 0,
    });
    setT('');
    setAmt('');
  };

  return (
    <div className="min-w-0 w-full max-w-full space-y-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Rủi ro & phát sinh
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Theo dõi rủi ro thi công, biến động giá và khối lượng phát sinh ngoài hợp đồng
          </p>
        </div>
        <button
          type="button"
          disabled={exportingPdf}
          onClick={handleExportRisksPdf}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <FileDown className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
          {exportingPdf ? 'Đang xuất PDF...' : 'Xuất PDF báo cáo rủi ro'}
        </button>
      </div>

      <div className="space-y-3 md:hidden">
        {visibleRisks.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#18222b]">
            Chưa có rủi ro hoặc phát sinh.
          </div>
        ) : (
          visibleRisks.map((r) => (
            <div
              key={`${r.id}-mobile`}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                    {r.pj}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">· {r.ty}</span>
                  {r.amt > 0 && (
                    <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                      · {r.amt} tỷ
                    </span>
                  )}
                </div>
                <span
                  className={`shrink-0 text-xs font-semibold ${
                    r.lv === 'Cao'
                      ? 'text-red-600 dark:text-red-400'
                      : r.lv === 'Trung bình'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  Mức: {r.lv}
                </span>
              </div>

              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {r.t}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  Phụ trách: <strong className="text-slate-700 dark:text-slate-200">{r.ow}</strong>
                </span>
                {r.st === 'Đã xử lý' ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Đã xử lý
                  </span>
                ) : canResolve && canEditProject(user, r.pj) ? (
                  <button
                    type="button"
                    onClick={() => onResolveRisk(r.id)}
                    className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                  >
                    Đánh dấu đã xử lý
                  </button>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">{r.st}</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
        <table className="w-full min-w-[650px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th className="px-4 py-3 font-medium">Dự án</th>
              <th className="px-4 py-3 font-medium">Loại</th>
              <th className="px-4 py-3 font-medium">Nội dung</th>
              <th className="px-4 py-3 font-medium">Mức</th>
              <th className="px-4 py-3 font-medium">Giá trị</th>
              <th className="px-4 py-3 font-medium">Phụ trách</th>
              <th className="px-4 py-3 font-medium">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleRisks.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-sm text-slate-500">
                  Chưa có rủi ro hoặc phát sinh.
                </td>
              </tr>
            ) : (
              visibleRisks.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {r.pj}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{r.ty}</td>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {r.t}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-semibold ${
                        r.lv === 'Cao'
                          ? 'text-red-600 dark:text-red-400'
                          : r.lv === 'Trung bình'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {r.lv}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {r.amt ? `${r.amt} tỷ` : '–'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{r.ow}</td>
                  <td className="px-4 py-3">
                    {r.st === 'Đã xử lý' ? (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        Đã xử lý
                      </span>
                    ) : canResolve && canEditProject(user, r.pj) ? (
                      <button
                        type="button"
                        onClick={() => onResolveRisk(r.id)}
                        className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Đánh dấu đã xử lý
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500 dark:text-slate-400">{r.st}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editableProjects.length > 0 && (
        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Dự án rủi ro"
              value={selectedPj}
              onChange={(e) => setPj(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              {editableProjects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code}
                </option>
              ))}
            </select>
            <select
              aria-label="Loại"
              value={ty}
              onChange={(e) => setTy(e.target.value as RiskItem['ty'])}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              <option value="Rủi ro">Rủi ro</option>
              <option value="Phát sinh">Phát sinh</option>
            </select>
            <input
              type="text"
              placeholder="Nội dung rủi ro / phát sinh *"
              aria-label="Nội dung rủi ro"
              value={t}
              onChange={(e) => setT(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:min-w-[200px] sm:flex-1 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <select
              aria-label="Mức độ"
              value={lv}
              onChange={(e) => setLv(e.target.value as RiskItem['lv'])}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              <option value="Cao">Cao</option>
              <option value="Trung bình">Trung bình</option>
              <option value="Thấp">Thấp</option>
            </select>
            <input
              type="number"
              min={0}
              step="0.1"
              placeholder="Giá trị (tỷ)"
              aria-label="Giá trị tỷ đồng"
              value={amt}
              onChange={(e) => setAmt(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 sm:w-28 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <button
              type="submit"
              className="min-h-[40px] w-full rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] sm:w-auto dark:bg-[#3fb6a8] dark:text-slate-950"
            >
              Thêm
            </button>
          </div>
          {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
        </form>
      )}
    </div>
  );
};
