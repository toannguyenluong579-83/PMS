import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AppUser,
  DAY_MS,
  PL02_CAT,
  PL02_GROUPS,
  PMSState,
  ProjectTask,
  ROLES,
  RoleCode,
  addDays,
  clamp,
  daysSince,
  formatViDate,
} from '../core/pmsData';
import {
  SHORT_HEALTH_LABELS,
  calcProjectHealth,
  canDeleteProject,
  canEditProject,
  canEditProjectSchedule,
  canRole,
  getCurrentDateIso,
  getCurrentUser,
  getFormStatusLabel,
  getFormStepCount,
  getProjectPlannedEndDate,
  getTaskStatus,
  getVisibleProjects,
  isFormWaiting,
} from '../core/pmsEngine';
import {
  exportProjectScheduleToExcel,
  readProjectScheduleFromExcelFile,
} from '../services/excelSchedule';
import { ConfirmModal } from './ConfirmModal';

interface ProjectViewProps {
  state: PMSState;
  projectCode?: string;
  activeTab: 'td' | 'tc' | 'hs' | 'ns';
  onSelectProject: (code: string) => void;
  onSelectTab: (tab: 'td' | 'tc' | 'hs' | 'ns') => void;
  onUpdateTaskProgress: (projectCode: string, taskIdx: number, percent: number) => void;
  onUpdateTaskSchedule?: (
    projectCode: string,
    taskIdx: number,
    patch: Partial<Pick<ProjectTask, 'n' | 'ps' | 'pe' | 'p' | 'ae' | 'detail'>>
  ) => { ok: true } | { ok: false; error: string };
  onAddProjectTask?: (projectCode: string) => { ok: true } | { ok: false; error: string };
  onRemoveProjectTask?: (
    projectCode: string,
    taskIdx: number
  ) => { ok: true } | { ok: false; error: string };
  onReplaceProjectTasks?: (
    projectCode: string,
    tasks: ProjectTask[]
  ) => { ok: true } | { ok: false; error: string };
  onUpdateFinancial: (
    projectCode: string,
    field: 'tmdt' | 'bud' | 'hd' | 'nt' | 'tt' | 'fc',
    value: number
  ) => void;
  onOpenCreateProject?: () => void;
  onCreateUser?: (
    name: string,
    role: RoleCode,
    pj: string[],
    email: string
  ) => { ok: true } | { ok: false; error: string };
  onUpdateUserProjects?: (
    userId: number,
    pj: string[]
  ) => { ok: true } | { ok: false; error: string };
  onDeleteUser?: (userId: number) => { ok: true } | { ok: false; error: string };
  onDeleteProject?: (projectCode: string) => { ok: true } | { ok: false; error: string };
  onNotify?: (msg: string) => void;
}

interface ScheduleTaskRowProps {
  projectCode: string;
  idx: number;
  task: ProjectTask;
  canEdit: boolean;
  canRemove: boolean;
  onUpdateProgress: (projectCode: string, taskIdx: number, percent: number) => void;
  onUpdateSchedule?: (
    projectCode: string,
    taskIdx: number,
    patch: Partial<Pick<ProjectTask, 'n' | 'ps' | 'pe' | 'p' | 'ae' | 'detail'>>
  ) => { ok: true } | { ok: false; error: string };
  onRemoveTask?: (
    projectCode: string,
    taskIdx: number
  ) => { ok: true } | { ok: false; error: string };
  onError: (msg: string | null) => void;
}

const ScheduleTaskRow: React.FC<ScheduleTaskRowProps> = ({
  projectCode,
  idx,
  task,
  canEdit,
  canRemove,
  onUpdateProgress,
  onUpdateSchedule,
  onRemoveTask,
  onError,
}) => {
  const [nameDraft, setNameDraft] = useState(task.n);
  const [detailDraft, setDetailDraft] = useState(task.detail || '');
  const [psDraft, setPsDraft] = useState(task.ps);
  const [peDraft, setPeDraft] = useState(task.pe);
  const [aeDraft, setAeDraft] = useState(task.ae);

  useEffect(() => {
    setNameDraft(task.n);
    setDetailDraft(task.detail || '');
    setPsDraft(task.ps);
    setPeDraft(task.pe);
    setAeDraft(task.ae);
  }, [task.n, task.detail, task.ps, task.pe, task.ae]);

  const commitPatch = (
    patch: Partial<Pick<ProjectTask, 'n' | 'ps' | 'pe' | 'p' | 'ae' | 'detail'>>
  ) => {
    if (!onUpdateSchedule) return;
    const res = onUpdateSchedule(projectCode, idx, patch);
    if (!res.ok) {
      onError(res.error);
      return;
    }
    onError(null);
  };

  const statusText = getTaskStatus(task);

  return (
    <tr>
      <td className="px-3 py-2.5 align-top">
        {canEdit && onUpdateSchedule ? (
          <div className="space-y-1.5">
            <input
              type="text"
              value={nameDraft}
              aria-label={`Tên hạng mục ${task.n}`}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => {
                const trimmed = nameDraft.trim();
                if (!trimmed) {
                  setNameDraft(task.n);
                  return;
                }
                if (trimmed !== task.n) {
                  commitPatch({ n: trimmed });
                }
              }}
              className="min-h-[34px] w-full min-w-[160px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
            />
            <input
              type="text"
              value={detailDraft}
              aria-label={`Công việc chi tiết ${task.n}`}
              onChange={(e) => setDetailDraft(e.target.value)}
              onBlur={() => {
                const trimmed = detailDraft.trim();
                if (trimmed !== (task.detail || '')) {
                  commitPatch({ detail: trimmed });
                }
              }}
              placeholder="Thêm công việc chi tiết trong hạng mục..."
              className="min-h-[30px] w-full min-w-[160px] rounded-md border border-dashed border-slate-200 bg-slate-50/70 px-2.5 py-1 text-[11px] text-slate-700 focus:border-[#0b6b63] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#10171d]/70 dark:text-slate-300 dark:focus:bg-[#10171d]"
            />
          </div>
        ) : (
          <div>
            <div className="font-medium text-slate-900 dark:text-slate-100">{task.n}</div>
            {task.detail && (
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {task.detail}
              </div>
            )}
          </div>
        )}
      </td>

      <td className="px-3 py-2.5 align-top">
        {canEdit && onUpdateSchedule ? (
          <input
            type="date"
            value={psDraft}
            aria-label={`Ngày bắt đầu ${task.n}`}
            onChange={(e) => {
              const val = e.target.value;
              setPsDraft(val);
              if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                commitPatch({ ps: val, pe: peDraft });
              }
            }}
            className={`min-h-[34px] rounded-lg border px-2 py-1 font-mono text-xs tabular-nums focus:outline-none dark:bg-[#10171d] ${
              peDraft < psDraft
                ? 'border-red-500 bg-red-50 text-red-700 dark:border-red-500 dark:text-red-300'
                : 'border-slate-200 bg-white text-slate-700 focus:border-[#0b6b63] dark:border-slate-700 dark:text-slate-200 dark:focus:border-[#3fb6a8]'
            }`}
          />
        ) : (
          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
            {formatViDate(task.ps)}
          </span>
        )}
      </td>

      <td className="px-3 py-2.5 align-top">
        {canEdit && onUpdateSchedule ? (
          <input
            type="date"
            value={peDraft}
            aria-label={`Ngày kết thúc ${task.n}`}
            onChange={(e) => {
              const val = e.target.value;
              setPeDraft(val);
              if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                commitPatch({ ps: psDraft, pe: val });
              }
            }}
            className={`min-h-[34px] rounded-lg border px-2 py-1 font-mono text-xs tabular-nums focus:outline-none dark:bg-[#10171d] ${
              peDraft < psDraft
                ? 'border-red-500 bg-red-50 text-red-700 dark:border-red-500 dark:text-red-300'
                : 'border-slate-200 bg-white text-slate-700 focus:border-[#0b6b63] dark:border-slate-700 dark:text-slate-200 dark:focus:border-[#3fb6a8]'
            }`}
          />
        ) : (
          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
            {formatViDate(task.pe)}
          </span>
        )}
      </td>

      <td className="px-3 py-2.5 align-top">
        {canEdit && onUpdateSchedule && task.p === 100 ? (
          <input
            type="date"
            value={aeDraft}
            aria-label={`Hoàn thành thực tế ${task.n}`}
            onChange={(e) => {
              const val = e.target.value;
              setAeDraft(val);
              if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                commitPatch({ ae: val });
              }
            }}
            className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-700 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
          />
        ) : (
          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
            {task.ae ? formatViDate(task.ae) : '–'}
          </span>
        )}
      </td>

      <td className="px-3 py-2.5 align-top">
        <input
          type="number"
          min={0}
          max={100}
          value={task.p}
          disabled={!canEdit}
          aria-label={`Phần trăm hoàn thành ${task.n}`}
          onChange={(e) =>
            onUpdateProgress(projectCode, idx, clamp(Number(e.target.value) || 0, 0, 100))
          }
          className="min-h-[34px] w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-sm tabular-nums text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
        />
      </td>

      <td className="px-3 py-2.5 align-top">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-xs font-medium ${
              statusText === 'Quá hạn' || statusText === 'Xong chậm'
                ? 'text-red-600 dark:text-red-400'
                : statusText === 'Hoàn thành'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {statusText}
          </span>
          {canEdit && canRemove && onRemoveTask && (
            <button
              type="button"
              onClick={() => {
                const res = onRemoveTask(projectCode, idx);
                if (!res.ok) onError(res.error);
                else onError(null);
              }}
              aria-label={`Xóa hạng mục ${task.n}`}
              className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
};

const ScheduleTaskMobileCard: React.FC<ScheduleTaskRowProps> = ({
  projectCode,
  idx,
  task,
  canEdit,
  canRemove,
  onUpdateProgress,
  onUpdateSchedule,
  onRemoveTask,
  onError,
}) => {
  const [nameDraft, setNameDraft] = useState(task.n);
  const [detailDraft, setDetailDraft] = useState(task.detail || '');
  const [psDraft, setPsDraft] = useState(task.ps);
  const [peDraft, setPeDraft] = useState(task.pe);
  const [aeDraft, setAeDraft] = useState(task.ae);

  useEffect(() => {
    setNameDraft(task.n);
    setDetailDraft(task.detail || '');
    setPsDraft(task.ps);
    setPeDraft(task.pe);
    setAeDraft(task.ae);
  }, [task.n, task.detail, task.ps, task.pe, task.ae]);

  const commitPatch = (
    patch: Partial<Pick<ProjectTask, 'n' | 'ps' | 'pe' | 'p' | 'ae' | 'detail'>>
  ) => {
    if (!onUpdateSchedule) return;
    const res = onUpdateSchedule(projectCode, idx, patch);
    if (!res.ok) {
      onError(res.error);
      return;
    }
    onError(null);
  };

  const statusText = getTaskStatus(task);

  return (
    <div className="space-y-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          {canEdit && onUpdateSchedule ? (
            <>
              <input
                type="text"
                value={nameDraft}
                aria-label={`Tên hạng mục (di động) ${task.n}`}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = nameDraft.trim();
                  if (!trimmed) {
                    setNameDraft(task.n);
                    return;
                  }
                  if (trimmed !== task.n) commitPatch({ n: trimmed });
                }}
                className="min-h-[38px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
              />
              <input
                type="text"
                value={detailDraft}
                aria-label={`Công việc chi tiết (di động) ${task.n}`}
                onChange={(e) => setDetailDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = detailDraft.trim();
                  if (trimmed !== (task.detail || '')) commitPatch({ detail: trimmed });
                }}
                placeholder="Công việc chi tiết trong hạng mục..."
                className="min-h-[34px] w-full min-w-0 rounded-md border border-dashed border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs text-slate-700 focus:border-[#0b6b63] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#10171d]/70 dark:text-slate-300"
              />
            </>
          ) : (
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {task.n}
              </div>
              {task.detail && (
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {task.detail}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={`text-xs font-semibold ${
              statusText === 'Quá hạn' || statusText === 'Xong chậm'
                ? 'text-red-600 dark:text-red-400'
                : statusText === 'Hoàn thành'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {statusText}
          </span>
          {canEdit && canRemove && onRemoveTask && (
            <button
              type="button"
              onClick={() => {
                const res = onRemoveTask(projectCode, idx);
                if (!res.ok) onError(res.error);
                else onError(null);
              }}
              aria-label={`Xóa hạng mục ${task.n}`}
              className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="block space-y-1">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">Bắt đầu</span>
          {canEdit && onUpdateSchedule ? (
            <input
              type="date"
              value={psDraft}
              aria-label={`Ngày bắt đầu (di động) ${task.n}`}
              onChange={(e) => {
                const val = e.target.value;
                setPsDraft(val);
                if (/^\d{4}-\d{2}-\d{2}$/.test(val)) commitPatch({ ps: val, pe: peDraft });
              }}
              className={`min-h-[36px] w-full min-w-0 rounded-lg border px-2 py-1 font-mono text-xs tabular-nums dark:bg-[#10171d] ${
                peDraft < psDraft
                  ? 'border-red-500 bg-red-50 text-red-700 dark:text-red-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:text-slate-200'
              }`}
            />
          ) : (
            <div className="font-mono text-slate-700 dark:text-slate-300">
              {formatViDate(task.ps)}
            </div>
          )}
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">Kết thúc</span>
          {canEdit && onUpdateSchedule ? (
            <input
              type="date"
              value={peDraft}
              aria-label={`Ngày kết thúc (di động) ${task.n}`}
              onChange={(e) => {
                const val = e.target.value;
                setPeDraft(val);
                if (/^\d{4}-\d{2}-\d{2}$/.test(val)) commitPatch({ ps: psDraft, pe: val });
              }}
              className={`min-h-[36px] w-full min-w-0 rounded-lg border px-2 py-1 font-mono text-xs tabular-nums dark:bg-[#10171d] ${
                peDraft < psDraft
                  ? 'border-red-500 bg-red-50 text-red-700 dark:text-red-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:text-slate-200'
              }`}
            />
          ) : (
            <div className="font-mono text-slate-700 dark:text-slate-300">
              {formatViDate(task.pe)}
            </div>
          )}
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="block space-y-1">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            % hoàn thành
          </span>
          <input
            type="number"
            min={0}
            max={100}
            value={task.p}
            disabled={!canEdit}
            aria-label={`Phần trăm hoàn thành (di động) ${task.n}`}
            onChange={(e) =>
              onUpdateProgress(projectCode, idx, clamp(Number(e.target.value) || 0, 0, 100))
            }
            className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-sm tabular-nums text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
          />
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            Hoàn thành thực tế
          </span>
          {canEdit && onUpdateSchedule && task.p === 100 ? (
            <input
              type="date"
              value={aeDraft}
              aria-label={`Hoàn thành thực tế (di động) ${task.n}`}
              onChange={(e) => {
                const val = e.target.value;
                setAeDraft(val);
                if (/^\d{4}-\d{2}-\d{2}$/.test(val)) commitPatch({ ae: val });
              }}
              className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-700 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
            />
          ) : (
            <div className="flex min-h-[36px] items-center font-mono text-slate-600 dark:text-slate-300">
              {task.ae ? formatViDate(task.ae) : '–'}
            </div>
          )}
        </label>
      </div>
    </div>
  );
};

export const ProjectView: React.FC<ProjectViewProps> = ({
  state,
  projectCode,
  activeTab,
  onSelectProject,
  onSelectTab,
  onUpdateTaskProgress,
  onUpdateTaskSchedule,
  onAddProjectTask,
  onRemoveProjectTask,
  onReplaceProjectTasks,
  onUpdateFinancial,
  onOpenCreateProject,
  onCreateUser,
  onUpdateUserProjects,
  onDeleteUser,
  onDeleteProject,
  onNotify,
}) => {
  const [exportingPdf, setExportingPdf] = useState(false);
  const [selectedExistingUserId, setSelectedExistingUserId] = useState<string>('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<RoleCode>('E');
  const [staffError, setStaffError] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const [userToDelete, setUserToDelete] = useState<AppUser | null>(null);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const user = getCurrentUser(state);
  const isInvestorDirector = canRole(user, 'I');
  const visibleProjects = getVisibleProjects(state);

  useEffect(() => {
    setScheduleError(null);
    setScheduleNotice(null);
  }, [projectCode]);

  const handleExportAllProjectsPdf = async () => {
    setExportingPdf(true);
    try {
      const { exportProjectsReportPdf } = await import('../services/pdfExport');
      const fileName = await exportProjectsReportPdf(state);
      onNotify?.(`Đã xuất danh sách dự án PDF: ${fileName}`);
    } catch {
      onNotify?.('Không thể xuất file PDF. Vui lòng thử lại.');
    } finally {
      setExportingPdf(false);
    }
  };

  if (visibleProjects.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-300">
        Bạn chưa được phân công dự án nào.
      </div>
    );
  }

  const p = visibleProjects.find((x) => x.code === projectCode) || visibleProjects[0];
  const c = calcProjectHealth(p);
  const hasExplicitProjectEdit = Boolean(user.projectPermissions?.[p.code]?.edit);
  const hasProjectEditPerm = canEditProject(user, p.code);
  const hasProjectDeletePerm = canDeleteProject(user, p.code);
  const canEditSchedule = canEditProjectSchedule(user, p.code);
  const canEditFinance =
    hasProjectEditPerm && (canRole(user, 'D', 'I', 'K') || hasExplicitProjectEdit);

  // Dynamic Gantt timeline calculation spanning min start..max end (at least 12 months)
  let minTaskIso = p.start || '2026-01-01';
  let maxTaskIso = getProjectPlannedEndDate(p) || '2026-12-31';
  p.tasks.forEach((t) => {
    if (t.ps && t.ps < minTaskIso) minTaskIso = t.ps;
    if (t.pe && t.pe > maxTaskIso) maxTaskIso = t.pe;
    if (t.ae && t.ae > maxTaskIso) maxTaskIso = t.ae;
  });

  const startYear = Number(minTaskIso.slice(0, 4)) || 2026;
  const startMonth = Number(minTaskIso.slice(5, 7)) || 1;
  const endYear = Number(maxTaskIso.slice(0, 4)) || startYear;
  const endMonth = Number(maxTaskIso.slice(5, 7)) || 12;

  const rawMonthDiff = (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
  const monthCount = clamp(rawMonthDiff, 12, 24);
  const ganttTicks: string[] = [];
  for (let i = 0; i < monthCount; i++) {
    const d = new Date(Date.UTC(startYear, startMonth - 1 + i, 1));
    ganttTicks.push(`T${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(2)}`);
  }

  const y0 = Date.UTC(startYear, startMonth - 1, 1);
  const y1 = Date.UTC(startYear, startMonth - 1 + monthCount, 1);
  const totalSpanDays = Math.max(30, (y1 - y0) / DAY_MS);

  const pos = (isoStr: string) =>
    clamp(((new Date(`${isoStr}T00:00:00Z`).getTime() - y0) / DAY_MS / totalSpanDays) * 100, 0, 100);

  const todayIso = getCurrentDateIso();
  const todayTime = new Date(`${todayIso}T00:00:00Z`).getTime();
  const showTodayMarker = todayTime >= y0 && todayTime <= y1;
  const rangeLabel = `${minTaskIso.slice(5, 7)}/${minTaskIso.slice(0, 4)} – ${maxTaskIso.slice(
    5,
    7
  )}/${maxTaskIso.slice(0, 4)}`;

  const projectForms = state.forms.filter((f) => f.pj === p.code);
  const variationTotal = state.risks
    .filter((r) => r.pj === p.code && r.ty === 'Phát sinh')
    .reduce((acc, r) => acc + r.amt, 0);

  const handleExportExcel = () => {
    const fileName = exportProjectScheduleToExcel(p);
    setScheduleError(null);
    setScheduleNotice(`Đã xuất bảng tiến độ Excel: ${fileName}`);
    onNotify?.(`Đã xuất bảng tiến độ Excel: ${fileName}`);
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onReplaceProjectTasks) return;

    const parsed = await readProjectScheduleFromExcelFile(file, p.tasks);
    if (!parsed.ok) {
      setScheduleNotice(null);
      setScheduleError(parsed.error);
      return;
    }

    const applied = onReplaceProjectTasks(p.code, parsed.tasks);
    if (!applied.ok) {
      setScheduleNotice(null);
      setScheduleError(applied.error);
      return;
    }

    setScheduleError(null);
    const summaryText = `Đã cập nhật ${parsed.summary.total} hạng mục từ "${file.name}" (${parsed.summary.updated} cập nhật, ${parsed.summary.added} mới).`;
    setScheduleNotice(summaryText);
    onNotify?.(summaryText);
  };

  return (
    <div className="min-w-0 w-full max-w-full space-y-5 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 w-full flex-wrap items-center gap-3 sm:w-auto">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dự án
          </h1>
          <select
            aria-label="Chọn dự án"
            value={p.code}
            onChange={(e) => onSelectProject(e.target.value)}
            className="min-h-[42px] w-full max-w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 sm:w-auto sm:max-w-md dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
          >
            {visibleProjects.map((proj) => (
              <option key={proj.code} value={proj.code}>
                {proj.code} – {proj.name}
              </option>
            ))}
          </select>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
              c.st === 'R'
                ? 'text-red-600 dark:text-red-400'
                : c.st === 'Y'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {c.st === 'R' ? (
              <AlertCircle className="h-4 w-4" />
            ) : c.st === 'Y' ? (
              <AlertTriangle className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Tình trạng: {SHORT_HEALTH_LABELS[c.st]}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-[#10171d]"
            role="tablist"
            aria-label="Thông tin chi tiết dự án"
          >
            {[
              { id: 'td' as const, label: 'Tiến độ' },
              { id: 'tc' as const, label: 'Tài chính' },
              { id: 'hs' as const, label: 'Hồ sơ nghiệm thu' },
              { id: 'ns' as const, label: 'Nhân sự' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`min-h-[38px] whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#18222b] dark:text-[#3fb6a8]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {isInvestorDirector && onOpenCreateProject && (
            <button
              type="button"
              onClick={onOpenCreateProject}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950 dark:hover:bg-[#35a195]"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Tạo dự án mới
            </button>
          )}
          {hasProjectDeletePerm && onDeleteProject && (
            <button
              type="button"
              onClick={() => setConfirmDeleteProject(true)}
              aria-label={`Xóa dự án ${p.code}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 dark:border-red-900/60 dark:bg-[#18222b] dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa dự án
            </button>
          )}
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportAllProjectsPdf}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileDown className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
            {exportingPdf ? 'Đang xuất...' : 'Xuất PDF danh sách dự án'}
          </button>
        </div>
      </div>

      {(!isInvestorDirector || !hasProjectEditPerm) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-300">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            {!hasProjectEditPerm
              ? `Bạn chỉ có quyền Xem (không có quyền Chỉnh sửa) đối với dự án ${p.code}.`
              : 'Chỉ Giám đốc đầu tư mới có quyền tạo dự án mới và thêm/xóa nhân sự tham gia dự án.'}
          </span>
        </div>
      )}

      {activeTab === 'td' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {c.act.toFixed(0)}%
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Thực tế (kế hoạch {c.plan.toFixed(0)}%)
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatViDate(getProjectPlannedEndDate(p))}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Hạn bàn giao</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {c.late.length}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Hạng mục chậm</div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Biểu đồ tiến độ Gantt ({rangeLabel})
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Thanh trên: kế hoạch · Thanh dưới: thực tế (đỏ = chậm) · Vạch đỏ: hôm nay
                <span className="ml-1 sm:hidden">· Vuốt ngang để xem toàn bộ tiến độ</span>
              </span>
            </div>

            <div className="min-w-[680px]">
              <div className="grid grid-cols-[175px_1fr] items-center border-b border-slate-200 pb-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <div>Hạng mục</div>
                <div
                  className="grid"
                  style={{ gridTemplateColumns: `repeat(${ganttTicks.length}, minmax(0, 1fr))` }}
                >
                  {ganttTicks.map((tick, idx) => (
                    <div key={idx} className="truncate font-mono text-[10px]">
                      {tick}
                    </div>
                  ))}
                </div>
              </div>

              {p.tasks.map((t, idx) => {
                const durDays = Math.max(
                  1,
                  (new Date(t.pe).getTime() - new Date(t.ps).getTime()) / DAY_MS
                );
                const estEnd = addDays(t.ps, (durDays * t.p) / 100);
                const isLate =
                  (t.ae && t.ae > t.pe) || (t.p < 100 && daysSince(t.pe) > 0);
                const actualEnd = t.ae || (t.p < 100 ? todayIso : estEnd);
                const colPct = (100 / ganttTicks.length).toFixed(4);

                return (
                  <div
                    key={`${idx}-${t.n}`}
                    className="grid grid-cols-[175px_1fr] items-center border-b border-slate-100 py-2 dark:border-slate-800"
                  >
                    <div className="pr-2">
                      <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100" title={t.n}>
                        {t.n}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {getTaskStatus(t)}
                        {t.detail ? ` · ${t.detail}` : ''}
                      </div>
                    </div>
                    <div
                      className="relative h-7"
                      style={{
                        backgroundImage: `repeating-linear-gradient(90deg, transparent 0 calc(${colPct}% - 1px), rgba(148,163,184,0.22) calc(${colPct}% - 1px) ${colPct}%)`,
                      }}
                    >
                      <div
                        className="absolute top-1 h-2 rounded bg-slate-400/70 dark:bg-slate-500/70"
                        style={{
                          left: `${pos(t.ps)}%`,
                          width: `${Math.max(0.8, pos(t.pe) - pos(t.ps))}%`,
                        }}
                      />
                      {t.p > 0 && (
                        <div
                          className={`absolute top-4 h-2 rounded ${
                            isLate
                              ? 'bg-red-600 dark:bg-red-500'
                              : 'bg-[#0b6b63] dark:bg-[#3fb6a8]'
                          }`}
                          style={{
                            left: `${pos(t.ps)}%`,
                            width: `${Math.max(0.8, pos(actualEnd) - pos(t.ps))}%`,
                          }}
                        />
                      )}
                      {idx === 0 && showTodayMarker && (
                        <div
                          className="absolute inset-y-0 z-10 w-0.5 bg-red-600"
                          style={{ left: `${pos(todayIso)}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Bảng tiến độ & công việc chi tiết
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Điều chỉnh ngày bắt đầu/kết thúc, mô tả công việc chi tiết hoặc nhập/xuất file Excel (.xlsx)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Xuất Excel tiến độ
                </button>
                {canEditSchedule && onReplaceProjectTasks && (
                  <>
                    <input
                      ref={excelInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      aria-label="Cập nhật tiến độ từ file Excel"
                      onChange={handleImportExcel}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => excelInputRef.current?.click()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0b6b63]/30 bg-[#e6f1ef]/70 px-3 py-1.5 text-xs font-medium text-[#0b6b63] transition hover:bg-[#e6f1ef] dark:border-[#3fb6a8]/40 dark:bg-[#17302f]/60 dark:text-[#3fb6a8] dark:hover:bg-[#17302f]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Cập nhật từ Excel
                    </button>
                  </>
                )}
                {canEditSchedule && onAddProjectTask && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = onAddProjectTask(p.code);
                      if (!res.ok) setScheduleError(res.error);
                      else {
                        setScheduleError(null);
                        setScheduleNotice('Đã thêm hạng mục tiến độ mới.');
                      }
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm hạng mục
                  </button>
                )}
              </div>
            </div>

            {scheduleNotice && (
              <div
                role="status"
                className="border-b border-emerald-200 bg-emerald-50/70 px-4 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
              >
                {scheduleNotice}
              </div>
            )}

            {scheduleError && (
              <div
                role="alert"
                className="border-b border-red-200 bg-red-50/80 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
              >
                {scheduleError}
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {p.tasks.map((t, idx) => (
                <ScheduleTaskMobileCard
                  key={`${p.code}-m-${idx}`}
                  projectCode={p.code}
                  idx={idx}
                  task={t}
                  canEdit={canEditSchedule}
                  canRemove={p.tasks.length > 1}
                  onUpdateProgress={onUpdateTaskProgress}
                  onUpdateSchedule={onUpdateTaskSchedule}
                  onRemoveTask={onRemoveProjectTask}
                  onError={setScheduleError}
                />
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-3 py-3 font-medium">Hạng mục & công việc chi tiết</th>
                    <th className="px-3 py-3 font-medium">Ngày bắt đầu</th>
                    <th className="px-3 py-3 font-medium">Ngày kết thúc</th>
                    <th className="px-3 py-3 font-medium">Hoàn thành thực tế</th>
                    <th className="px-3 py-3 font-medium">% hoàn thành</th>
                    <th className="px-3 py-3 font-medium">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {p.tasks.map((t, idx) => (
                    <ScheduleTaskRow
                      key={`${p.code}-${idx}`}
                      projectCode={p.code}
                      idx={idx}
                      task={t}
                      canEdit={canEditSchedule}
                      canRemove={p.tasks.length > 1}
                      onUpdateProgress={onUpdateTaskProgress}
                      onUpdateSchedule={onUpdateTaskSchedule}
                      onRemoveTask={onRemoveProjectTask}
                      onError={setScheduleError}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'tc' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
              <div
                className={`font-mono text-2xl font-bold tabular-nums ${
                  c.over > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {p.fc} tỷ
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Dự báo hoàn thành {c.over > 0 ? `· vượt ${c.over} tỷ` : '· trong tổng mức'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {p.tmdt > 0 ? ((p.tt / p.tmdt) * 100).toFixed(0) : '0'}%
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Đã thanh toán / tổng mức
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {variationTotal} tỷ
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Phát sinh đang ghi nhận
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#18222b]">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  ['tmdt', 'Tổng mức đầu tư'],
                  ['bud', 'Ngân sách xây dựng'],
                  ['hd', 'Giá trị hợp đồng'],
                  ['nt', 'Giá trị nghiệm thu'],
                  ['tt', 'Đã thanh toán'],
                  ['fc', 'Dự báo hoàn thành'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="block space-y-1.5">
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {label} (tỷ)
                  </span>
                  <input
                    type="number"
                    min={field === 'tmdt' ? 0.1 : 0}
                    step="0.1"
                    value={p[field]}
                    disabled={!canEditFinance}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      if (!Number.isFinite(raw) || raw < 0) return;
                      if (field === 'tmdt' && raw <= 0) return;
                      onUpdateFinancial(p.code, field, raw);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                  />
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Khi cập nhật số liệu tài chính, Tổng quan đầu tư và cảnh báo tự động thay đổi theo ngay và đồng bộ tức thời.
            </p>
          </div>
        </div>
      )}

      {activeTab === 'hs' && (
        <div className="space-y-4">
          <div className="space-y-2.5 md:hidden">
            {PL02_GROUPS.map((groupName, gIdx) => {
              if (!groupName) return null;
              const groupForms = projectForms.filter((x) => PL02_CAT[x.bm]?.g === gIdx);
              const approved = groupForms.filter((x) => x.st > getFormStepCount(x)).length;
              const active =
                groupForms.filter(isFormWaiting).length +
                groupForms.filter((x) => x.st === 0).length;
              const rejected = groupForms.filter((x) => x.st < 0).length;
              const pct = groupForms.length ? (approved / groupForms.length) * 100 : 0;
              return (
                <div
                  key={`${groupName}-m`}
                  className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#18222b]"
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {groupName}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-[#10171d]">
                      <div className="text-[10px] text-slate-500">Đã duyệt</div>
                      <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {approved}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-[#10171d]">
                      <div className="text-[10px] text-slate-500">Đang xử lý</div>
                      <div className="font-mono font-bold text-amber-600 dark:text-amber-400">
                        {active}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-[#10171d]">
                      <div className="text-[10px] text-slate-500">Từ chối</div>
                      <div className="font-mono font-bold text-red-600 dark:text-red-400">
                        {rejected}
                      </div>
                    </div>
                  </div>
                  {groupForms.length > 0 ? (
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-slate-200 dark:bg-slate-700">
                        <div
                          className="h-full rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {pct.toFixed(0)}%
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">Chưa có hồ sơ</div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-4 py-3 font-medium">Nhóm hồ sơ (theo PL02)</th>
                  <th className="px-4 py-3 font-medium">Đã duyệt</th>
                  <th className="px-4 py-3 font-medium">Đang xử lý</th>
                  <th className="px-4 py-3 font-medium">Từ chối</th>
                  <th className="px-4 py-3 font-medium">Tỷ lệ hoàn thành</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {PL02_GROUPS.map((groupName, gIdx) => {
                  if (!groupName) return null;
                  const groupForms = projectForms.filter((x) => PL02_CAT[x.bm]?.g === gIdx);
                  const approved = groupForms.filter((x) => x.st > getFormStepCount(x)).length;
                  const active =
                    groupForms.filter(isFormWaiting).length +
                    groupForms.filter((x) => x.st === 0).length;
                  const rejected = groupForms.filter((x) => x.st < 0).length;
                  const pct = groupForms.length ? (approved / groupForms.length) * 100 : 0;
                  return (
                    <tr key={groupName}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {groupName}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {approved}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                        {active}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                        {rejected}
                      </td>
                      <td className="px-4 py-3">
                        {groupForms.length > 0 ? (
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-28 rounded-full bg-slate-200 dark:bg-slate-700">
                              <div
                                className="h-full rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs tabular-nums text-slate-500">
                              {pct.toFixed(0)}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Chưa có hồ sơ</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#18222b]">
            {projectForms.length === 0 ? (
              <div className="p-4 text-sm text-slate-500 dark:text-slate-400">
                Chưa có hồ sơ nghiệm thu cho dự án này.
              </div>
            ) : (
              projectForms.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {f.id}
                      </span>
                      <span className="mx-1.5">·</span>
                      <span>{PL02_CAT[f.bm]?.n}</span>
                    </div>
                    <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {f.title} {f.loc ? `· ${f.loc}` : ''}
                    </div>
                    {f.note && (
                      <div className="mt-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300">
                        <span className="font-semibold">
                          {f.st < 0 ? 'Lý do từ chối: ' : 'Ghi chú: '}
                        </span>
                        <span className="break-words">{f.note}</span>
                      </div>
                    )}
                    {f.approvalNotes && f.approvalNotes.length > 0 && (
                      <div className="mt-1 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {f.approvalNotes.slice(-2).map((entry, idx) => (
                          <div key={`${f.id}-pn-${idx}`}>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              {ROLES[entry.roleCode]} ({entry.by})
                            </span>{' '}
                            [{formatViDate(entry.d)}]: {entry.note}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div
                    className={`shrink-0 text-xs font-semibold ${
                      f.st > getFormStepCount(f)
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : f.st < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {getFormStatusLabel(f)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {activeTab === 'ns' && (() => {
        const assignedUsers = state.users.filter(
          (u) => u.role !== 'I' && u.role !== 'K' && u.pj.includes(p.code)
        );
        const oversightUsers = state.users.filter((u) => u.role === 'I' || u.role === 'K');
        const availableToAdd = state.users.filter(
          (u) => u.role !== 'I' && u.role !== 'K' && !u.pj.includes(p.code)
        );
        const investorDirectorCount = state.users.filter((u) => u.role === 'I').length;

        const handleAssignExisting = (e: React.FormEvent) => {
          e.preventDefault();
          if (!selectedExistingUserId || !onUpdateUserProjects) return;
          const target = state.users.find((u) => u.id === Number(selectedExistingUserId));
          if (!target) return;
          const res = onUpdateUserProjects(target.id, [...target.pj, p.code]);
          if (!res.ok) {
            setStaffError(res.error);
            return;
          }
          setStaffError(null);
          setSelectedExistingUserId('');
        };

        const handleCreateAndAssign = (e: React.FormEvent) => {
          e.preventDefault();
          if (!onCreateUser) return;
          const res = onCreateUser(newStaffName, newStaffRole, [p.code], newStaffEmail);
          if (!res.ok) {
            setStaffError(res.error);
            return;
          }
          setStaffError(null);
          setNewStaffName('');
          setNewStaffEmail('');
        };

        return (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
                <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {assignedUsers.length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Nhân sự trực tiếp tại {p.code}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
                <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {oversightUsers.length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  GĐ đầu tư & Kế toán theo dõi
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isInvestorDirector ? 'Toàn quyền quản trị' : 'Chế độ chỉ xem'}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {isInvestorDirector
                    ? 'Được phép tạo mới và xóa nhân sự dự án'
                    : 'Chỉ Giám đốc đầu tư được thêm/xóa nhân sự'}
                </div>
              </div>
            </div>

            {isInvestorDirector && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <form
                  onSubmit={handleCreateAndAssign}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <UserPlus className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
                    <span>Tạo nhân sự mới tham gia {p.code}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      placeholder="Họ tên nhân sự mới *"
                      aria-label="Họ tên nhân sự mới tham gia dự án"
                      className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:min-w-[150px] sm:flex-1 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                    />
                    <input
                      type="email"
                      required
                      value={newStaffEmail}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      placeholder="Email đăng nhập *"
                      aria-label="Email nhân sự mới"
                      className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:min-w-[170px] sm:flex-1 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                    />
                    <select
                      aria-label="Vai trò nhân sự mới"
                      value={newStaffRole}
                      onChange={(e) => setNewStaffRole(e.target.value as RoleCode)}
                      className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                    >
                      {(['E', 'G', 'D'] as RoleCode[]).map((rc) => (
                        <option key={rc} value={rc}>
                          {ROLES[rc]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0b6b63] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#095952] sm:w-auto dark:bg-[#3fb6a8] dark:text-slate-950"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Tạo & gán vào {p.code}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Nhân sự mới phải đổi mật khẩu khởi tạo sang mật khẩu cá nhân ở lần đăng nhập đầu tiên.
                  </p>
                </form>

                <form
                  onSubmit={handleAssignExisting}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Users className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
                    <span>Điều chuyển nhân sự hiện có vào {p.code}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Chọn nhân sự hiện có để thêm vào dự án"
                      value={selectedExistingUserId}
                      onChange={(e) => setSelectedExistingUserId(e.target.value)}
                      className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 sm:min-w-[200px] sm:flex-1 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                    >
                      <option value="">
                        {availableToAdd.length === 0
                          ? 'Tất cả nhân sự đã tham gia dự án này'
                          : 'Chọn nhân sự...'}
                      </option>
                      {availableToAdd.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} – {ROLES[u.role]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!selectedExistingUserId}
                      className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      Thêm vào dự án
                    </button>
                  </div>
                </form>
              </div>
            )}

            {staffError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {staffError}
              </p>
            )}

            <div className="space-y-3 md:hidden">
              {assignedUsers.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-400">
                  Chưa có kỹ sư, giám sát hoặc GĐ dự án nào được phân công cho {p.code}.
                </div>
              ) : (
                assignedUsers.map((member) => (
                  <div
                    key={`${member.id}-m`}
                    className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#18222b]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {member.name}
                        </div>
                        {member.email && (
                          <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {member.email}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {ROLES[member.role]}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-slate-600 dark:text-slate-300">
                      Dự án: {member.pj.join(', ')}
                    </div>
                    {isInvestorDirector && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {onUpdateUserProjects && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = onUpdateUserProjects(
                                member.id,
                                member.pj.filter((code) => code !== p.code)
                              );
                              if (!res.ok) setStaffError(res.error);
                            }}
                            aria-label={`Gỡ ${member.name} khỏi dự án ${p.code}`}
                            className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            Gỡ khỏi dự án
                          </button>
                        )}
                        {onDeleteUser && (
                          <button
                            type="button"
                            onClick={() => setUserToDelete(member)}
                            aria-label={`Xóa nhân sự ${member.name}`}
                            className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}

              {oversightUsers.map((member) => {
                const cannotDelete =
                  member.id === user.id ||
                  (member.role === 'I' && investorDirectorCount <= 1);
                return (
                  <div
                    key={`${member.id}-om`}
                    className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#10171d]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {member.name}
                          {member.id === user.id && (
                            <span className="ml-1.5 text-xs font-normal text-[#0b6b63] dark:text-[#3fb6a8]">
                              (Bạn)
                            </span>
                          )}
                        </div>
                        {member.email && (
                          <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {member.email}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 rounded bg-slate-200/70 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {ROLES[member.role]}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {member.role === 'I' ? 'Toàn bộ danh mục' : 'Toàn bộ (tài chính)'}
                      </span>
                      {isInvestorDirector && onDeleteUser && !cannotDelete && (
                        <button
                          type="button"
                          onClick={() => setUserToDelete(member)}
                          aria-label={`Xóa nhân sự ${member.name}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
              <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-4 py-3 font-medium">Nhân sự</th>
                    <th className="px-4 py-3 font-medium">Vai trò</th>
                    <th className="px-4 py-3 font-medium">Các dự án tham gia</th>
                    {isInvestorDirector && (
                      <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {assignedUsers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isInvestorDirector ? 4 : 3}
                        className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        Chưa có kỹ sư, giám sát hoặc GĐ dự án nào được phân công cho {p.code}.
                      </td>
                    </tr>
                  ) : (
                    assignedUsers.map((member) => (
                      <tr key={member.id}>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                          <div>{member.name}</div>
                          {member.email && (
                            <div className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              {member.email}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {ROLES[member.role]}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                          {member.pj.join(', ')}
                        </td>
                        {isInvestorDirector && (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              {onUpdateUserProjects && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = onUpdateUserProjects(
                                      member.id,
                                      member.pj.filter((code) => code !== p.code)
                                    );
                                    if (!res.ok) setStaffError(res.error);
                                  }}
                                  aria-label={`Gỡ ${member.name} khỏi dự án ${p.code}`}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                  Gỡ khỏi dự án
                                </button>
                              )}
                              {onDeleteUser && (
                                <button
                                  type="button"
                                  onClick={() => setUserToDelete(member)}
                                  aria-label={`Xóa nhân sự ${member.name}`}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Xóa nhân sự
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}

                  {oversightUsers.map((member) => {
                    const cannotDelete =
                      member.id === user.id ||
                      (member.role === 'I' && investorDirectorCount <= 1);
                    return (
                      <tr key={member.id} className="bg-slate-50/50 dark:bg-slate-900/20">
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                          <div>
                            {member.name}
                            {member.id === user.id && (
                              <span className="ml-2 text-xs font-normal text-[#0b6b63] dark:text-[#3fb6a8]">
                                (Bạn)
                              </span>
                            )}
                          </div>
                          {member.email && (
                            <div className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              {member.email}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {ROLES[member.role]}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {member.role === 'I' ? 'Toàn bộ danh mục' : 'Toàn bộ (tài chính)'}
                        </td>
                        {isInvestorDirector && (
                          <td className="px-4 py-3 text-right">
                            {onDeleteUser && !cannotDelete ? (
                              <button
                                type="button"
                                onClick={() => setUserToDelete(member)}
                                aria-label={`Xóa nhân sự ${member.name}`}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Xóa nhân sự
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">Quản trị toàn hệ thống</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      <ConfirmModal
        open={!!userToDelete}
        destructive
        title={`Xóa nhân sự "${userToDelete?.name || ''}"?`}
        description="Tài khoản nhân sự này sẽ bị xóa khỏi danh sách nhân sự hệ thống và gỡ khỏi toàn bộ dự án đang tham gia."
        confirmLabel="Xóa nhân sự"
        onCancel={() => setUserToDelete(null)}
        onConfirm={() => {
          if (userToDelete && onDeleteUser) {
            const res = onDeleteUser(userToDelete.id);
            if (!res.ok) setStaffError(res.error);
          }
          setUserToDelete(null);
        }}
      />

      <ConfirmModal
        open={confirmDeleteProject}
        destructive
        title={`Xóa dự án ${p.code} – ${p.name}?`}
        description="Dự án và toàn bộ hồ sơ, nhật ký, rủi ro liên quan sẽ bị xóa khỏi kho dữ liệu hiện tại."
        confirmLabel="Xóa dự án"
        onCancel={() => setConfirmDeleteProject(false)}
        onConfirm={() => {
          setConfirmDeleteProject(false);
          if (onDeleteProject) {
            const res = onDeleteProject(p.code);
            if (!res.ok) onNotify?.(res.error);
          }
        }}
      />
    </div>
  );
};
