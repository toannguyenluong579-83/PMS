import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarSync,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppUser,
  DAY_MS,
  Project,
  ProjectTask,
  ROLES,
  buildDefaultTasksFromStart,
  clamp,
} from '../core/pmsData';
import {
  CreateProjectInput,
  getCurrentDateIso,
  suggestNextProjectCode,
} from '../core/pmsEngine';
import {
  exportProjectScheduleToExcel,
  readProjectScheduleFromExcelFile,
} from '../services/excelSchedule';

interface CreateProjectModalProps {
  open: boolean;
  projects: Project[];
  users: AppUser[];
  onCreate: (input: CreateProjectInput) => { ok: true } | { ok: false; error: string };
  onClose: () => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  open,
  projects,
  users,
  onCreate,
  onClose,
}) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [investor, setInvestor] = useState('');
  const [start, setStart] = useState(() => getCurrentDateIso());
  const [tmdt, setTmdt] = useState('350');
  const [bud, setBud] = useState('250');
  const [assignedIds, setAssignedIds] = useState<number[]>([]);
  const [tasks, setTasks] = useState<ProjectTask[]>(() =>
    buildDefaultTasksFromStart(getCurrentDateIso())
  );
  const [datesManuallyEdited, setDatesManuallyEdited] = useState(false);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const todayIso = getCurrentDateIso();
      setCode(suggestNextProjectCode(projects));
      setName('');
      setInvestor('');
      setStart(todayIso);
      setTmdt('350');
      setBud('250');
      setAssignedIds([]);
      setTasks(buildDefaultTasksFromStart(todayIso));
      setDatesManuallyEdited(false);
      setScheduleNotice(null);
      setError(null);
    }
    wasOpenRef.current = open;
  }, [open, projects]);

  const weightedProgressPreview = useMemo(() => {
    let totalDays = 0;
    let earned = 0;
    for (const t of tasks) {
      const startMs = new Date(`${t.ps}T00:00:00Z`).getTime();
      const endMs = new Date(`${t.pe}T00:00:00Z`).getTime();
      const dur =
        !Number.isNaN(startMs) && !Number.isNaN(endMs)
          ? Math.max(1, (endMs - startMs) / DAY_MS)
          : 1;
      totalDays += dur;
      earned += (dur * clamp(Number(t.p) || 0, 0, 100)) / 100;
    }
    return totalDays > 0 ? Math.round((earned / totalDays) * 100) : 0;
  }, [tasks]);

  if (!open) return null;

  const assignableUsers = users.filter((u) => u.role !== 'I' && u.role !== 'K');

  const toggleUser = (userId: number) => {
    setAssignedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleStartDateChange = (nextStart: string) => {
    setStart(nextStart);
    if (!datesManuallyEdited && /^\d{4}-\d{2}-\d{2}$/.test(nextStart)) {
      const recomputed = buildDefaultTasksFromStart(nextStart);
      setTasks((prev) =>
        prev.map((t, idx) =>
          idx < recomputed.length
            ? { ...t, ps: recomputed[idx].ps, pe: recomputed[idx].pe }
            : t
        )
      );
    }
  };

  const handleResyncDatesFromStart = () => {
    const recomputed = buildDefaultTasksFromStart(start);
    setTasks((prev) =>
      prev.map((t, idx) =>
        idx < recomputed.length
          ? { ...t, ps: recomputed[idx].ps, pe: recomputed[idx].pe }
          : t
      )
    );
    setDatesManuallyEdited(false);
    setScheduleNotice('Đã tính lại ngày bắt đầu/kết thúc các giai đoạn theo ngày khởi công.');
  };

  const updateTaskRow = (idx: number, patch: Partial<ProjectTask>) => {
    if (patch.ps !== undefined || patch.pe !== undefined) {
      setDatesManuallyEdited(true);
    }
    setTasks((prev) =>
      prev.map((t, i) => {
        if (i !== idx) return t;
        const nextP =
          patch.p !== undefined
            ? clamp(Number.isFinite(Number(patch.p)) ? Math.round(Number(patch.p)) : 0, 0, 100)
            : t.p;
        const nextAe =
          patch.ae !== undefined
            ? patch.ae
            : patch.p !== undefined
            ? nextP === 100
              ? t.ae || getCurrentDateIso()
              : ''
            : t.ae;
        return {
          ...t,
          ...patch,
          p: nextP,
          ae: nextAe,
        };
      })
    );
  };

  const handleAddTaskRow = () => {
    const last = tasks[tasks.length - 1];
    const baseStart = last?.pe || start || getCurrentDateIso();
    const baseMs = new Date(`${baseStart}T00:00:00Z`).getTime();
    const nextEnd = !Number.isNaN(baseMs)
      ? new Date(baseMs + 30 * DAY_MS).toISOString().slice(0, 10)
      : baseStart;
    setTasks((prev) => [
      ...prev,
      {
        n: `Hạng mục bổ sung ${prev.length + 1}`,
        ps: baseStart,
        pe: nextEnd,
        p: 0,
        ae: '',
        detail: '',
      },
    ]);
    setDatesManuallyEdited(true);
  };

  const handleRemoveTaskRow = (idx: number) => {
    if (tasks.length <= 1) return;
    setTasks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleExportTemplateExcel = () => {
    const fileName = exportProjectScheduleToExcel({
      code: code.trim().toUpperCase() || 'DA-MOI',
      name: name.trim() || 'Dự án mới',
      tasks,
    });
    setScheduleNotice(`Đã xuất bảng tiến độ mẫu ra file ${fileName}.`);
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await readProjectScheduleFromExcelFile(file, tasks);
    if (!res.ok) {
      setError(res.error);
      setScheduleNotice(null);
      return;
    }
    setTasks(res.tasks);
    setDatesManuallyEdited(true);
    setError(null);
    setScheduleNotice(
      `Đã đọc ${res.summary.total} hạng mục từ "${file.name}" (sheet "${res.sheetName}").`
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onCreate({
      code,
      name,
      investor,
      start,
      tmdt: Number(tmdt),
      bud: Number(bud),
      assignedUserIds: assignedIds,
      tasks,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-slate-700 dark:bg-[#18222b]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e6f1ef] text-[#0b6b63] dark:bg-[#17302f] dark:text-[#3fb6a8]">
              <FolderPlus className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="create-project-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Tạo dự án đầu tư mới
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Thiết lập thông tin dự án, nhập tiến độ từng hạng mục hoặc nạp nhanh từ bảng Excel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại tạo dự án"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Mã dự án *
              </span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="VD: DA011"
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tên dự án *
              </span>
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Khu phức hợp Thương mại Sơn Trà"
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Chủ đầu tư
              </span>
              <input
                type="text"
                value={investor}
                onChange={(e) => setInvestor(e.target.value)}
                placeholder="VD: Sở Xây dựng Đà Nẵng"
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Ngày bắt đầu *
              </span>
              <input
                type="date"
                value={start}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2 sm:col-span-1 sm:grid-cols-1">
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tổng mức (tỷ) *
                </span>
                <input
                  type="number"
                  min={1}
                  step="0.1"
                  value={tmdt}
                  onChange={(e) => setTmdt(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Ngân sách xây dựng (tỷ VNĐ)
              </span>
              <input
                type="number"
                min={0}
                step="0.1"
                value={bud}
                onChange={(e) => setBud(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
              />
            </label>

            <div className="flex flex-col justify-end rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#10171d]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  Tiến độ khởi tạo danh mục hạng mục:
                </span>
                <span className="font-mono font-bold tabular-nums text-[#0b6b63] dark:text-[#3fb6a8]">
                  {weightedProgressPreview}% · {tasks.length} hạng mục
                </span>
              </div>
            </div>
          </div>

          {/* Phase progress & schedule editor */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-[#10171d]/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  Tiến độ & công việc chi tiết các hạng mục
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Điều chỉnh ngày bắt đầu/kết thúc, % hoàn thành, mô tả chi tiết hoặc nhập từ Excel
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResyncDatesFromStart}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <CalendarSync className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                  Đồng bộ ngày
                </button>
                <button
                  type="button"
                  onClick={handleExportTemplateExcel}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Xuất Excel mẫu
                </button>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  aria-label="Nhập bảng tiến độ từ file Excel khi tạo dự án"
                  onChange={handleImportExcel}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => excelInputRef.current?.click()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                  Nhập từ Excel
                </button>
                <button
                  type="button"
                  onClick={handleAddTaskRow}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0b6b63] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm hạng mục
                </button>
              </div>
            </div>

            {scheduleNotice && (
              <p className="text-xs font-medium text-[#0b6b63] dark:text-[#3fb6a8]">
                {scheduleNotice}
              </p>
            )}

            <div className="hidden md:grid md:grid-cols-[1.35fr_132px_132px_74px_1.5fr_34px] md:gap-2 md:px-2.5 md:text-[11px] md:font-medium md:text-slate-500 dark:md:text-slate-400">
              <div>Hạng mục</div>
              <div>Bắt đầu</div>
              <div>Kết thúc</div>
              <div>% xong</div>
              <div>Công việc chi tiết</div>
              <div />
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
              {tasks.map((task, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 md:grid-cols-[1.35fr_132px_132px_74px_1.5fr_34px] md:items-center dark:border-slate-700 dark:bg-[#18222b]"
                >
                  <div>
                    <span className="mb-1 block text-[10px] font-medium text-slate-500 md:hidden dark:text-slate-400">
                      Tên hạng mục #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={task.n}
                      aria-label={`Tên hạng mục ${idx + 1}`}
                      onChange={(e) => updateTaskRow(idx, { n: e.target.value })}
                      placeholder="Tên hạng mục"
                      className="min-h-[36px] w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 md:contents">
                    <div>
                      <span className="mb-1 block text-[10px] font-medium text-slate-500 md:hidden dark:text-slate-400">
                        Bắt đầu
                      </span>
                      <input
                        type="date"
                        value={task.ps}
                        aria-label={`Ngày bắt đầu ${task.n || idx + 1}`}
                        onChange={(e) => updateTaskRow(idx, { ps: e.target.value })}
                        className="min-h-[36px] w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <span className="mb-1 block text-[10px] font-medium text-slate-500 md:hidden dark:text-slate-400">
                        Kết thúc
                      </span>
                      <input
                        type="date"
                        value={task.pe}
                        aria-label={`Ngày kết thúc ${task.n || idx + 1}`}
                        onChange={(e) => updateTaskRow(idx, { pe: e.target.value })}
                        className="min-h-[36px] w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-[90px_1fr_34px] items-center gap-2 md:contents">
                    <div>
                      <span className="mb-1 block text-[10px] font-medium text-slate-500 md:hidden dark:text-slate-400">
                        % xong
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={task.p}
                        aria-label={`Phần trăm hoàn thành ${task.n || idx + 1}`}
                        onChange={(e) =>
                          updateTaskRow(idx, { p: Number(e.target.value) || 0 })
                        }
                        className="min-h-[36px] w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <span className="mb-1 block text-[10px] font-medium text-slate-500 md:hidden dark:text-slate-400">
                        Công việc chi tiết
                      </span>
                      <input
                        type="text"
                        value={task.detail || ''}
                        aria-label={`Công việc chi tiết ${task.n || idx + 1}`}
                        onChange={(e) => updateTaskRow(idx, { detail: e.target.value })}
                        placeholder="Công việc chi tiết trong hạng mục..."
                        className="min-h-[36px] w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={tasks.length <= 1}
                      onClick={() => handleRemoveTaskRow(idx)}
                      aria-label={`Xóa hạng mục ${task.n || idx + 1}`}
                      className="flex min-h-[36px] min-w-[34px] items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Phân công nhân sự tham gia ban đầu (tùy chọn)
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {assignedIds.length} đã chọn
              </span>
            </div>
            <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-2 dark:border-slate-700 dark:bg-[#10171d]">
              {assignableUsers.map((u) => {
                const checked = assignedIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className={`flex min-h-[36px] cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition ${
                      checked
                        ? 'border-[#0b6b63] bg-[#e6f1ef]/70 text-slate-900 dark:border-[#3fb6a8] dark:bg-[#17302f]/60 dark:text-slate-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleUser(u.id)}
                      className="h-4 w-4 rounded accent-[#0b6b63]"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{u.name}</span>
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                      {ROLES[u.role]}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950 dark:hover:bg-[#35a195]"
            >
              <FolderPlus className="h-4 w-4" />
              Tạo dự án
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
