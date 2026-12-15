import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Filter,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  Pencil,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { AppUser, PMSState, ROLES, RoleCode, formatViDateTime } from '../core/pmsData';
import { canRole, getCurrentUser } from '../core/pmsEngine';
import { ConfirmModal } from './ConfirmModal';

interface UsersViewProps {
  state: PMSState;
  onAddUser: (
    name: string,
    email: string,
    role: RoleCode,
    pj: string[],
    phone?: string,
    department?: string
  ) => { ok: true } | { ok: false; error: string };
  onUpdateUserProjects: (
    userId: number,
    pj: string[]
  ) => { ok: true } | { ok: false; error: string };
  onUpdateUserByAdmin?: (
    userId: number,
    patch: { name?: string; email?: string; phone?: string; department?: string }
  ) => { ok: true } | { ok: false; error: string };
  onResetUserPassword?: (userId: number) => { ok: true } | { ok: false; error: string };
  onDeleteUser: (userId: number) => { ok: true } | { ok: false; error: string };
  onResetSeed: () => void;
}

export const UsersView: React.FC<UsersViewProps> = ({
  state,
  onAddUser,
  onUpdateUserProjects,
  onUpdateUserByAdmin,
  onResetUserPassword,
  onDeleteUser,
  onResetSeed,
}) => {
  const user = getCurrentUser(state);
  const isAdmin = canRole(user, 'I');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [role, setRole] = useState<RoleCode>('E');
  const [selectedProjects, setSelectedProjects] = useState<string[]>(
    state.projects[0] ? [state.projects[0].code] : []
  );
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [editingProjects, setEditingProjects] = useState<string[]>([]);

  const [editingInfoUserId, setEditingInfoUserId] = useState<number | null>(null);
  const [editInfoName, setEditInfoName] = useState('');
  const [editInfoEmail, setEditInfoEmail] = useState('');
  const [editInfoPhone, setEditInfoPhone] = useState('');
  const [editInfoDept, setEditInfoDept] = useState('');

  const [userToDelete, setUserToDelete] = useState<AppUser | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [activeTab, setActiveTab] = useState<'users' | 'access_logs' | 'audit_logs'>('users');
  const [accessFilterAction, setAccessFilterAction] = useState<string>('all');
  const [accessSearch, setAccessSearch] = useState<string>('');
  const [auditFilterEntity, setAuditFilterEntity] = useState<string>('all');
  const [auditFilterProject, setAuditFilterProject] = useState<string>('all');
  const [auditSearch, setAuditSearch] = useState<string>('');

  const filteredAccessLogs = useMemo(() => {
    const list = state.accessLogs || [];
    return list.filter((l) => {
      if (accessFilterAction !== 'all' && l.action !== accessFilterAction) return false;
      if (accessSearch.trim()) {
        const q = accessSearch.trim().toLowerCase();
        const matchEmail = l.userEmail.toLowerCase().includes(q);
        const matchName = l.userName ? l.userName.toLowerCase().includes(q) : false;
        const matchNote = l.note ? l.note.toLowerCase().includes(q) : false;
        if (!matchEmail && !matchName && !matchNote) return false;
      }
      return true;
    });
  }, [state.accessLogs, accessFilterAction, accessSearch]);

  const filteredAuditLogs = useMemo(() => {
    const list = state.auditLogs || [];
    return list.filter((l) => {
      if (auditFilterEntity !== 'all' && l.entityType !== auditFilterEntity) return false;
      if (auditFilterProject !== 'all' && l.projectCode !== auditFilterProject) return false;
      if (auditSearch.trim()) {
        const q = auditSearch.trim().toLowerCase();
        const matchDesc = l.description.toLowerCase().includes(q);
        const matchName = l.performedByName.toLowerCase().includes(q);
        const matchPj = l.projectCode ? l.projectCode.toLowerCase().includes(q) : false;
        if (!matchDesc && !matchName && !matchPj) return false;
      }
      return true;
    });
  }, [state.auditLogs, auditFilterEntity, auditFilterProject, auditSearch]);

  const investorDirectorCount = state.users.filter((u) => u.role === 'I').length;

  const toggleProjectInList = (list: string[], code: string): string[] =>
    list.includes(code) ? list.filter((c) => c !== code) : [...list, code];

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = onAddUser(
      name,
      email,
      role,
      role === 'I' || role === 'K' ? [] : selectedProjects,
      undefined,
      department
    );
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    setErr(null);
    setNotice(
      `Đã thêm nhân sự "${name.trim()}" (${email.trim().toLowerCase()}). Nhân sự sẽ được yêu cầu đổi mật khẩu khởi tạo ở lần đăng nhập đầu tiên.`
    );
    setName('');
    setEmail('');
    setDepartment('');
  };

  const startEditUserProjects = (target: AppUser) => {
    setEditingInfoUserId(null);
    setEditingUserId(target.id);
    setEditingProjects([...target.pj]);
  };

  const startEditUserInfo = (target: AppUser) => {
    setEditingUserId(null);
    setEditingInfoUserId(target.id);
    setEditInfoName(target.name);
    setEditInfoEmail(target.email || '');
    setEditInfoPhone(target.phone || '');
    setEditInfoDept(target.department || '');
    setErr(null);
  };

  const saveEditUserInfo = (targetId: number) => {
    if (!onUpdateUserByAdmin) return;
    const res = onUpdateUserByAdmin(targetId, {
      name: editInfoName,
      email: editInfoEmail,
      phone: editInfoPhone,
      department: editInfoDept,
    });
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    setErr(null);
    setNotice('Đã cập nhật thông tin & email đăng nhập cho nhân sự.');
    setEditingInfoUserId(null);
  };

  const saveEditUserProjects = (targetId: number) => {
    const res = onUpdateUserProjects(targetId, editingProjects);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    setErr(null);
    setEditingUserId(null);
  };

  return (
    <div className="min-w-0 w-full max-w-full space-y-6 overflow-x-hidden">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
          Người dùng & phân quyền{' '}
          <span className="text-sm font-normal text-slate-500">
            ({state.users.length} tài khoản)
          </span>
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Kiểm soát phạm vi truy cập dự án, phân quyền chi tiết, nhật ký truy cập và kiểm toán thay đổi dữ liệu
        </p>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-1 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
            activeTab === 'users'
              ? 'border-[#0b6b63] text-[#0b6b63] dark:border-[#3fb6a8] dark:text-[#3fb6a8]'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Nhân sự & Phân công ({state.users.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('access_logs')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
            activeTab === 'access_logs'
              ? 'border-[#0b6b63] text-[#0b6b63] dark:border-[#3fb6a8] dark:text-[#3fb6a8]'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Nhật ký truy cập ({(state.accessLogs || []).length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit_logs')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
            activeTab === 'audit_logs'
              ? 'border-[#0b6b63] text-[#0b6b63] dark:border-[#3fb6a8] dark:text-[#3fb6a8]'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Kiểm toán & Lịch sử thay đổi ({(state.auditLogs || []).length})</span>
        </button>
      </div>

      {activeTab === 'users' && (
        <>

      <div className="space-y-3 md:hidden">
        {state.users.map((u) => {
          const isSelf = u.id === user.id;
          const isLastDirector = u.role === 'I' && investorDirectorCount <= 1;
          const canDelete = isAdmin && !isSelf && !isLastDirector;
          const isScopeFixed = u.role === 'I' || u.role === 'K';
          const isEditing = editingUserId === u.id;
          const isEditingInfo = editingInfoUserId === u.id;
          const isDefaultPwd = u.mustChangePassword || !u.passwordHash;

          return (
            <div
              key={`${u.id}-mobile`}
              className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {u.name}
                    {isSelf && (
                      <span className="ml-1.5 text-xs font-normal text-[#0b6b63] dark:text-[#3fb6a8]">
                        (Đang đăng nhập)
                      </span>
                    )}
                  </div>
                  {(u.department || u.phone) && (
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {[u.department, u.phone].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
                <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {ROLES[u.role]}
                </span>
              </div>

              <div className="space-y-1 text-xs">
                {u.email ? (
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                      {u.email}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        isDefaultPwd
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {isDefaultPwd ? 'Chưa đổi mật khẩu riêng' : 'Đã đổi MK riêng'}
                    </span>
                  </div>
                ) : (
                  <div className="text-red-600 dark:text-red-400">
                    Chưa có email (không thể đăng nhập)
                  </div>
                )}
                <div className="font-mono text-slate-600 dark:text-slate-300">
                  Dự án:{' '}
                  {u.role === 'I'
                    ? 'Tất cả'
                    : u.role === 'K'
                    ? 'Tất cả (chỉ tài chính)'
                    : u.pj.join(', ') || 'Chưa phân công'}
                </div>
              </div>

              {isAdmin && (
                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  {onUpdateUserByAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        isEditingInfo ? setEditingInfoUserId(null) : startEditUserInfo(u)
                      }
                      aria-label={`Sửa thông tin (di động) ${u.name}`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                    >
                      <Mail className="h-3 w-3" />
                      {isEditingInfo ? 'Đóng' : 'Sửa email/TT'}
                    </button>
                  )}
                  {onResetUserPassword && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = onResetUserPassword(u.id);
                        if (!res.ok) setErr(res.error);
                        else {
                          setErr(null);
                          setNotice(
                            `Đã đặt lại mật khẩu khởi tạo cho ${u.name}. Nhân sự phải đổi mật khẩu mới khi đăng nhập.`
                          );
                        }
                      }}
                      aria-label={`Đặt lại mật khẩu (di động) ${u.name}`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Đặt lại MK
                    </button>
                  )}
                  {!isScopeFixed && (
                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setEditingUserId(null) : startEditUserProjects(u)
                      }
                      aria-label={`Phân công dự án cho ${u.name} (di động)`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                    >
                      <Pencil className="h-3 w-3" />
                      {isEditing ? 'Đóng' : 'Phân công DA'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canDelete}
                    onClick={() => setUserToDelete(u)}
                    aria-label={`Xóa nhân sự (di động) ${u.name}`}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa
                  </button>
                </div>
              )}

              {isAdmin && isEditingInfo && (
                <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-[#10171d]">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Cập nhật hồ sơ & email cho {u.name}:
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <input
                      type="text"
                      value={editInfoName}
                      onChange={(e) => setEditInfoName(e.target.value)}
                      placeholder="Họ tên *"
                      aria-label={`Sửa họ tên (di động) ${u.name}`}
                      className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                    />
                    <input
                      type="email"
                      value={editInfoEmail}
                      onChange={(e) => setEditInfoEmail(e.target.value)}
                      placeholder="Email đăng nhập *"
                      aria-label={`Sửa email (di động) ${u.name}`}
                      className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                    />
                    <input
                      type="tel"
                      value={editInfoPhone}
                      onChange={(e) => setEditInfoPhone(e.target.value)}
                      placeholder="Số điện thoại"
                      aria-label={`Sửa số điện thoại (di động) ${u.name}`}
                      className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={editInfoDept}
                      onChange={(e) => setEditInfoDept(e.target.value)}
                      placeholder="Phòng ban / Đơn vị"
                      aria-label={`Sửa phòng ban (di động) ${u.name}`}
                      className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => saveEditUserInfo(u.id)}
                      className="min-h-[36px] rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                    >
                      Lưu thông tin
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingInfoUserId(null)}
                      className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}

              {isAdmin && isEditing && !isScopeFixed && (
                <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-[#10171d]">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Chọn các dự án {u.name} được tham gia:
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {state.projects.map((proj) => {
                      const checked = editingProjects.includes(proj.code);
                      return (
                        <label
                          key={`${proj.code}-m`}
                          className="flex min-h-[34px] cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-[#18222b]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEditingProjects((prev) =>
                                toggleProjectInList(prev, proj.code)
                              )
                            }
                            className="h-4 w-4 accent-[#0b6b63]"
                          />
                          <span className="font-mono font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                            {proj.code}
                          </span>
                          <span className="truncate text-slate-700 dark:text-slate-300">
                            {proj.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => saveEditUserProjects(u.id)}
                      className="min-h-[36px] rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                    >
                      Lưu phân công
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingUserId(null)}
                      className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
        <table className="w-full min-w-[780px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th className="px-4 py-3 font-medium">Họ tên</th>
              <th className="px-4 py-3 font-medium">Email đăng nhập</th>
              <th className="px-4 py-3 font-medium">Vai trò</th>
              <th className="px-4 py-3 font-medium">Dự án được truy cập</th>
              {isAdmin && <th className="px-4 py-3 text-right font-medium">Thao tác</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.users.map((u) => {
              const isSelf = u.id === user.id;
              const isLastDirector = u.role === 'I' && investorDirectorCount <= 1;
              const canDelete = isAdmin && !isSelf && !isLastDirector;
              const isScopeFixed = u.role === 'I' || u.role === 'K';
              const isEditing = editingUserId === u.id;
              const isEditingInfo = editingInfoUserId === u.id;
              const isDefaultPwd = u.mustChangePassword || !u.passwordHash;

              return (
                <React.Fragment key={u.id}>
                  <tr>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      <div>
                        {u.name}
                        {isSelf && (
                          <span className="ml-2 text-xs font-normal text-[#0b6b63] dark:text-[#3fb6a8]">
                            (Đang đăng nhập)
                          </span>
                        )}
                      </div>
                      {(u.department || u.phone) && (
                        <div className="mt-0.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                          {[u.department, u.phone].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {u.email ? (
                        <div className="space-y-0.5">
                          <div className="font-mono text-xs text-slate-800 dark:text-slate-200">
                            {u.email}
                          </div>
                          <div
                            className={`text-[11px] font-medium ${
                              isDefaultPwd
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isDefaultPwd
                              ? 'Chưa đổi mật khẩu riêng'
                              : 'Đã đổi mật khẩu riêng'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-red-600 dark:text-red-400">
                          Chưa có email (không thể đăng nhập)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {ROLES[u.role]}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {u.role === 'I'
                        ? 'Tất cả'
                        : u.role === 'K'
                        ? 'Tất cả (chỉ tài chính)'
                        : u.pj.join(', ') || 'Chưa phân công'}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {onUpdateUserByAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                isEditingInfo
                                  ? setEditingInfoUserId(null)
                                  : startEditUserInfo(u)
                              }
                              aria-label={`Sửa thông tin ${u.name}`}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Mail className="h-3 w-3" />
                              {isEditingInfo ? 'Đóng' : 'Sửa email/TT'}
                            </button>
                          )}
                          {onResetUserPassword && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = onResetUserPassword(u.id);
                                if (!res.ok) setErr(res.error);
                                else {
                                  setErr(null);
                                  setNotice(
                                    `Đã đặt lại mật khẩu khởi tạo cho ${u.name}. Nhân sự phải đổi mật khẩu mới khi đăng nhập.`
                                  );
                                }
                              }}
                              aria-label={`Đặt lại mật khẩu ${u.name}`}
                              title="Đặt lại về mật khẩu khởi tạo và bắt buộc đổi ở lần đăng nhập kế tiếp"
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Đặt lại MK
                            </button>
                          )}
                          {!isScopeFixed && (
                            <button
                              type="button"
                              onClick={() =>
                                isEditing
                                  ? setEditingUserId(null)
                                  : startEditUserProjects(u)
                              }
                              aria-label={`Phân công dự án cho ${u.name}`}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3 w-3" />
                              {isEditing ? 'Đóng' : 'Phân công DA'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() => setUserToDelete(u)}
                            aria-label={`Xóa nhân sự ${u.name}`}
                            title={
                              isSelf
                                ? 'Không thể xóa tài khoản đang đăng nhập'
                                : isLastDirector
                                ? 'Phải giữ ít nhất một Giám đốc đầu tư'
                                : `Xóa nhân sự ${u.name}`
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>

                  {isAdmin && isEditingInfo && (
                    <tr className="bg-slate-50/70 dark:bg-[#10171d]/60">
                      <td colSpan={5} className="px-4 py-3">
                        <div className="space-y-3">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Cập nhật hồ sơ & email đăng nhập cho {u.name}:
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                            <input
                              type="text"
                              value={editInfoName}
                              onChange={(e) => setEditInfoName(e.target.value)}
                              placeholder="Họ tên *"
                              aria-label={`Sửa họ tên ${u.name}`}
                              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                            />
                            <input
                              type="email"
                              value={editInfoEmail}
                              onChange={(e) => setEditInfoEmail(e.target.value)}
                              placeholder="Email đăng nhập *"
                              aria-label={`Sửa email ${u.name}`}
                              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                            />
                            <input
                              type="tel"
                              value={editInfoPhone}
                              onChange={(e) => setEditInfoPhone(e.target.value)}
                              placeholder="Số điện thoại"
                              aria-label={`Sửa số điện thoại ${u.name}`}
                              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                            />
                            <input
                              type="text"
                              value={editInfoDept}
                              onChange={(e) => setEditInfoDept(e.target.value)}
                              placeholder="Phòng ban / Đơn vị"
                              aria-label={`Sửa phòng ban ${u.name}`}
                              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => saveEditUserInfo(u.id)}
                              className="min-h-[36px] rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                            >
                              Lưu thông tin
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingInfoUserId(null)}
                              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}

                  {isAdmin && isEditing && !isScopeFixed && (
                    <tr className="bg-slate-50/70 dark:bg-[#10171d]/60">
                      <td colSpan={5} className="px-4 py-3">
                        <div className="space-y-2.5">
                          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Chọn các dự án {u.name} được tham gia:
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                            {state.projects.map((proj) => {
                              const checked = editingProjects.includes(proj.code);
                              return (
                                <label
                                  key={proj.code}
                                  className="flex min-h-[34px] cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-[#18222b]"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setEditingProjects((prev) =>
                                        toggleProjectInList(prev, proj.code)
                                      )
                                    }
                                    className="h-4 w-4 accent-[#0b6b63]"
                                  />
                                  <span className="font-mono font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                                    {proj.code}
                                  </span>
                                  <span className="truncate text-slate-700 dark:text-slate-300">
                                    {proj.name}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => saveEditUserProjects(u.id)}
                              className="min-h-[36px] rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                            >
                              Lưu phân công
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {isAdmin ? (
        <form
          onSubmit={handleAdd}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <UserPlus className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <span>Thêm nhân sự mới tham gia dự án</span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              placeholder="Họ tên *"
              aria-label="Họ tên người dùng mới"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <input
              type="email"
              required
              placeholder="Email đăng nhập *"
              aria-label="Email người dùng mới"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <input
              type="text"
              placeholder="Phòng ban / Đơn vị (tùy chọn)"
              aria-label="Phòng ban người dùng mới"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <select
                aria-label="Vai trò"
                value={role}
                onChange={(e) => setRole(e.target.value as RoleCode)}
                className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
              >
                {(Object.keys(ROLES) as RoleCode[]).map((k) => (
                  <option key={k} value={k}>
                    {ROLES[k]}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
              >
                <UserPlus className="h-4 w-4" />
                Thêm
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <KeyRound className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <span>
              Nhân sự mới sử dụng mật khẩu khởi tạo và bắt buộc đổi sang mật khẩu cá nhân ở lần đăng nhập đầu tiên (chỉ nhân sự có email mới đăng nhập được vào phần mềm).
            </span>
          </div>

          {role === 'I' || role === 'K' ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Vai trò {ROLES[role]} mặc định xem toàn bộ danh mục dự án trong hệ thống.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Chọn dự án tham gia ({selectedProjects.length}/{state.projects.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedProjects(state.projects.map((p) => p.code))}
                    className="font-medium text-[#0b6b63] hover:underline dark:text-[#3fb6a8]"
                  >
                    Chọn tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProjects([])}
                    className="font-medium text-slate-500 hover:underline dark:text-slate-400"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {state.projects.map((proj) => {
                  const checked = selectedProjects.includes(proj.code);
                  return (
                    <label
                      key={proj.code}
                      className={`flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                        checked
                          ? 'border-[#0b6b63] bg-[#e6f1ef]/70 text-slate-900 dark:border-[#3fb6a8] dark:bg-[#17302f]/60 dark:text-slate-100'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedProjects((prev) =>
                            toggleProjectInList(prev, proj.code)
                          )
                        }
                        className="h-4 w-4 accent-[#0b6b63]"
                      />
                      <span className="font-mono font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                        {proj.code}
                      </span>
                      <span className="truncate">{proj.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {notice && (
            <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {notice}
            </p>
          )}
          {err && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {err}
            </p>
          )}
        </form>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Chỉ Giám đốc đầu tư mới có quyền tạo, phân công hoặc xóa nhân sự tham gia dự án.
        </p>
      )}

      <div className="space-y-2 md:hidden">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Ma trận quyền theo vai trò
        </h3>
        <div className="grid grid-cols-1 gap-2">
          {[
            {
              role: 'Kỹ sư',
              perms: ['Lập hồ sơ, nhật ký', 'Cập nhật tiến độ'],
            },
            {
              role: 'Giám sát',
              perms: ['Kiểm tra, xác nhận nhật ký'],
            },
            {
              role: 'GĐ dự án',
              perms: ['Cập nhật tiến độ', 'Sửa số liệu tài chính', 'Phê duyệt cuối'],
            },
            {
              role: 'Kế toán',
              perms: ['Xem toàn bộ dự án', 'Sửa số liệu tài chính', 'Phê duyệt cuối'],
            },
            {
              role: 'GĐ đầu tư',
              perms: [
                'Xem toàn bộ dự án',
                'Tạo dự án mới',
                'Tạo & xóa nhân sự tham gia dự án',
                'Cập nhật tiến độ',
                'Sửa số liệu tài chính',
                'Phê duyệt cuối',
              ],
            },
          ].map((item) => (
            <div
              key={item.role}
              className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#18222b]"
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {item.role}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {item.perms.map((perm) => (
                  <span
                    key={perm}
                    className="rounded bg-[#e6f1ef] px-2 py-0.5 text-[11px] font-medium text-[#0b6b63] dark:bg-[#17302f] dark:text-[#3fb6a8]"
                  >
                    ✓ {perm}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
        <table className="w-full min-w-[600px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th className="px-4 py-3 font-medium">Quyền</th>
              <th className="px-4 py-3 font-medium">Kỹ sư</th>
              <th className="px-4 py-3 font-medium">Giám sát</th>
              <th className="px-4 py-3 font-medium">GĐ dự án</th>
              <th className="px-4 py-3 font-medium">Kế toán</th>
              <th className="px-4 py-3 font-medium">GĐ đầu tư</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {[
              ['Xem toàn bộ dự án', '', '', '', '✓', '✓'],
              ['Tạo dự án mới', '', '', '', '', '✓'],
              ['Tạo & xóa nhân sự tham gia dự án', '', '', '', '', '✓'],
              ['Lập hồ sơ, nhật ký', '✓', '', '', '', ''],
              ['Kiểm tra, xác nhận nhật ký', '', '✓', '', '', ''],
              ['Cập nhật tiến độ', '✓', '', '✓', '', '✓'],
              ['Sửa số liệu tài chính', '', '', '✓', '✓', '✓'],
              ['Phê duyệt cuối', '', '', '✓', '✓', '✓'],
            ].map((row) => (
              <tr key={row[0]}>
                {row.map((cell, idx) => (
                  <td
                    key={idx}
                    className={`px-4 py-2.5 ${
                      idx === 0
                        ? 'font-medium text-slate-900 dark:text-slate-100'
                        : 'font-semibold text-[#0b6b63] dark:text-[#3fb6a8]'
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button
        type="button"
        onClick={() => setConfirmReset(true)}
        className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
      >
        Đặt lại dữ liệu mẫu
      </button>
        </>
      )}

      {/* Tab: Nhật ký truy cập (Access Logs) */}
      {activeTab === 'access_logs' && (
        <div className="space-y-4">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#18222b]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tổng lượt truy cập</div>
              <div className="mt-1 text-xl font-bold text-slate-800 dark:text-slate-100">
                {(state.accessLogs || []).length}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/40 dark:bg-emerald-950/20">
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Đăng nhập thành công</div>
              <div className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-300">
                {(state.accessLogs || []).filter((l) => l.action === 'login_success').length}
              </div>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/50 p-3.5 dark:border-red-900/40 dark:bg-red-950/20">
              <div className="text-[11px] font-medium text-red-700 dark:text-red-400">Đăng nhập thất bại</div>
              <div className="mt-1 text-xl font-bold text-red-700 dark:text-red-300">
                {(state.accessLogs || []).filter((l) => l.action === 'login_failed').length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-900/30">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Đăng xuất hệ thống</div>
              <div className="mt-1 text-xl font-bold text-slate-700 dark:text-slate-300">
                {(state.accessLogs || []).filter((l) => l.action === 'logout').length}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm theo email, tên nhân sự, thiết bị..."
                value={accessSearch}
                onChange={(e) => setAccessSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-[#0b6b63] focus:outline-none dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-100 dark:placeholder-slate-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-slate-400" />
              <select
                aria-label="Lọc theo trạng thái đăng nhập"
                value={accessFilterAction}
                onChange={(e) => setAccessFilterAction(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#0b6b63] focus:outline-none dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-200"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="login_success">Đăng nhập thành công</option>
                <option value="login_failed">Đăng nhập thất bại</option>
                <option value="logout">Đăng xuất</option>
              </select>
            </div>
          </div>

          {/* Access Logs Mobile Cards */}
          <div className="space-y-2.5 md:hidden">
            {filteredAccessLogs.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-500">
                Không có bản ghi nhật ký truy cập nào phù hợp với bộ lọc.
              </div>
            ) : (
              filteredAccessLogs.map((log) => {
                const isSuccess = log.action === 'login_success';
                const isFail = log.action === 'login_failed';
                return (
                  <div key={`${log.id}-mob`} className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-[#18222b]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{formatViDateTime(log.timestamp)}</span>
                      {isSuccess ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> Thành công
                        </span>
                      ) : isFail ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                          <XCircle className="h-3 w-3" /> Thất bại
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <LogOut className="h-3 w-3" /> Đăng xuất
                        </span>
                      )}
                    </div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{log.userName || log.userEmail}</div>
                    <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {log.userEmail}{log.role ? ` • ${ROLES[log.role]}` : ''}
                    </div>
                    {(log.note || log.userAgent) && (
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{log.note || log.userAgent}</div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Access Logs Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                  <th className="px-4 py-3 font-semibold">Tài khoản / Email</th>
                  <th className="px-4 py-3 font-semibold">Nhân sự</th>
                  <th className="px-4 py-3 font-semibold">Vai trò</th>
                  <th className="px-4 py-3 font-semibold">Hành động</th>
                  <th className="px-4 py-3 font-semibold">Thông tin thiết bị / Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredAccessLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">
                      Không có bản ghi nhật ký truy cập nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredAccessLogs.map((log) => {
                    const isSuccess = log.action === 'login_success';
                    const isFail = log.action === 'login_failed';
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {formatViDateTime(log.timestamp)}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                          {log.userEmail}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {log.userName || '-'}
                        </td>
                        <td className="px-4 py-2.5">
                          {log.role ? (
                            <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {ROLES[log.role]}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {isSuccess && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Thành công
                            </span>
                          )}
                          {isFail && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                              <XCircle className="h-3.5 w-3.5" /> Thất bại
                            </span>
                          )}
                          {!isSuccess && !isFail && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              <LogOut className="h-3.5 w-3.5" /> Đăng xuất
                            </span>
                          )}
                        </td>
                        <td className="max-w-xs truncate px-4 py-2.5 text-slate-500 dark:text-slate-400" title={log.note || log.userAgent || ''}>
                          {log.note || log.userAgent || '-'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Kiểm toán & Lịch sử thay đổi (Audit Logs) */}
      {activeTab === 'audit_logs' && (
        <div className="space-y-4">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#18222b]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tổng lượt kiểm toán</div>
              <div className="mt-1 text-xl font-bold text-slate-800 dark:text-slate-100">
                {(state.auditLogs || []).length}
              </div>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 dark:border-blue-900/40 dark:bg-blue-950/20">
              <div className="text-[11px] font-medium text-blue-700 dark:text-blue-400">Thay đổi phân quyền</div>
              <div className="mt-1 text-xl font-bold text-blue-700 dark:text-blue-300">
                {(state.auditLogs || []).filter((l) => l.entityType === 'permission').length}
              </div>
            </div>
            <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-3.5 dark:border-purple-900/40 dark:bg-purple-950/20">
              <div className="text-[11px] font-medium text-purple-700 dark:text-purple-400">Quản lý nhân sự</div>
              <div className="mt-1 text-xl font-bold text-purple-700 dark:text-purple-300">
                {(state.auditLogs || []).filter((l) => l.entityType === 'user').length}
              </div>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 dark:border-teal-900/40 dark:bg-teal-950/20">
              <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400">Gắn với mã dự án</div>
              <div className="mt-1 text-xl font-bold text-teal-700 dark:text-teal-300">
                {(state.auditLogs || []).filter((l) => !!l.projectCode).length}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm theo nội dung thay đổi, người thực hiện, mã dự án..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-[#0b6b63] focus:outline-none dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-100 dark:placeholder-slate-500"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Lọc theo phân hệ kiểm toán"
                value={auditFilterEntity}
                onChange={(e) => setAuditFilterEntity(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#0b6b63] focus:outline-none dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-200"
              >
                <option value="all">Tất cả phân hệ</option>
                <option value="permission">Phân quyền</option>
                <option value="user">Người dùng & Tài khoản</option>
                <option value="project">Dự án</option>
                <option value="task">Tiến độ & Công việc</option>
                <option value="contract">Hợp đồng</option>
                <option value="legal">Hồ sơ pháp lý</option>
                <option value="cost">Chi phí & Ngân sách</option>
                <option value="form">Biên bản nghiệm thu</option>
              </select>

              <select
                aria-label="Lọc theo dự án"
                value={auditFilterProject}
                onChange={(e) => setAuditFilterProject(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#0b6b63] focus:outline-none dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-200"
              >
                <option value="all">Tất cả dự án</option>
                {state.projects.map((pj) => (
                  <option key={pj.code} value={pj.code}>
                    {pj.code} - {pj.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Audit Logs Mobile Cards */}
          <div className="space-y-2.5 md:hidden">
            {filteredAuditLogs.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-500">
                Chưa có bản ghi lịch sử kiểm toán nào phù hợp với bộ lọc.
              </div>
            ) : (
              filteredAuditLogs.map((log) => (
                <div key={`${log.id}-mob`} className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-[#18222b]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{formatViDateTime(log.timestamp)}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {log.entityType}:{log.action}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {log.performedByName} {log.performedByRole ? `(${ROLES[log.performedByRole]})` : ''}
                    </span>
                    {log.projectCode && (
                      <span className="font-mono text-[11px] font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">{log.projectCode}</span>
                    )}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{log.description}</div>
                </div>
              ))
            )}
          </div>

          {/* Audit Logs Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                  <th className="px-4 py-3 font-semibold">Người thực hiện</th>
                  <th className="px-4 py-3 font-semibold">Phân hệ / Thao tác</th>
                  <th className="px-4 py-3 font-semibold">Dự án</th>
                  <th className="px-4 py-3 font-semibold">Nội dung thay đổi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">
                      Chưa có bản ghi lịch sử kiểm toán nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((log) => {
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {formatViDateTime(log.timestamp)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {log.performedByName}
                          </div>
                          {log.performedByRole && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {ROLES[log.performedByRole]}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {log.entityType} : {log.action}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {log.projectCode ? (
                            <span className="inline-block font-mono text-xs font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                              {log.projectCode}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Toàn hệ thống</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {log.description}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!userToDelete}
        destructive
        title={`Xóa nhân sự "${userToDelete?.name || ''}"?`}
        description="Tài khoản nhân sự sẽ bị xóa vĩnh viễn khỏi danh sách và gỡ quyền truy cập khỏi các dự án đang tham gia."
        confirmLabel="Xóa nhân sự"
        onCancel={() => setUserToDelete(null)}
        onConfirm={() => {
          if (userToDelete) {
            const res = onDeleteUser(userToDelete.id);
            if (!res.ok) setErr(res.error);
          }
          setUserToDelete(null);
        }}
      />

      <ConfirmModal
        open={confirmReset}
        destructive
        title="Đặt lại toàn bộ dữ liệu mẫu?"
        description="Các thay đổi cục bộ chưa sao lưu trên Google Drive sẽ bị ghi đè bằng bộ dữ liệu mẫu ban đầu."
        confirmLabel="Đặt lại dữ liệu"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          onResetSeed();
        }}
      />
    </div>
  );
};
