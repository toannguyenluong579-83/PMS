import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AppUser, ROLES } from '../core/pmsData';

export type AccountModalTab = 'profile' | 'password';

interface AccountModalProps {
  open: boolean;
  initialTab?: AccountModalTab;
  requirePasswordChange?: boolean;
  user: AppUser;
  onUpdateProfile: (patch: {
    name: string;
    phone?: string;
    department?: string;
  }) => { ok: true } | { ok: false; error: string };
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onLogout: () => void;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  initialTab = 'profile',
  requirePasswordChange = false,
  user,
  onUpdateProfile,
  onChangePassword,
  onLogout,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<AccountModalTab>(
    requirePasswordChange ? 'password' : initialTab
  );
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [department, setDepartment] = useState(user.department || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(requirePasswordChange ? 'password' : initialTab);
      setName(user.name);
      setPhone(user.phone || '');
      setDepartment(user.department || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
      setNotice(null);
    }
  }, [open, initialTab, requirePasswordChange, user.id, user.name, user.phone, user.department]);

  if (!open) return null;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = onUpdateProfile({ name, phone, department });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Đã cập nhật thông tin cá nhân.');
  };

  const handleSubmitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await onChangePassword(currentPassword, newPassword, confirmPassword);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Đã đổi mật khẩu đăng nhập thành công.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Thông tin tài khoản cá nhân"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#18222b]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-700">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
              Tài khoản của tôi
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {user.email || 'Chưa gắn email'} · {ROLES[user.role]}
            </p>
          </div>
          {!requirePasswordChange && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ tài khoản"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex border-b border-slate-200 bg-slate-50/70 px-5 pt-2 dark:border-slate-800 dark:bg-[#10171d]/60">
          {!requirePasswordChange && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('profile');
                setError(null);
                setNotice(null);
              }}
              className={`flex min-h-[40px] items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
                activeTab === 'profile'
                  ? 'border-[#0b6b63] text-[#0b6b63] dark:border-[#3fb6a8] dark:text-[#3fb6a8]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <UserIcon className="h-3.5 w-3.5" />
              Thông tin cá nhân
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveTab('password');
              setError(null);
              setNotice(null);
            }}
            className={`flex min-h-[40px] items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
              activeTab === 'password'
                ? 'border-[#0b6b63] text-[#0b6b63] dark:border-[#3fb6a8] dark:text-[#3fb6a8]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Đổi mật khẩu
            {(user.mustChangePassword || !user.passwordHash) && (
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {(requirePasswordChange || user.mustChangePassword || !user.passwordHash) && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {requirePasswordChange
                  ? 'Bắt buộc thiết lập mật khẩu cá nhân mới (khác mật khẩu khởi tạo) trước khi tiếp tục sử dụng hệ thống.'
                  : 'Tài khoản đang sử dụng mật khẩu mặc định. Bạn nên đổi mật khẩu mới để tăng cường bảo mật.'}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {activeTab === 'profile' ? (
            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-700 dark:bg-[#10171d]">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Mail className="h-3 w-3" />
                    Email đăng nhập
                  </div>
                  <div className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {user.email || '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-700 dark:bg-[#10171d]">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <ShieldCheck className="h-3 w-3" />
                    Vai trò & phạm vi
                  </div>
                  <div className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {ROLES[user.role]} ·{' '}
                    {user.role === 'I' || user.role === 'K'
                      ? 'Toàn bộ dự án'
                      : user.pj.join(', ') || 'Chưa phân công'}
                  </div>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Họ và tên *
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-label="Họ và tên cá nhân"
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Phone className="h-3 w-3" />
                    Số điện thoại
                  </span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="vd: 0901 234 567"
                    aria-label="Số điện thoại cá nhân"
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Building2 className="h-3 w-3" />
                    Phòng ban / Đơn vị
                  </span>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="vd: Ban QLDA / Khối Kỹ thuật"
                    aria-label="Phòng ban công tác"
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                  />
                </label>
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-[#0b6b63] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                >
                  Lưu thông tin cá nhân
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmitPassword} className="space-y-3.5">
              <label className="block space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mật khẩu hiện tại *
                </span>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  aria-label="Mật khẩu hiện tại"
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                />
              </label>

              <label className="block space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mật khẩu mới * (tối thiểu 6 ký tự)
                </span>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  aria-label="Mật khẩu mới"
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                />
              </label>

              <label className="block space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Xác nhận mật khẩu mới *
                </span>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  aria-label="Xác nhận mật khẩu mới"
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                />
              </label>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] rounded-xl bg-[#0b6b63] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#095952] disabled:opacity-60 dark:bg-[#3fb6a8] dark:text-slate-950"
                >
                  {busy ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-700 dark:bg-[#10171d]">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-900/60 dark:bg-[#18222b] dark:text-red-400 dark:hover:bg-red-950/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất
          </button>
          {!requirePasswordChange && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Đóng
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
