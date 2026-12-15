import React, { useState } from 'react';
import { Download, Paperclip, Send, Trash2 } from 'lucide-react';
import {
  FormAttachment,
  FormItem,
  PL02_CAT,
  PL02_GROUPS,
  PMSState,
  ROLES,
  RoleCode,
  formatViDate,
} from '../core/pmsData';
import {
  canEditProject,
  formatAttachmentSize,
  getCurrentUser,
  getFormChain,
  getFormStatusLabel,
  getFormStepCount,
  getVisibleProjects,
  isFormMyTurn,
  isFormWaiting,
} from '../core/pmsEngine';
import {
  downloadFormAttachment,
  readFormAttachmentFiles,
} from '../services/fileAttachments';

interface FormsViewProps {
  state: PMSState;
  onCreateForm: (input: {
    bm: string;
    pj: string;
    title: string;
    loc: string;
    res: string;
    amt: number;
    std: string;
    note?: string;
    attachments?: FormAttachment[];
    submitImmediately?: boolean;
  }) => void;
  onFormAction: (formId: string, action: 'ok' | 'back' | 'no' | 're', note?: string) => void;
  onAttachFormFiles: (formId: string, attachments: FormAttachment[]) => void;
  onRemoveFormAttachment: (formId: string, attachmentId: string) => void;
  onPrintForm: (form: FormItem) => void;
  onNotify?: (msg: string) => void;
}

const ACTION_NOTE_LABELS: Record<'ok' | 'back' | 'no' | 're', string> = {
  ok: 'Duyệt / Gửi',
  back: 'Yêu cầu bổ sung',
  no: 'Từ chối',
  re: 'Lập lại',
};

export const FormsView: React.FC<FormsViewProps> = ({
  state,
  onCreateForm,
  onFormAction,
  onAttachFormFiles,
  onRemoveFormAttachment,
  onPrintForm,
  onNotify,
}) => {
  const user = getCurrentUser(state);
  const visibleProjects = getVisibleProjects(state);
  const editableProjects = visibleProjects.filter((p) => canEditProject(user, p.code));
  const isEngineer = user.role === 'E';

  const [filterProj, setFilterProj] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [bm, setBm] = useState('3.2');
  const [pj, setPj] = useState(editableProjects[0]?.code || visibleProjects[0]?.code || 'DA001');
  const selectedPj = editableProjects.some((p) => p.code === pj)
    ? pj
    : editableProjects[0]?.code || '';
  const [loc, setLoc] = useState('');
  const [title, setTitle] = useState('');
  const [res, setRes] = useState('');
  const [amt, setAmt] = useState('0');
  const [std, setStd] = useState('');
  const [note, setNote] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<FormAttachment[]>([]);
  const [readingFiles, setReadingFiles] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({});
  const [noteErrors, setNoteErrors] = useState<Record<string, string>>({});

  const filteredForms = state.forms.filter((f) => {
    const canSee = visibleProjects.some((p) => p.code === f.pj);
    if (!canSee) return false;
    if (filterProj && f.pj !== filterProj) return false;
    if (filterStatus === 'mine') return isFormMyTurn(state, f);
    if (filterStatus === 'run') return isFormWaiting(f) || f.st === 0;
    if (filterStatus === 'ok') return f.st > getFormStepCount(f);
    if (filterStatus === 'no') return f.st < 0;
    return true;
  });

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
        setFormError(quotaError);
      } else if (rejectedNames.length > 0) {
        setFormError(
          `Tệp vượt giới hạn 10 MB không được đính kèm: ${rejectedNames.join(', ')}`
        );
      } else {
        setFormError(null);
      }
    } finally {
      setReadingFiles(false);
    }
  };

  const handleRowFilesSelected = async (
    form: FormItem,
    files: FileList | null
  ) => {
    if (!files || files.length === 0) return;
    const { attachments, rejectedNames, quotaError } = await readFormAttachmentFiles({
      files,
      actor: user,
      stepIndex: form.st,
    });
    if (attachments.length > 0) {
      onAttachFormFiles(form.id, attachments);
    }
    if (quotaError) {
      onNotify?.(quotaError);
    } else if (rejectedNames.length > 0) {
      onNotify?.(
        `Tệp vượt giới hạn 10 MB không được đính kèm: ${rejectedNames.join(', ')}`
      );
    }
  };

  const submitCreate = (submitImmediately: boolean) => {
    if (!title.trim()) {
      setFormError('Vui lòng nhập nội dung, công việc nghiệm thu.');
      return;
    }
    if (!selectedPj) {
      setFormError('Bạn chưa có quyền chỉnh sửa dự án nào.');
      return;
    }
    setFormError(null);
    onCreateForm({
      bm,
      pj: selectedPj,
      title: title.trim(),
      loc: loc.trim(),
      res,
      amt: Number(amt) || 0,
      std: std.trim(),
      note: note.trim(),
      attachments: draftAttachments,
      submitImmediately,
    });
    setTitle('');
    setLoc('');
    setAmt('0');
    setStd('');
    setNote('');
    setDraftAttachments([]);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    submitCreate(false);
  };

  const handleActionNoteChange = (formId: string, value: string) => {
    setActionNotes((prev) => ({ ...prev, [formId]: value }));
    if (value.trim() && noteErrors[formId]) {
      setNoteErrors((prev) => {
        const next = { ...prev };
        delete next[formId];
        return next;
      });
    }
  };

  const submitFormDecision = (formId: string, action: 'ok' | 'back' | 'no' | 're') => {
    const rawNote = (actionNotes[formId] || '').trim();
    if ((action === 'back' || action === 'no') && !rawNote) {
      setNoteErrors((prev) => ({
        ...prev,
        [formId]: 'Vui lòng nhập nội dung / lý do khi yêu cầu bổ sung hoặc từ chối.',
      }));
      return;
    }
    setNoteErrors((prev) => {
      if (!prev[formId]) return prev;
      const next = { ...prev };
      delete next[formId];
      return next;
    });
    onFormAction(formId, action, rawNote);
    setActionNotes((prev) => {
      if (!(formId in prev)) return prev;
      const next = { ...prev };
      delete next[formId];
      return next;
    });
  };

  const renderFormNotesBlock = (f: FormItem) => {
    const entries = f.approvalNotes || [];
    const latestNote = f.note?.trim();
    if (!latestNote && entries.length === 0) return null;

    const latestBoxClass =
      f.st < 0
        ? 'border-red-200 bg-red-50/80 text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200'
        : f.st === 0 && entries.some((x) => x.action === 'back')
        ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200'
        : 'border-slate-200 bg-slate-50/80 text-slate-700 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300';

    return (
      <div className="space-y-1.5">
        {latestNote && (
          <div className={`rounded-lg border px-2.5 py-1.5 text-xs ${latestBoxClass}`}>
            <span className="font-semibold">
              {f.st < 0
                ? 'Lý do từ chối: '
                : f.st === 0 && entries.some((x) => x.action === 'back')
                ? 'Yêu cầu bổ sung: '
                : 'Ghi chú mới nhất: '}
            </span>
            <span className="break-words">{latestNote}</span>
          </div>
        )}
        {entries.length > 0 && (
          <div className="space-y-1 rounded-lg border border-slate-200/80 bg-slate-50/50 px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-[#10171d]/60">
            <div className="font-semibold text-slate-600 dark:text-slate-300">
              Ghi chú các cấp ({entries.length}):
            </div>
            {entries.map((entry, idx) => (
              <div
                key={`${f.id}-note-${idx}`}
                className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-slate-600 dark:text-slate-300"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {ROLES[entry.roleCode]} ({entry.by})
                </span>
                <span
                  className={`font-medium ${
                    entry.action === 'no'
                      ? 'text-red-600 dark:text-red-400'
                      : entry.action === 'back'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-[#0b6b63] dark:text-[#3fb6a8]'
                  }`}
                >
                  [{ACTION_NOTE_LABELS[entry.action]}]
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {formatViDate(entry.d)}:
                </span>
                <span className="break-words">{entry.note}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
          Hồ sơ nghiệm thu & phê duyệt
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Chuỗi phê duyệt đa cấp theo từng biểu mẫu PL02 và xuất biên bản nghiệm thu chuẩn
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#18222b]">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Lập hồ sơ mới
          </h2>
          {isEngineer && editableProjects.length > 0 ? (
            <form onSubmit={handleCreate} className="space-y-3">
              <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Biểu mẫu (PL02)</span>
                <select
                  value={bm}
                  onChange={(e) => setBm(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                >
                  {PL02_GROUPS.map((gName, gIdx) =>
                    gName ? (
                      <optgroup key={gName} label={`${gIdx}. ${gName}`}>
                        {Object.keys(PL02_CAT)
                          .filter((k) => PL02_CAT[k].g === gIdx)
                          .map((k) => (
                            <option key={k} value={k}>
                              {k} – {PL02_CAT[k].n}
                            </option>
                          ))}
                      </optgroup>
                    ) : null
                  )}
                </select>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Dự án</span>
                  <select
                    aria-label="Dự án lập hồ sơ"
                    value={selectedPj}
                    onChange={(e) => setPj(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                  >
                    {editableProjects.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} – {p.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Vị trí / hạng mục</span>
                  <input
                    type="text"
                    value={loc}
                    onChange={(e) => setLoc(e.target.value)}
                    placeholder="Ví dụ: Tầng 9, trục A–F"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Nội dung, công việc nghiệm thu *</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Nhập nội dung nghiệm thu..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Kết quả</span>
                  <select
                    value={res}
                    onChange={(e) => setRes(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                  >
                    <option value="">–</option>
                    <option value="Đạt">Đạt</option>
                    <option value="Đạt có điều kiện">Đạt có điều kiện</option>
                    <option value="Không đạt">Không đạt</option>
                  </select>
                </label>

                <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Giá trị (tỷ, nếu có)</span>
                  <input
                    type="number"
                    step="0.1"
                    value={amt}
                    onChange={(e) => setAmt(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Tiêu chuẩn áp dụng</span>
                <input
                  type="text"
                  value={std}
                  onChange={(e) => setStd(e.target.value)}
                  placeholder="Theo Quyển tiêu chuẩn áp dụng (vd: TCVN 4453:1995)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Ghi chú trình duyệt / nội dung kèm theo (tùy chọn)</span>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi chú nội dung, lý do hoặc đề nghị gửi các cấp phê duyệt..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                />
              </label>

              <div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-[#10171d]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tài liệu đính kèm trình duyệt (tối đa 10 MB/tệp)
                  </span>
                  <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-[#0b6b63] transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-[#3fb6a8] dark:hover:bg-slate-800">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>{readingFiles ? 'Đang tải tệp...' : 'Thêm tệp đính kèm'}</span>
                    <input
                      type="file"
                      multiple
                      aria-label="Chọn tệp đính kèm khi lập hồ sơ"
                      className="sr-only"
                      onChange={(e) => {
                        handleDraftFilesSelected(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {draftAttachments.length > 0 && (
                  <ul className="space-y-1.5">
                    {draftAttachments.map((att) => (
                      <li
                        key={att.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#18222b]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                            {att.fileName}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {formatAttachmentSize(att.sizeBytes)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftAttachments((prev) =>
                              prev.filter((x) => x.id !== att.id)
                            )
                          }
                          aria-label={`Xóa tệp ${att.fileName}`}
                          className="flex min-h-[28px] min-w-[28px] items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {formError && <p className="text-xs font-medium text-red-600">{formError}</p>}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Lưu nháp
                </button>
                <button
                  type="button"
                  onClick={() => submitCreate(true)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                >
                  <Send className="h-3.5 w-3.5" />
                  Lưu & gửi duyệt
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {isEngineer
                ? 'Tài khoản của bạn hiện chỉ có quyền Xem, chưa được cấp quyền Chỉnh sửa để lập hồ sơ mới.'
                : 'Chỉ Kỹ sư hiện trường có quyền chỉnh sửa dự án mới lập được hồ sơ.'}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#18222b]">
          <h2 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Quy trình theo từng biểu mẫu
          </h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Mỗi biểu mẫu có chuỗi duyệt riêng theo vai trò: xanh đã qua, vàng đang chờ xử lý.
            Ví dụ phiếu yêu cầu nghiệm thu: Giám sát. Biên bản nghiệm thu: Giám sát → GĐ dự án.
            Hoàn thành hạng mục, thay đổi thiết kế: thêm GĐ đầu tư. Đề nghị thanh toán: Giám sát → GĐ dự án → Kế toán → GĐ đầu tư.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Lọc theo dự án"
          value={filterProj}
          onChange={(e) => setFilterProj(e.target.value)}
          className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
        >
          <option value="">Tất cả dự án</option>
          {visibleProjects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.code}
            </option>
          ))}
        </select>

        <select
          aria-label="Lọc theo trạng thái"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
        >
          <option value="">Mọi trạng thái</option>
          <option value="mine">Chờ tôi xử lý</option>
          <option value="run">Đang xử lý</option>
          <option value="ok">Đã duyệt</option>
          <option value="no">Bị từ chối</option>
        </select>

        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
          {filteredForms.length} hồ sơ
        </span>
      </div>

      <div className="space-y-3 md:hidden">
        {filteredForms.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#18222b]">
            Không có hồ sơ phù hợp.
          </div>
        ) : (
          filteredForms.map((f) => {
            const chain = getFormChain(f);
            const n = getFormStepCount(f);
            const myTurn = isFormMyTurn(state, f);
            return (
              <div
                key={`${f.id}-mobile`}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {f.id}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        v{f.v}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {f.bm} · {PL02_CAT[f.bm]?.n}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div
                      className={`text-xs font-semibold ${
                        f.st > n
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : f.st < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {getFormStatusLabel(f)}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {formatViDate(f.d)}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {f.title}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {[
                      f.loc,
                      f.res,
                      f.amt ? `${f.amt} tỷ` : '',
                      f.std ? `TC: ${f.std}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || '–'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  <span
                    className={`rounded px-1.5 py-0.5 font-medium ${
                      f.st > 0
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : f.st === 0
                        ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                    }`}
                  >
                    Lập
                  </span>
                  {chain.split('').map((ch, idx) => (
                    <React.Fragment key={`${f.id}-m-st-${idx}`}>
                      <span className="text-slate-400">→</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-medium ${
                          f.st > idx + 1
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : f.st === idx + 1
                            ? 'bg-amber-50 font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {ROLES[ch as RoleCode]}
                      </span>
                    </React.Fragment>
                  ))}
                </div>

                {f.attachments && f.attachments.length > 0 && (
                  <div className="space-y-1">
                    {f.attachments.map((att) => {
                      const canRemove =
                        myTurn &&
                        att.stepIndex === f.st &&
                        att.uploadedBy === user.name;
                      return (
                        <div
                          key={`${att.id}-m`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#10171d]"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-1.5">
                            <Paperclip className="h-3 w-3 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
                            <button
                              type="button"
                              onClick={async () => {
                                if (!(await downloadFormAttachment(att))) {
                                  onNotify?.(
                                    'Không thể tải tệp (thiếu dữ liệu gốc hoặc chưa có bản đệm ngoại tuyến).'
                                  );
                                }
                              }}
                              aria-label={`Tải xuống ${att.fileName}`}
                              className="inline-flex min-w-0 items-center gap-1 font-medium text-[#0b6b63] hover:underline dark:text-[#3fb6a8]"
                            >
                              <span className="truncate">{att.fileName}</span>
                              <Download className="h-3 w-3 shrink-0" />
                            </button>
                            <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {formatAttachmentSize(att.sizeBytes)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              {ROLES[att.roleCode]}: {att.uploadedBy}
                            </span>
                            {canRemove && (
                              <button
                                type="button"
                                onClick={() => onRemoveFormAttachment(f.id, att.id)}
                                aria-label={`Xóa tệp ${att.fileName} khỏi ${f.id}`}
                                className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {renderFormNotesBlock(f)}

                {f.log.length > 0 && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {f.log.join(' → ')}
                  </div>
                )}

                {f.st > n ? (
                  <button
                    type="button"
                    onClick={() => onPrintForm(f)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    In biên bản
                  </button>
                ) : myTurn ? (
                  <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <textarea
                      rows={2}
                      value={actionNotes[f.id] || ''}
                      onChange={(e) => handleActionNoteChange(f.id, e.target.value)}
                      aria-label={`Ghi chú xử lý hồ sơ ${f.id}`}
                      placeholder="Ghi chú nội dung phê duyệt, yêu cầu bổ sung hoặc lý do từ chối..."
                      className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:border-[#0b6b63] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                    />
                    {noteErrors[f.id] && (
                      <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                        {noteErrors[f.id]}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800">
                        <Paperclip className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                        <span>Đính kèm tệp</span>
                        <input
                          type="file"
                          multiple
                          aria-label={`Đính kèm tệp cho hồ sơ ${f.id}`}
                          className="sr-only"
                          onChange={(e) => {
                            handleRowFilesSelected(f, e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => submitFormDecision(f.id, 'ok')}
                        className="min-h-[38px] whitespace-nowrap rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                      >
                        {f.st === 0 ? 'Gửi duyệt' : f.st === n ? 'Phê duyệt' : 'Xác nhận'}
                      </button>
                      {f.st > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => submitFormDecision(f.id, 'back')}
                            className="min-h-[38px] whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Bổ sung
                          </button>
                          <button
                            type="button"
                            onClick={() => submitFormDecision(f.id, 'no')}
                            className="min-h-[38px] whitespace-nowrap rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                          >
                            Từ chối
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : f.st < 0 && isEngineer && canEditProject(user, f.pj) ? (
                  <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <input
                      type="text"
                      value={actionNotes[f.id] || ''}
                      onChange={(e) => handleActionNoteChange(f.id, e.target.value)}
                      aria-label={`Ghi chú lập lại hồ sơ ${f.id}`}
                      placeholder="Ghi chú khắc phục khi lập lại (tùy chọn)..."
                      className="min-h-[38px] w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-900 focus:border-[#0b6b63] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => submitFormDecision(f.id, 're')}
                      className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Lập lại
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
        <table className="w-full min-w-[700px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th className="px-4 py-3 font-medium">Mã hồ sơ</th>
              <th className="px-4 py-3 font-medium">Nội dung & quy trình</th>
              <th className="px-4 py-3 font-medium">Trạng thái</th>
              <th className="px-4 py-3 font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredForms.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">
                  Không có hồ sơ phù hợp.
                </td>
              </tr>
            ) : (
              filteredForms.map((f) => {
                const chain = getFormChain(f);
                const n = getFormStepCount(f);
                const myTurn = isFormMyTurn(state, f);
                return (
                  <tr key={f.id}>
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {f.id}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          v{f.v}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {f.bm} · {PL02_CAT[f.bm]?.n}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {f.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {[
                          f.loc,
                          f.res,
                          f.amt ? `${f.amt} tỷ` : '',
                          f.std ? `TC: ${f.std}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || '–'}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]">
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            f.st > 0
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : f.st === 0
                              ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                          }`}
                        >
                          Lập
                        </span>
                        {chain.split('').map((ch, idx) => (
                          <React.Fragment key={`${f.id}-st-${idx}`}>
                            <span className="text-slate-400">→</span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-medium ${
                                f.st > idx + 1
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : f.st === idx + 1
                                  ? 'bg-amber-50 font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {ROLES[ch as RoleCode]}
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                      {f.attachments && f.attachments.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {f.attachments.map((att) => {
                            const canRemove =
                              myTurn &&
                              att.stepIndex === f.st &&
                              att.uploadedBy === user.name;
                            return (
                              <div
                                key={att.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-[#10171d]"
                              >
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <Paperclip className="h-3 w-3 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!(await downloadFormAttachment(att))) {
                                        onNotify?.(
                                          'Không thể tải tệp (thiếu dữ liệu gốc hoặc chưa có bản đệm ngoại tuyến).'
                                        );
                                      }
                                    }}
                                    aria-label={`Tải xuống ${att.fileName}`}
                                    className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-[#0b6b63] hover:underline dark:text-[#3fb6a8]"
                                  >
                                    <span className="truncate">{att.fileName}</span>
                                    <Download className="h-3 w-3 shrink-0" />
                                  </button>
                                  <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {formatAttachmentSize(att.sizeBytes)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>
                                    {ROLES[att.roleCode]}: {att.uploadedBy}
                                  </span>
                                  {canRemove && (
                                    <button
                                      type="button"
                                      onClick={() => onRemoveFormAttachment(f.id, att.id)}
                                      aria-label={`Xóa tệp ${att.fileName} khỏi ${f.id}`}
                                      className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {(f.note || (f.approvalNotes && f.approvalNotes.length > 0)) && (
                        <div className="mt-2">{renderFormNotesBlock(f)}</div>
                      )}
                      {f.log.length > 0 && (
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {f.log.join(' → ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div
                        className={`text-xs font-semibold ${
                          f.st > n
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : f.st < 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {getFormStatusLabel(f)}
                      </div>
                      <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {formatViDate(f.d)}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {f.st > n ? (
                        <button
                          type="button"
                          onClick={() => onPrintForm(f)}
                          className="min-h-[38px] whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          In biên bản
                        </button>
                      ) : myTurn ? (
                        <div className="min-w-[240px] space-y-2">
                          <textarea
                            rows={2}
                            value={actionNotes[f.id] || ''}
                            onChange={(e) => handleActionNoteChange(f.id, e.target.value)}
                            aria-label={`Ghi chú xử lý hồ sơ ${f.id}`}
                            placeholder="Ghi chú nội dung phê duyệt, bổ sung hoặc lý do từ chối..."
                            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0b6b63] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                          />
                          {noteErrors[f.id] && (
                            <p role="alert" className="text-[11px] font-medium text-red-600 dark:text-red-400">
                              {noteErrors[f.id]}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800">
                              <Paperclip className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                              <span>Đính kèm tệp</span>
                              <input
                                type="file"
                                multiple
                                aria-label={`Đính kèm tệp cho hồ sơ ${f.id}`}
                                className="sr-only"
                                onChange={(e) => {
                                  handleRowFilesSelected(f, e.target.files);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => submitFormDecision(f.id, 'ok')}
                              className="min-h-[36px] whitespace-nowrap rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                            >
                              {f.st === 0 ? 'Gửi duyệt' : f.st === n ? 'Phê duyệt' : 'Xác nhận'}
                            </button>
                            {f.st > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => submitFormDecision(f.id, 'back')}
                                  className="min-h-[36px] whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  Bổ sung
                                </button>
                                <button
                                  type="button"
                                  onClick={() => submitFormDecision(f.id, 'no')}
                                  className="min-h-[36px] whitespace-nowrap rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                                >
                                  Từ chối
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ) : f.st < 0 && isEngineer && canEditProject(user, f.pj) ? (
                        <div className="min-w-[200px] space-y-1.5">
                          <input
                            type="text"
                            value={actionNotes[f.id] || ''}
                            onChange={(e) => handleActionNoteChange(f.id, e.target.value)}
                            aria-label={`Ghi chú lập lại hồ sơ ${f.id}`}
                            placeholder="Ghi chú khắc phục (tùy chọn)..."
                            className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs text-slate-900 focus:border-[#0b6b63] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => submitFormDecision(f.id, 're')}
                            className="min-h-[36px] whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Lập lại
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">–</span>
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
