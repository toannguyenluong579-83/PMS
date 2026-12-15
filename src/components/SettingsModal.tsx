import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Download,
  Eye,
  EyeOff,
  Folder,
  FolderKanban,
  LayoutGrid,
  Lock,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  DOCUMENT_FOLDERS,
  DashboardWidgetId,
  DocumentFolderId,
  DocumentFolderPermissionSet,
  LayoutPreferences,
  PMSState,
  ProjectPermissionSet,
  ROLES,
} from '../core/pmsData';
import {
  canRole,
  getCurrentUser,
  getUserFolderPermissions,
  getUserProjectPermissions,
} from '../core/pmsEngine';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  sendTestSmartNotification,
} from '../services/pushNotifications';

interface SettingsModalProps {
  open: boolean;
  state: PMSState;
  prefs: LayoutPreferences;
  simulatedOffline: boolean;
  onToggleSimulatedOffline: () => void;
  onUpdatePrefs: (next: LayoutPreferences) => void;
  onSetUserProjectPermissions: (
    targetUserId: number,
    projectCode: string,
    nextPartial: Partial<ProjectPermissionSet>
  ) => { ok: true } | { ok: false; error: string };
  onSetUserBulkProjectPermissions: (
    targetUserId: number,
    projectCodes: string[],
    perm: ProjectPermissionSet
  ) => { ok: true } | { ok: false; error: string };
  onSetUserFolderPermissions: (
    targetUserId: number,
    folderId: DocumentFolderId,
    nextPartial: Partial<DocumentFolderPermissionSet>
  ) => { ok: true } | { ok: false; error: string };
  onSetUserBulkFolderPermissions: (
    targetUserId: number,
    folderIds: DocumentFolderId[],
    perm: DocumentFolderPermissionSet
  ) => { ok: true } | { ok: false; error: string };
  onClose: () => void;
}

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  kpis: 'Chỉ số tổng hợp (KPI)',
  aiAssistant: 'Trợ lý AI Tổng quan (Gemini)',
  statusChart: 'Biểu đồ phân bố trạng thái dự án',
  cashflowChart: 'Biểu đồ dự báo dòng tiền theo tháng',
  overdueTasks: 'Công việc bị quá hạn',
  pendingApprovals: 'Việc cần bạn xử lý',
  portfolioTable: 'Bảng tiến độ & dòng tiền dự án',
  smartAlerts: 'Cảnh báo tự động thông minh',
};

const ALL_WIDGETS: DashboardWidgetId[] = [
  'kpis',
  'aiAssistant',
  'statusChart',
  'cashflowChart',
  'overdueTasks',
  'pendingApprovals',
  'portfolioTable',
  'smartAlerts',
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  state,
  prefs,
  simulatedOffline,
  onToggleSimulatedOffline,
  onUpdatePrefs,
  onSetUserProjectPermissions,
  onSetUserBulkProjectPermissions,
  onSetUserFolderPermissions,
  onSetUserBulkFolderPermissions,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [notifPerm, setNotifPerm] = useState(getBrowserNotificationPermission());
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  const [permMatrixMode, setPermMatrixMode] = useState<'byUser' | 'byProject' | 'byFolder'>('byUser');
  const [selectedUserId, setSelectedUserId] = useState<number>(() => {
    const firstStaff = state.users.find((u) => u.role !== 'I');
    return firstStaff?.id ?? state.users[0]?.id ?? 0;
  });
  const [selectedProjectCode, setSelectedProjectCode] = useState<string>(
    () => state.projects[0]?.code || 'DA001'
  );
  const [permError, setPermError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentUser = getCurrentUser(state);
  const isInvestorDirector = canRole(currentUser, 'I');

  const activeSelectedUser =
    state.users.find((u) => u.id === selectedUserId) || state.users[0];
  const activeSelectedProject =
    state.projects.find((p) => p.code === selectedProjectCode) || state.projects[0];

  const handleTogglePerm = (
    targetUserId: number,
    projectCode: string,
    field: keyof ProjectPermissionSet,
    checked: boolean
  ) => {
    const res = onSetUserProjectPermissions(targetUserId, projectCode, {
      [field]: checked,
    });
    if (!res.ok) {
      setPermError(res.error);
    } else {
      setPermError(null);
    }
  };

  const handleApplyBulk = (perm: ProjectPermissionSet) => {
    if (!activeSelectedUser) return;
    const res = onSetUserBulkProjectPermissions(
      activeSelectedUser.id,
      state.projects.map((p) => p.code),
      perm
    );
    if (!res.ok) {
      setPermError(res.error);
    } else {
      setPermError(null);
    }
  };

  const handleToggleFolderPerm = (
    targetUserId: number,
    folderId: DocumentFolderId,
    field: keyof DocumentFolderPermissionSet,
    checked: boolean
  ) => {
    const res = onSetUserFolderPermissions(targetUserId, folderId, {
      [field]: checked,
    });
    if (!res.ok) {
      setPermError(res.error);
    } else {
      setPermError(null);
    }
  };

  const handleApplyBulkFolders = (perm: DocumentFolderPermissionSet) => {
    if (!activeSelectedUser) return;
    const res = onSetUserBulkFolderPermissions(
      activeSelectedUser.id,
      DOCUMENT_FOLDERS.map((f) => f.id),
      perm
    );
    if (!res.ok) {
      setPermError(res.error);
    } else {
      setPermError(null);
    }
  };

  const normalizedOrder: DashboardWidgetId[] = [...prefs.widgetOrder];
  if (!normalizedOrder.includes('aiAssistant')) {
    const kpiIdx = normalizedOrder.indexOf('kpis');
    normalizedOrder.splice(kpiIdx >= 0 ? kpiIdx + 1 : 0, 0, 'aiAssistant');
  }
  if (!normalizedOrder.includes('statusChart')) {
    const aiIdx = normalizedOrder.indexOf('aiAssistant');
    const kpiIdx = normalizedOrder.indexOf('kpis');
    const insertIdx = aiIdx >= 0 ? aiIdx + 1 : kpiIdx >= 0 ? kpiIdx + 1 : 0;
    normalizedOrder.splice(insertIdx, 0, 'statusChart');
  }
  if (!normalizedOrder.includes('cashflowChart')) {
    const chartIdx = normalizedOrder.indexOf('statusChart');
    normalizedOrder.splice(chartIdx >= 0 ? chartIdx + 1 : 0, 0, 'cashflowChart');
  }
  if (!normalizedOrder.includes('overdueTasks')) {
    const cfIdx = normalizedOrder.indexOf('cashflowChart');
    normalizedOrder.splice(cfIdx >= 0 ? cfIdx + 1 : 0, 0, 'overdueTasks');
  }
  ALL_WIDGETS.forEach((id) => {
    if (!normalizedOrder.includes(id)) normalizedOrder.push(id);
  });

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const nextOrder = [...normalizedOrder];
    const target = idx + dir;
    if (target < 0 || target >= nextOrder.length) return;
    [nextOrder[idx], nextOrder[target]] = [nextOrder[target], nextOrder[idx]];
    onUpdatePrefs({ ...prefs, widgetOrder: nextOrder });
  };

  const toggleWidgetVisibility = (id: DashboardWidgetId) => {
    const isHidden = prefs.hiddenWidgets.includes(id);
    const hiddenWidgets = isHidden
      ? prefs.hiddenWidgets.filter((x) => x !== id)
      : [...prefs.hiddenWidgets, id];
    onUpdatePrefs({ ...prefs, hiddenWidgets });
  };

  const handleRequestNotifications = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      sendTestSmartNotification();
      onUpdatePrefs({ ...prefs, notificationsEnabled: true });
      setNotifFeedback('Đã bật thông báo đẩy trình duyệt & gửi thông báo thử.');
    } else if (res === 'denied') {
      setNotifFeedback('Trình duyệt đã chặn thông báo. Hệ thống vẫn hiển thị thông báo thông minh trong ứng dụng.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-700 dark:bg-[#18222b]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-700">
          <div>
            <h2
              id="settings-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Cài đặt, Phân quyền chi tiết & Thông báo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tùy chỉnh ma trận phân quyền dự án, chế độ tối, bố cục linh hoạt và ứng dụng PWA
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* Granular Per-User Per-Project RBAC Matrix */}
          <section
            aria-label="Bảng điều khiển phân quyền chi tiết theo dự án"
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-[#10171d]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e6f1ef] text-[#0b6b63] dark:bg-[#17302f] dark:text-[#3fb6a8]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Bảng điều khiển phân quyền chi tiết (Xem · Chỉnh sửa · Xóa)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tùy chỉnh quyền truy cập từng cấp độ cho từng nhân sự trên từng dự án cụ thể
                  </p>
                </div>
              </div>

              <div
                role="group"
                aria-label="Chế độ hiển thị ma trận phân quyền"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-[#18222b]"
              >
                <button
                  type="button"
                  onClick={() => setPermMatrixMode('byUser')}
                  aria-pressed={permMatrixMode === 'byUser'}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    permMatrixMode === 'byUser'
                      ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#10171d] dark:text-[#3fb6a8]'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Theo nhân sự
                </button>
                <button
                  type="button"
                  onClick={() => setPermMatrixMode('byProject')}
                  aria-pressed={permMatrixMode === 'byProject'}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    permMatrixMode === 'byProject'
                      ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#10171d] dark:text-[#3fb6a8]'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                  Theo dự án
                </button>
                <button
                  type="button"
                  onClick={() => setPermMatrixMode('byFolder')}
                  aria-pressed={permMatrixMode === 'byFolder'}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    permMatrixMode === 'byFolder'
                      ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#10171d] dark:text-[#3fb6a8]'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Folder className="h-3.5 w-3.5" />
                  Thư mục
                </button>
              </div>
            </div>

            {!isInvestorDirector && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Chỉ <strong>Giám đốc đầu tư</strong> mới có quyền chỉnh sửa phân quyền dự án và quyền Xem/Tải về thư mục tài liệu. Bạn đang xem ở chế độ chỉ đọc.
                </span>
              </div>
            )}

            {permMatrixMode === 'byUser' && activeSelectedUser && (
              <div className="space-y-3">
                <div className="space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span className="w-16 shrink-0">Nhân sự:</span>
                    <select
                      aria-label="Chọn nhân sự để phân quyền chi tiết"
                      value={activeSelectedUser.id}
                      onChange={(e) => {
                        setSelectedUserId(Number(e.target.value));
                        setPermError(null);
                      }}
                      className="min-h-[38px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                    >
                      {state.users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} – {ROLES[u.role]}
                        </option>
                      ))}
                    </select>
                  </label>

                  {isInvestorDirector && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Áp dụng nhanh:
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleApplyBulk({ view: true, edit: false, delete: false })
                        }
                        className="min-h-[32px] rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Chỉ xem tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleApplyBulk({ view: true, edit: true, delete: false })
                        }
                        className="min-h-[32px] rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0b6b63] hover:bg-[#e6f1ef] dark:border-slate-700 dark:bg-[#18222b] dark:text-[#3fb6a8] dark:hover:bg-slate-800"
                      >
                        Xem & Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleApplyBulk({ view: true, edit: true, delete: true })
                        }
                        className="min-h-[32px] rounded-md bg-[#0b6b63] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                      >
                        Toàn quyền
                      </button>
                      {activeSelectedUser.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyBulk({ view: false, edit: false, delete: false })
                          }
                          className="min-h-[32px] rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-[#18222b] dark:text-red-400 dark:hover:bg-red-950/30"
                        >
                          Thu hồi tất cả
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="max-h-64 overflow-x-auto overflow-y-auto rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#18222b]">
                  <table className="w-full min-w-[380px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Dự án</th>
                        <th className="px-2 py-2.5 text-center font-medium">Xem</th>
                        <th className="px-2 py-2.5 text-center font-medium">Chỉnh sửa</th>
                        <th className="px-2 py-2.5 text-center font-medium">Xóa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {state.projects.map((proj) => {
                        const perm = getUserProjectPermissions(
                          activeSelectedUser,
                          proj.code
                        );
                        const isSelfDirector = activeSelectedUser.id === currentUser.id;
                        return (
                          <tr key={proj.code}>
                            <td className="px-3 py-2">
                              <span className="font-mono font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                                {proj.code}
                              </span>
                              <span className="ml-1.5 text-slate-800 dark:text-slate-200">
                                {proj.name}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.view}
                                disabled={!isInvestorDirector || isSelfDirector}
                                aria-label={`Quyền xem dự án ${proj.code} cho ${activeSelectedUser.name}`}
                                onChange={(e) =>
                                  handleTogglePerm(
                                    activeSelectedUser.id,
                                    proj.code,
                                    'view',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 cursor-pointer rounded accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.edit}
                                disabled={!isInvestorDirector}
                                aria-label={`Quyền chỉnh sửa dự án ${proj.code} cho ${activeSelectedUser.name}`}
                                onChange={(e) =>
                                  handleTogglePerm(
                                    activeSelectedUser.id,
                                    proj.code,
                                    'edit',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 cursor-pointer rounded accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.delete}
                                disabled={!isInvestorDirector}
                                aria-label={`Quyền xóa dự án ${proj.code} cho ${activeSelectedUser.name}`}
                                onChange={(e) =>
                                  handleTogglePerm(
                                    activeSelectedUser.id,
                                    proj.code,
                                    'delete',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 cursor-pointer rounded accent-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {permMatrixMode === 'byProject' && activeSelectedProject && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <span className="shrink-0">Dự án:</span>
                  <select
                    aria-label="Chọn dự án để phân quyền theo nhân sự"
                    value={activeSelectedProject.code}
                    onChange={(e) => {
                      setSelectedProjectCode(e.target.value);
                      setPermError(null);
                    }}
                    className="min-h-[38px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                  >
                    {state.projects.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} – {p.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="max-h-64 overflow-x-auto overflow-y-auto rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#18222b]">
                  <table className="w-full min-w-[380px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Nhân sự</th>
                        <th className="px-2 py-2.5 text-center font-medium">Xem</th>
                        <th className="px-2 py-2.5 text-center font-medium">Chỉnh sửa</th>
                        <th className="px-2 py-2.5 text-center font-medium">Xóa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {state.users.map((u) => {
                        const perm = getUserProjectPermissions(
                          u,
                          activeSelectedProject.code
                        );
                        const isSelfDirector = u.id === currentUser.id;
                        return (
                          <tr key={u.id}>
                            <td className="px-3 py-2">
                              <span className="font-medium text-slate-900 dark:text-slate-100">
                                {u.name}
                              </span>
                              <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                · {ROLES[u.role]}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.view}
                                disabled={!isInvestorDirector || isSelfDirector}
                                aria-label={`Quyền xem dự án ${activeSelectedProject.code} cho ${u.name}`}
                                onChange={(e) =>
                                  handleTogglePerm(
                                    u.id,
                                    activeSelectedProject.code,
                                    'view',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 cursor-pointer rounded accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.edit}
                                disabled={!isInvestorDirector}
                                aria-label={`Quyền chỉnh sửa dự án ${activeSelectedProject.code} cho ${u.name}`}
                                onChange={(e) =>
                                  handleTogglePerm(
                                    u.id,
                                    activeSelectedProject.code,
                                    'edit',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 cursor-pointer rounded accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.delete}
                                disabled={!isInvestorDirector}
                                aria-label={`Quyền xóa dự án ${activeSelectedProject.code} cho ${u.name}`}
                                onChange={(e) =>
                                  handleTogglePerm(
                                    u.id,
                                    activeSelectedProject.code,
                                    'delete',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 cursor-pointer rounded accent-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {permMatrixMode === 'byFolder' && activeSelectedUser && (
              <div className="space-y-3">
                <div className="space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span className="w-16 shrink-0">Nhân sự:</span>
                    <select
                      aria-label="Chọn nhân sự để phân quyền thư mục tài liệu"
                      value={activeSelectedUser.id}
                      onChange={(e) => {
                        setSelectedUserId(Number(e.target.value));
                        setPermError(null);
                      }}
                      className="min-h-[38px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                    >
                      {state.users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} – {ROLES[u.role]}
                        </option>
                      ))}
                    </select>
                  </label>

                  {isInvestorDirector && activeSelectedUser.role !== 'I' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Áp dụng nhanh:
                      </span>
                      <button
                        type="button"
                        onClick={() => handleApplyBulkFolders({ view: true, download: false })}
                        className="min-h-[32px] rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Chỉ xem tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyBulkFolders({ view: true, download: true })}
                        className="min-h-[32px] rounded-md bg-[#0b6b63] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                      >
                        Xem & Tải tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyBulkFolders({ view: false, download: false })}
                        className="min-h-[32px] rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-[#18222b] dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        Thu hồi tất cả
                      </button>
                    </div>
                  )}
                </div>

                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-[#18222b]">
                  {DOCUMENT_FOLDERS.map((folder) => {
                    const fp = getUserFolderPermissions(activeSelectedUser, folder.id);
                    const isDir = activeSelectedUser.role === 'I';
                    return (
                      <div
                        key={folder.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {folder.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {folder.description}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-4">
                          <label className="flex items-center gap-1.5 font-medium">
                            <input
                              type="checkbox"
                              checked={fp.view}
                              disabled={!isInvestorDirector || isDir}
                              aria-label={`Cài đặt quyền xem thư mục ${folder.label} cho ${activeSelectedUser.name}`}
                              onChange={(e) =>
                                handleToggleFolderPerm(
                                  activeSelectedUser.id,
                                  folder.id,
                                  'view',
                                  e.target.checked
                                )
                              }
                              className="h-4 w-4 cursor-pointer rounded accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                            />
                            Xem
                          </label>
                          <label className="flex items-center gap-1.5 font-medium">
                            <input
                              type="checkbox"
                              checked={fp.download}
                              disabled={!isInvestorDirector || isDir}
                              aria-label={`Cài đặt quyền tải về thư mục ${folder.label} cho ${activeSelectedUser.name}`}
                              onChange={(e) =>
                                handleToggleFolderPerm(
                                  activeSelectedUser.id,
                                  folder.id,
                                  'download',
                                  e.target.checked
                                )
                              }
                              className="h-4 w-4 cursor-pointer rounded accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                            />
                            Tải về
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {permError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {permError}
              </p>
            )}
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {permMatrixMode === 'byFolder'
                ? 'Bật quyền Tải về tự động bật quyền Xem. Tắt quyền Xem sẽ tự động thu hồi quyền Tải về và ẩn thư mục đó với nhân sự.'
                : 'Bật Chỉnh sửa hoặc Xóa tự động kích hoạt quyền Xem. Tắt quyền Xem sẽ thu hồi toàn bộ quyền thao tác trên dự án đó.'}
            </p>
          </section>

          {/* Theme */}
          <section>
            <h3 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Chế độ hiển thị (Sáng / Tối)
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'light' as const, label: 'Sáng', Icon: Sun },
                { id: 'dark' as const, label: 'Tối', Icon: Moon },
                { id: 'system' as const, label: 'Hệ thống', Icon: Monitor },
              ].map(({ id, label, Icon }) => {
                const active = prefs.theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdatePrefs({ ...prefs, theme: id })}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                      active
                        ? 'border-[#0b6b63] bg-[#e6f1ef] text-[#0b6b63] dark:border-[#3fb6a8] dark:bg-[#17302f] dark:text-[#3fb6a8]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Layout Density & Widget Order */}
          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tùy chỉnh bố cục linh hoạt
              </h3>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#10171d]">
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ ...prefs, density: 'comfortable' })}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    prefs.density === 'comfortable'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#18222b] dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Thoải mái
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ ...prefs, density: 'compact' })}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    prefs.density === 'compact'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#18222b] dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Cô đọng
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
              {normalizedOrder.map((wId, idx) => {
                const hidden = prefs.hiddenWidgets.includes(wId);
                return (
                  <div
                    key={wId}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <LayoutGrid className="h-4 w-4 text-slate-400" />
                      <span
                        className={
                          hidden
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-800 dark:text-slate-200'
                        }
                      >
                        {WIDGET_LABELS[wId]}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveWidget(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Đưa ${WIDGET_LABELS[wId]} lên`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveWidget(idx, 1)}
                        disabled={idx === normalizedOrder.length - 1}
                        aria-label={`Đưa ${WIDGET_LABELS[wId]} xuống`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWidgetVisibility(wId)}
                        aria-label={`${hidden ? 'Hiện' : 'Ẩn'} ${WIDGET_LABELS[wId]}`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Smart Push Notifications */}
          <section>
            <h3 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Thông báo đẩy thông minh
            </h3>
            <div className="space-y-2.5 rounded-lg border border-slate-200 p-3.5 dark:border-slate-700">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                <span className="text-slate-700 dark:text-slate-200">
                  Kích hoạt thông báo cảnh báo thông minh
                </span>
                <input
                  type="checkbox"
                  checked={prefs.notificationsEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, notificationsEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0b6b63]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                <span className="text-slate-700 dark:text-slate-200">
                  Chỉ đẩy thông báo mức khẩn cấp (Đỏ · Vượt tổng mức / Rủi ro cao)
                </span>
                <input
                  type="checkbox"
                  checked={prefs.notifyOnCriticalOnly}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, notifyOnCriticalOnly: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0b6b63]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                <span className="text-slate-700 dark:text-slate-200">
                  Chế độ yên tĩnh ngoài giờ (22:00 – 06:00)
                </span>
                <input
                  type="checkbox"
                  checked={prefs.quietHoursEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, quietHoursEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0b6b63]"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRequestNotifications}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#0b6b63] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                >
                  <Bell className="h-3.5 w-3.5" />
                  {notifPerm === 'granted'
                    ? 'Gửi thông báo đẩy thử nghiệm'
                    : 'Cấp quyền thông báo đẩy trình duyệt'}
                </button>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Trạng thái: {notifPerm === 'granted' ? 'Đã cấp quyền' : notifPerm === 'denied' ? 'Đã chặn' : 'Chưa cấp'}
                </span>
              </div>
              {isIOS && !isInstalled && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Lưu ý thiết bị iOS (iPhone/iPad): Để nhận thông báo đẩy Web Push, bạn cần thêm PMS vào Màn hình chính (PWA) qua Safari trước khi bật thông báo.
                </p>
              )}
              {notifFeedback && (
                <p className="text-xs text-[#0b6b63] dark:text-[#3fb6a8]">{notifFeedback}</p>
              )}
            </div>
          </section>

          {/* PWA Install & Offline Simulation */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cài đặt đa nền tảng (Máy tính & Di động) & Ngoại tuyến
            </h3>
            <div className="flex flex-wrap items-center gap-2.5">
              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                >
                  <Download className="h-4 w-4" />
                  Cài đặt ứng dụng PMS (PWA)
                </button>
              )}
              {!isInstalled && isIOS && (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 dark:border-slate-600 dark:text-slate-200"
                >
                  <Smartphone className="h-4 w-4" />
                  Hướng dẫn cài trên iPhone / iPad
                </button>
              )}
              {isInstalled && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Ứng dụng đang chạy ở chế độ cài đặt độc lập (Standalone PWA).
                </span>
              )}
              <button
                type="button"
                onClick={onToggleSimulatedOffline}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  simulatedOffline
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {simulatedOffline ? 'Tắt mô phỏng ngoại tuyến' : 'Kiểm thử chế độ ngoại tuyến'}
              </button>
            </div>

            {showIOSGuide && (
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Các bước cài đặt PWA và nhận thông báo trên iOS 16.4+:
                </div>
                <div>1. Mở hệ thống bằng trình duyệt Safari trên iPhone hoặc iPad.</div>
                <div>2. Nhấn nút <strong>Chia sẻ (Share)</strong> hình ô vuông có mũi tên lên ở thanh công cụ Safari.</div>
                <div>3. Cuộn xuống và chọn <strong>Thêm vào Màn hình chính (Add to Home Screen)</strong>.</div>
                <div>4. Mở ứng dụng PMS từ màn hình chính để tận hưởng trải nghiệm toàn màn hình và nhận thông báo đẩy.</div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
