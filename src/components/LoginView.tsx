import React, { useState } from 'react';
import {
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AppUser } from '../core/pmsData';

interface LoginViewProps {
  users: AppUser[];
  isOnline: boolean;
  syncBusy?: boolean;
  onRefreshUsers?: () => void;
  onLogin: (
    email: string,
    password: string,
    rememberDevice: boolean
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export const LoginView: React.FC<LoginViewProps> = ({
  users,
  isOnline,
  syncBusy = false,
  onRefreshUsers,
  onLogin,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authorizedCount = users.filter(
    (u) => typeof u.email === 'string' && u.email.trim().length > 0
  ).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await onLogin(email, password, rememberDevice);
      if (!res.ok) {
        setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#eef0ed] px-4 py-8 text-[#1d2733] dark:bg-[#10171d] dark:text-[#e6ebef]">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8 dark:border-slate-800 dark:bg-[#18222b]">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0b6b63] text-white shadow-xs dark:bg-[#3fb6a8] dark:text-slate-950">
              <Building2 className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-slate-100">
                PMS · Quản trị dự án đầu tư
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Đăng nhập bằng email nhân sự được Giám đốc đầu tư cấp quyền
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Email đăng nhập
              </span>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  autoComplete="username"
                  autoFocus
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vd: hoanganh@pms.vn"
                  aria-label="Email đăng nhập"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 transition focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Mật khẩu
              </span>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu cá nhân"
                  aria-label="Mật khẩu đăng nhập"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-11 pl-9 text-sm text-slate-900 transition focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute top-1/2 right-1.5 flex min-h-[36px] min-w-[36px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0b6b63]"
              />
              <span>Ghi nhớ phiên đăng nhập trên thiết bị này</span>
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0b6b63] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#095952] disabled:opacity-60 dark:bg-[#3fb6a8] dark:text-slate-950 dark:hover:bg-[#35a195]"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}
            </button>
          </form>

          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:bg-[#10171d] dark:text-slate-300">
              <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
              <div className="space-y-1">
                <p>
                  Sử dụng <span className="font-semibold">email và mật khẩu</span> được{' '}
                  <span className="font-semibold">Giám đốc đầu tư</span> cấp để đăng nhập ({authorizedCount} tài khoản đã kích hoạt).
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tài khoản mới khởi tạo sẽ được yêu cầu thiết lập mật khẩu cá nhân riêng ở lần đăng nhập đầu tiên.
                </p>
              </div>
            </div>

            {onRefreshUsers && isOnline && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={onRefreshUsers}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                  Đồng bộ danh sách
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
