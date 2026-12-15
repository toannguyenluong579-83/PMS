import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderCode,
  Globe,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { RoleCode } from '../core/pmsData';
import { EncryptedEnvelope } from '../core/cryptoVault';
import {
  buildMobilePairingUrl,
  generateCustomRoomPassphrase,
  isLoopbackHost,
  normalizeRemoteBaseUrl,
} from '../core/remotePairing';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ChannelStorageStats } from '../services/blobVault';
import { DriveBackupFile } from '../services/googleDriveSync';
import { OutboxMutation } from '../services/offlineVaultDb';
import { getSessionAuthHeaders } from '../services/pmsSession';
import { ConfirmModal } from './ConfirmModal';

interface SyncDriveViewProps {
  isOnline: boolean;
  userRole?: RoleCode;
  storageStats?: ChannelStorageStats | null;
  simulatedOffline: boolean;
  onToggleSimulatedOffline: () => void;
  deviceId: string;
  deviceName: string;
  revision: number;
  lastSyncedAt: string | null;
  sseConnected: boolean;
  syncBusy?: boolean;
  onSyncRelayNow?: () => Promise<void>;
  outbox: OutboxMutation[];
  e2eeLocked: boolean;
  activePassphrase: string;
  passphraseHint: string;
  rememberPassphrase: boolean;
  onToggleRememberPassphrase: (remember: boolean) => Promise<void>;
  remoteRelayUrl: string;
  serverAppUrl: string;
  onUpdateRemoteRelayUrl: (url: string) => Promise<void>;
  onChangePassphrase: (newPassphrase: string) => Promise<void>;
  onLockVault: () => void;
  onUnlockVault: (passphrase: string) => Promise<boolean>;
  googleUser: User | null;
  hasDriveToken: boolean;
  driveBackups: DriveBackupFile[];
  driveBusy: boolean;
  driveMessage: string | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSyncDriveNow: () => Promise<void>;
  onCreateDriveBackup: (label: string) => Promise<void>;
  onRestoreDriveBackup: (file: DriveBackupFile) => Promise<void>;
  onDeleteDriveBackup: (file: DriveBackupFile) => Promise<void>;
  onExportLocalEncrypted: () => Promise<void>;
  onImportLocalEncrypted: (envelope: EncryptedEnvelope) => Promise<void>;
}

export const SyncDriveView: React.FC<SyncDriveViewProps> = ({
  isOnline,
  userRole,
  storageStats,
  simulatedOffline,
  onToggleSimulatedOffline,
  deviceId,
  deviceName,
  revision,
  lastSyncedAt,
  sseConnected,
  syncBusy = false,
  onSyncRelayNow,
  outbox,
  e2eeLocked,
  activePassphrase,
  passphraseHint,
  rememberPassphrase,
  onToggleRememberPassphrase,
  remoteRelayUrl,
  serverAppUrl,
  onUpdateRemoteRelayUrl,
  onChangePassphrase,
  onLockVault,
  onUnlockVault,
  googleUser,
  hasDriveToken,
  driveBackups,
  driveBusy,
  driveMessage,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncDriveNow,
  onCreateDriveBackup,
  onRestoreDriveBackup,
  onDeleteDriveBackup,
  onExportLocalEncrypted,
  onImportLocalEncrypted,
}) => {
  const [newKeyInput, setNewKeyInput] = useState('');
  const [unlockInput, setUnlockInput] = useState('');
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [backupLabel, setBackupLabel] = useState('BanSaoLuu');
  const [confirmState, setConfirmState] = useState<{
    type: 'restore' | 'delete' | 'create-backup';
    file?: DriveBackupFile;
  } | null>(null);

  const [remoteUrlInput, setRemoteUrlInput] = useState(remoteRelayUrl || '');
  const [remoteCheckStatus, setRemoteCheckStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [checkingRemote, setCheckingRemote] = useState(false);
  const [includeKeyInQr, setIncludeKeyInQr] = useState(true);
  const [showActiveKey, setShowActiveKey] = useState(false);
  const [qrSvg, setQrSvg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCloudUrl, setCopiedCloudUrl] = useState(false);
  const [exportingSource, setExportingSource] = useState(false);
  const [sourceExportStatus, setSourceExportStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const importFileRef = useRef<HTMLInputElement>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    setRemoteUrlInput(remoteRelayUrl || '');
  }, [remoteRelayUrl]);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const isCurrentLoopback = isLoopbackHost(currentOrigin);
  const effectiveCloudAccessUrl =
    normalizeRemoteBaseUrl(remoteRelayUrl) ||
    normalizeRemoteBaseUrl(serverAppUrl) ||
    (!isCurrentLoopback ? normalizeRemoteBaseUrl(currentOrigin) : '');

  const effectivePairingBase = useMemo(() => {
    return (
      normalizeRemoteBaseUrl(remoteRelayUrl) ||
      normalizeRemoteBaseUrl(serverAppUrl) ||
      normalizeRemoteBaseUrl(currentOrigin)
    );
  }, [remoteRelayUrl, serverAppUrl, currentOrigin]);

  const pairingUrl = useMemo(() => {
    return buildMobilePairingUrl({
      baseUrl: effectivePairingBase,
      passphrase: activePassphrase,
      includePassphrase: includeKeyInQr,
      remoteRelayUrl: normalizeRemoteBaseUrl(remoteRelayUrl) || undefined,
    });
  }, [effectivePairingBase, activePassphrase, includeKeyInQr, remoteRelayUrl]);

  useEffect(() => {
    let active = true;
    if (!pairingUrl) {
      setQrSvg('');
      return;
    }
    QRCode.toString(pairingUrl, {
      type: 'svg',
      margin: 1,
      width: 176,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [pairingUrl]);

  const handleSaveAndTestRemoteUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = remoteUrlInput.trim();
    if (!raw) {
      await onUpdateRemoteRelayUrl('');
      setRemoteCheckStatus({
        ok: true,
        message: 'Đã chuyển về chế độ đồng bộ trực tiếp theo địa chỉ trình duyệt hiện tại.',
      });
      return;
    }
    const normalized = normalizeRemoteBaseUrl(raw);
    if (!normalized) {
      setRemoteCheckStatus({
        ok: false,
        message: 'Địa chỉ Web không hợp lệ. Vui lòng nhập đầy đủ http://... hoặc https://...',
      });
      return;
    }
    setCheckingRemote(true);
    setRemoteCheckStatus(null);
    try {
      const res = await fetch(`${normalized}/api/health`);
      const contentType = res.headers.get('content-type') || '';
      if (res.redirected || !contentType.includes('application/json')) {
        setRemoteCheckStatus({
          ok: false,
          message:
            normalized !== currentOrigin
              ? 'Link Cloud Preview yêu cầu mở trực tiếp trên trình duyệt đã đăng nhập Google (không gọi chéo từ localhost). Hãy dùng link Cloud Web ở khung trên cho cả PC và Điện thoại.'
              : 'Phiên truy cập Cloud Web đã hết hạn. Vui lòng tải lại trang để làm mới phiên.',
        });
        return;
      }
      if (!res.ok) {
        setRemoteCheckStatus({
          ok: false,
          message: `Máy chủ phản hồi mã lỗi ${res.status}. Kiểm tra lại đường dẫn Cloud URL.`,
        });
        return;
      }
      const data = (await res.json()) as { ok?: boolean; status?: string };
      if (data?.ok !== true && data?.status !== 'ok') {
        setRemoteCheckStatus({
          ok: false,
          message: 'Địa chỉ này không phải máy chủ đồng bộ PMS hợp lệ.',
        });
        return;
      }
      await onUpdateRemoteRelayUrl(normalized);
      setRemoteUrlInput(normalized);
      setRemoteCheckStatus({
        ok: true,
        message: `Kết nối thành công tới ${normalized} · Máy tính và điện thoại đã sẵn sàng đồng bộ từ xa.`,
      });
    } catch {
      setRemoteCheckStatus({
        ok: false,
        message:
          normalized !== currentOrigin && normalized.includes('.run.app')
            ? 'Không thể gọi chéo từ localhost tới Cloud Preview có bảo vệ đăng nhập Google. Hãy mở trực tiếp link Cloud Web ở khung trên trên cả Máy tính và Điện thoại.'
            : `Không kết nối được tới ${normalized}. Kiểm tra mạng hoặc đảm bảo máy chủ Cloud đang hoạt động.`,
      });
    } finally {
      setCheckingRemote(false);
    }
  };

  const handleCopyCloudAccessUrl = async () => {
    if (!effectiveCloudAccessUrl) return;
    try {
      await navigator.clipboard.writeText(effectiveCloudAccessUrl);
      setCopiedCloudUrl(true);
      setTimeout(() => setCopiedCloudUrl(false), 2500);
    } catch {
      setRemoteCheckStatus({
        ok: true,
        message: `Link truy cập Cloud Web: ${effectiveCloudAccessUrl}`,
      });
    }
  };

  const handleGenerateRoomPassphrase = async () => {
    const generated = generateCustomRoomPassphrase();
    await onToggleRememberPassphrase(true);
    await onChangePassphrase(generated);
    setIncludeKeyInQr(true);
    setShowActiveKey(true);
    setKeyStatus(
      `Đã tạo mã phòng đồng bộ riêng "${generated}". Quét mã QR hoặc gửi liên kết ghép nối cho điện thoại.`
    );
  };

  const handleCopyPairingLink = async () => {
    if (!pairingUrl) return;
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setKeyStatus(`Liên kết ghép nối: ${pairingUrl}`);
    }
  };

  const handleDownloadSourceZip = async () => {
    setExportingSource(true);
    setSourceExportStatus(null);
    try {
      const targetBase = normalizeRemoteBaseUrl(remoteRelayUrl);
      const url = targetBase ? `${targetBase}/api/export-source-zip` : '/api/export-source-zip';
      const res = await fetch(url, {
        headers: {
          ...getSessionAuthHeaders(),
        },
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        setSourceExportStatus({
          ok: false,
          message: errData?.error || `Không xuất được mã nguồn (HTTP ${res.status}).`,
        });
        return;
      }
      const fileCount = res.headers.get('X-PMS-Archive-Files');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = 'pms-du-an-vscode.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      setSourceExportStatus({
        ok: true,
        message: `Đã tải gói mã nguồn pms-du-an-vscode.zip${
          fileCount ? ` (${fileCount} tệp)` : ''
        }. Giải nén và mở thư mục bằng VS Code để chạy cục bộ.`,
      });
    } catch {
      setSourceExportStatus({
        ok: false,
        message: 'Không thể kết nối máy chủ để xuất tệp .zip. Kiểm tra lại kết nối mạng.',
      });
    } finally {
      setExportingSource(false);
    }
  };

  const handleUpdateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newKeyInput.trim().length < 4) {
      setKeyStatus('Mật khẩu mã hóa đầu cuối cần tối thiểu 4 ký tự.');
      return;
    }
    await onChangePassphrase(newKeyInput.trim());
    setNewKeyInput('');
    setKeyStatus('Đã cập nhật khóa AES-256-GCM và mã hóa lại toàn bộ kho ngoại tuyến.');
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onUnlockVault(unlockInput.trim());
    if (ok) {
      setUnlockInput('');
      setKeyStatus('Đã mở khóa kho dữ liệu mã hóa đầu cuối.');
    } else {
      setKeyStatus('Mật khẩu mở khóa không đúng.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EncryptedEnvelope;
      if (!parsed.ciphertextB64 || parsed.alg !== 'AES-256-GCM') {
        setKeyStatus('Tệp không đúng định dạng sao lưu mã hóa AES-256-GCM (.pmsenc).');
        return;
      }
      await onImportLocalEncrypted(parsed);
      setKeyStatus(`Đã khôi phục dữ liệu từ tệp "${file.name}".`);
    } catch (err) {
      setKeyStatus(err instanceof Error ? err.message : 'Không giải mã được tệp sao lưu.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="min-w-0 w-full max-w-full space-y-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Đồng bộ đa thiết bị, E2EE & Google Drive
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Mã hóa đầu cuối AES-256-GCM trước khi rời thiết bị · Đồng bộ thời gian thực giữa Máy tính & Điện thoại mọi lúc mọi nơi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSyncRelayNow && (
            <button
              type="button"
              disabled={!isOnline || e2eeLocked || syncBusy}
              onClick={onSyncRelayNow}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#0b6b63] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#095952] disabled:opacity-50 dark:bg-[#3fb6a8] dark:text-slate-950"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
              {syncBusy ? 'Đang kiểm tra đồng bộ...' : 'Kiểm tra đồng bộ ngay'}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSimulatedOffline}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
              simulatedOffline
                ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {isOnline ? <Cloud className="h-4 w-4 text-emerald-600" /> : <CloudOff className="h-4 w-4 text-amber-600" />}
            {simulatedOffline ? 'Đang giả lập ngoại tuyến (Bấm để nối mạng)' : 'Kiểm thử chế độ ngoại tuyến'}
          </button>
        </div>
      </div>

      {/* Real-time Sync & Offline Telemetry Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Kết nối đồng bộ</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isOnline
              ? sseConnected
                ? 'Trực tuyến · Kênh E2EE thời gian thực'
                : 'Trực tuyến · Đang kết nối kênh'
              : 'Ngoại tuyến · Lưu kho IndexedDB'}
          </div>
          <div className="mt-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
            {deviceName} ({deviceId})
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Phiên bản dữ liệu</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            Rev #{revision}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {lastSyncedAt ? `Đồng bộ lúc ${new Date(lastSyncedAt).toLocaleTimeString('vi-VN')}` : 'Chờ đồng bộ'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Hàng đợi ngoại tuyến</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {outbox.length} thay đổi
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {outbox.length > 0 ? 'Sẽ tự đẩy lên đám mây khi có mạng' : 'Đã đồng bộ hoàn toàn'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Dung lượng & E2EE</div>
          <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            {storageStats
              ? `${(storageStats.usedBytes / (1024 * 1024)).toFixed(1)} / ${Math.round(
                  storageStats.maxBytes / (1024 * 1024)
                )} MB`
              : 'AES-256-GCM · 500 MB'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {storageStats
              ? `${storageStats.blobCount} tệp mã hóa · Khóa: ${passphraseHint}`
              : `Khóa hiện tại: ${passphraseHint}`}
          </div>
        </div>
      </div>

      {/* Remote PC <-> Mobile Access, PWA Install & 1-Tap QR Pairing Section */}
      <section className="rounded-xl border border-[#0b6b63]/25 bg-white p-5 dark:border-[#3fb6a8]/25 dark:bg-[#18222b]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sử dụng trên Máy tính & Điện thoại khi đi xa (PWA & Ghép nối QR)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Xem dữ liệu dự án, duyệt hồ sơ và tự động đồng bộ hai chiều qua Internet dù không ở cùng mạng Wi-Fi
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#e6f1ef] px-2.5 py-1 text-xs font-medium text-[#0b6b63] dark:bg-[#17302f] dark:text-[#3fb6a8]">
            <Globe className="h-3.5 w-3.5" />
            {remoteRelayUrl ? `Đang nối Cloud: ${remoteRelayUrl}` : isCurrentLoopback ? 'Đang chạy cục bộ (PC)' : 'Đang chạy trên Cloud Web'}
          </span>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          {/* Left Column: Cloud Relay Endpoint + PWA Install */}
          <div className="min-w-0 space-y-4">
            {effectiveCloudAccessUrl && (
              <div className="rounded-xl border border-[#0b6b63]/30 bg-[#e6f1ef]/60 p-3.5 dark:border-[#3fb6a8]/30 dark:bg-[#17302f]/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                    Đường link truy cập Cloud Web chính thức
                  </span>
                  <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {sseConnected ? '● Đang đồng bộ Cloud Web' : isOnline ? '● Sẵn sàng trực tuyến' : '○ Ngoại tuyến'}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100">
                    {effectiveCloudAccessUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCloudAccessUrl}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                  >
                    {copiedCloudUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Đã sao chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Sao chép link
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  Mở đúng đường link này trên cả Máy tính và Điện thoại (đăng nhập cùng tài khoản Google nếu trình duyệt hỏi quyền truy cập) để đồng bộ dữ liệu E2EE tự động theo thời gian thực.
                </p>
              </div>
            )}

            {isCurrentLoopback && !remoteRelayUrl && !serverAppUrl && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <strong>Lưu ý khi đi xa:</strong> Bạn đang mở phần mềm bằng địa chỉ nội bộ (
                <code className="font-mono">{currentOrigin}</code>). Điện thoại ở bên ngoài sẽ không truy cập được địa chỉ nội bộ này. Hãy dán <strong>Địa chỉ Web Đám mây (https://...run.app)</strong> bên dưới hoặc mở trực tiếp link Cloud trên cả máy tính và điện thoại.
              </div>
            )}

            <form onSubmit={handleSaveAndTestRemoteUrl} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="remote-relay-url-input"
                  className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Cấu hình máy chủ đồng bộ tùy chỉnh (nếu chạy VS Code riêng)
                </label>
                {serverAppUrl && serverAppUrl !== currentOrigin && remoteUrlInput !== serverAppUrl && (
                  <button
                    type="button"
                    onClick={() => setRemoteUrlInput(serverAppUrl)}
                    className="text-xs font-medium text-[#0b6b63] underline hover:opacity-80 dark:text-[#3fb6a8]"
                  >
                    Điền link Cloud hệ thống
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  id="remote-relay-url-input"
                  type="url"
                  value={remoteUrlInput}
                  onChange={(e) => setRemoteUrlInput(e.target.value)}
                  placeholder="Để trống nếu đang mở trực tiếp trên Cloud Web"
                  className="min-h-[42px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={checkingRemote || !isOnline}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#095952] disabled:opacity-50 dark:bg-[#3fb6a8] dark:text-slate-950"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingRemote ? 'animate-spin' : ''}`} />
                  {checkingRemote ? 'Đang kiểm tra...' : 'Lưu & Kiểm tra'}
                </button>
              </div>
              {remoteRelayUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    setRemoteUrlInput('');
                    await onUpdateRemoteRelayUrl('');
                    setRemoteCheckStatus({
                      ok: true,
                      message: 'Đã chuyển về máy chủ hiện tại.',
                    });
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Xóa URL từ xa (dùng máy chủ hiện tại)
                </button>
              )}
              {remoteCheckStatus && (
                <p
                  className={`text-xs font-medium ${
                    remoteCheckStatus.ok
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {remoteCheckStatus.message}
                </p>
              )}
            </form>

            {/* PWA Install Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-[#10171d]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Cài đặt ứng dụng (PWA) lên điện thoại & máy tính
                </div>
                {isInstalled ? (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <Check className="h-3 w-3" /> Đã cài đặt PWA
                  </span>
                ) : (
                  isInstallable && (
                    <button
                      type="button"
                      onClick={() => install()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Cài đặt App lên thiết bị này
                    </button>
                  )
                )}
              </div>
              <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <li>
                  <strong>iPhone / iPad (Safari):</strong> Mở liên kết ghép nối bên phải bằng Safari → bấm nút{' '}
                  <strong>Chia sẻ</strong> → chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>.
                </li>
                <li>
                  <strong>Android (Chrome):</strong> Mở liên kết → bấm menu <strong>⋮</strong> → chọn{' '}
                  <strong>Cài đặt ứng dụng / Thêm vào màn hình chính</strong> để mở toàn màn hình & tự cập nhật khi có mạng.
                </li>
                {isIOS && !isInstalled && (
                  <li className="font-medium text-[#0b6b63] dark:text-[#3fb6a8]">
                    Thiết bị iOS đang mở trình duyệt — làm theo bước Safari ở trên để cài app biểu tượng PMS ra màn hình chính.
                  </li>
                )}
              </ul>
            </div>
          </div>

          {/* Right Column: QR Pairing & Remember Passphrase */}
          <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-[#10171d]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <QrCode className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
                Ghép nối điện thoại 1 chạm bằng mã QR
              </div>
              <button
                type="button"
                disabled={e2eeLocked}
                onClick={handleGenerateRoomPassphrase}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#0b6b63] bg-white px-2.5 py-1 text-xs font-medium text-[#0b6b63] hover:bg-[#e6f1ef] disabled:opacity-50 dark:border-[#3fb6a8] dark:bg-[#18222b] dark:text-[#3fb6a8]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Tạo mã phòng riêng
              </button>
            </div>

            <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row">
              <div className="shrink-0 self-center rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs sm:self-start">
                {qrSvg ? (
                  <div
                    aria-label="Mã QR ghép nối điện thoại"
                    className="[&>svg]:block [&>svg]:h-40 [&>svg]:w-40"
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                ) : (
                  <div className="flex h-40 w-40 items-center justify-center text-center text-xs text-slate-400">
                    Đang tạo mã QR...
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Mở camera trên điện thoại quét mã QR (hoặc sao chép liên kết gửi qua Zalo/Email) để mở ngay dữ liệu đã đồng bộ từ máy tính.
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#18222b]">
                  <span className="text-slate-500 dark:text-slate-400">Khóa phòng:</span>
                  <code className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {showActiveKey ? activePassphrase : '••••••••••••'}
                  </code>
                  <button
                    type="button"
                    onClick={() => setShowActiveKey((v) => !v)}
                    aria-label={showActiveKey ? 'Ẩn mã khóa đồng bộ' : 'Hiện mã khóa đồng bộ'}
                    className="ml-auto inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {showActiveKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={rememberPassphrase}
                    onChange={(e) => onToggleRememberPassphrase(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0b6b63] focus:ring-[#0b6b63]"
                  />
                  <span>Ghi nhớ khóa đồng bộ trên thiết bị này</span>
                </label>

                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeKeyInQr}
                    onChange={(e) => setIncludeKeyInQr(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0b6b63] focus:ring-[#0b6b63]"
                  />
                  <span>Kèm mã khóa trong mã QR (1 chạm tự ghép nối điện thoại)</span>
                </label>

                <button
                  type="button"
                  onClick={handleCopyPairingLink}
                  disabled={!pairingUrl}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Đã sao chép liên kết ghép nối
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép liên kết ghép nối điện thoại
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* E2EE Vault Key Management & Google Drive Connection */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* E2EE Vault Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#18222b]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Kho khóa mã hóa đầu cuối (E2EE)
              </h2>
            </div>
            {!e2eeLocked && (
              <button
                type="button"
                onClick={onLockVault}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Lock className="h-3.5 w-3.5" />
                Khóa phiên
              </button>
            )}
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Mọi dự án, hồ sơ PL02, nhật ký công trường và tài liệu đều được mã hóa trên máy bằng mật khẩu E2EE trước khi lưu vào IndexedDB ngoại tuyến, truyền qua kênh thời gian thực hoặc sao lưu lên Google Drive.
          </p>

          {e2eeLocked ? (
            <form onSubmit={handleUnlock} className="mt-4 flex flex-wrap gap-2">
              <input
                type="password"
                value={unlockInput}
                onChange={(e) => setUnlockInput(e.target.value)}
                placeholder="Nhập mật khẩu E2EE để mở khóa..."
                aria-label="Mật khẩu mở khóa E2EE"
                className="min-h-[42px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
              >
                <Unlock className="h-4 w-4" />
                Mở khóa
              </button>
            </form>
          ) : (
            <form onSubmit={handleUpdateKey} className="mt-4 flex flex-wrap gap-2">
              <input
                type="password"
                value={newKeyInput}
                onChange={(e) => setNewKeyInput(e.target.value)}
                placeholder="Đặt mật khẩu E2EE mới (đồng bộ cùng mật khẩu trên điện thoại)..."
                aria-label="Đặt mật khẩu E2EE mới"
                className="min-h-[42px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
              >
                Cập nhật khóa
              </button>
            </form>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onExportLocalEncrypted}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Xuất tệp mã hóa (.pmsenc)
            </button>
            <input
              ref={importFileRef}
              type="file"
              accept=".pmsenc,.json"
              className="hidden"
              onChange={handleImportFile}
            />
            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Khôi phục từ tệp .pmsenc
            </button>
          </div>

          {keyStatus && (
            <p className="mt-3 text-xs font-medium text-[#0b6b63] dark:text-[#3fb6a8]">{keyStatus}</p>
          )}
        </div>

        {/* Google Drive Integration Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#18222b]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Google Drive · Đồng bộ & Sao lưu đám mây
            </h2>
            {googleUser && hasDriveToken && (
              <button
                type="button"
                onClick={onGoogleSignOut}
                className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400"
              >
                Đăng xuất
              </button>
            )}
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Kết nối Google Drive để đồng bộ tự động dữ liệu E2EE qua thư mục ứng dụng riêng biệt và tạo các bản sao lưu dự phòng có chữ ký toàn vẹn SHA-256.
          </p>

          <div className="mt-4">
            {!hasDriveToken ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={!isOnline || driveBusy}
                  onClick={onGoogleSignIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-state" />
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">Sign in with Google</span>
                  </div>
                </button>
                {!isOnline && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Đang ngoại tuyến — bạn vẫn thao tác bình thường; kết nối lại mạng để đăng nhập Drive.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-[#10171d]">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {googleUser?.displayName || 'Tài khoản Google'}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">{googleUser?.email}</div>
                  </div>
                  <button
                    type="button"
                    disabled={driveBusy || !isOnline}
                    onClick={onSyncDriveNow}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] disabled:opacity-50 dark:bg-[#3fb6a8] dark:text-slate-950"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${driveBusy ? 'animate-spin' : ''}`} />
                    Đồng bộ Drive ngay
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={backupLabel}
                    onChange={(e) => setBackupLabel(e.target.value)}
                    placeholder="Nhãn bản sao lưu..."
                    aria-label="Nhãn bản sao lưu Drive"
                    className="min-h-[40px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={driveBusy || !isOnline}
                    onClick={() => setConfirmState({ type: 'create-backup' })}
                    className="min-h-[40px] whitespace-nowrap rounded-lg border border-[#0b6b63] bg-white px-3.5 py-2 text-xs font-semibold text-[#0b6b63] hover:bg-[#e6f1ef] disabled:opacity-50 dark:border-[#3fb6a8] dark:bg-[#10171d] dark:text-[#3fb6a8]"
                  >
                    Sao lưu lên Google Drive
                  </button>
                </div>
              </div>
            )}
          </div>

          {driveMessage && (
            <p className="mt-3 text-xs font-medium text-[#0b6b63] dark:text-[#3fb6a8]">
              {driveMessage}
            </p>
          )}
        </div>
      </div>

      {/* Drive Backups List */}
      {hasDriveToken && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b]">
          <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Danh sách bản sao lưu mã hóa trên Google Drive (PMS E2EE Backups)
            </h2>
          </div>
          {driveBackups.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Chưa có bản sao lưu nào trong thư mục PMS E2EE Backups trên Google Drive.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {driveBackups.map((bk) => (
                <div
                  key={bk.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {bk.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(bk.modifiedTime).toLocaleString('vi-VN')}
                      {bk.description ? ` · ${bk.description}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={driveBusy}
                      onClick={() => setConfirmState({ type: 'restore', file: bk })}
                      className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Khôi phục
                    </button>
                    <button
                      type="button"
                      disabled={driveBusy}
                      aria-label={`Xóa bản sao lưu ${bk.name}`}
                      onClick={() => setConfirmState({ type: 'delete', file: bk })}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Export Full Project Source for VS Code */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#18222b]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FolderCode className="mt-0.5 h-5 w-5 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Xuất toàn bộ mã nguồn dự án để chạy bằng VS Code trên máy tính
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Đóng gói đầy đủ toàn bộ tệp Frontend, Backend, PWA, cấu hình <code className="font-mono">.vscode</code> và hướng dẫn <code className="font-mono">README.md</code> thành một tệp <code className="font-mono">.zip</code> sạch (không kèm <code className="font-mono">node_modules</code> hay khóa bí mật).
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!isOnline || exportingSource || (userRole !== undefined && userRole !== 'I')}
            onClick={handleDownloadSourceZip}
            title={
              userRole && userRole !== 'I'
                ? 'Chỉ Giám đốc đầu tư mới được quyền xuất toàn bộ mã nguồn'
                : undefined
            }
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0b6b63] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#095952] disabled:opacity-50 dark:bg-[#3fb6a8] dark:text-slate-950"
          >
            <Download className={`h-4 w-4 ${exportingSource ? 'animate-bounce' : ''}`} />
            {exportingSource ? 'Đang đóng gói (.zip)...' : 'Tải toàn bộ mã nguồn VS Code (.zip)'}
          </button>
        </div>

        {userRole && userRole !== 'I' && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
            Chỉ Giám đốc đầu tư mới có quyền xuất gói mã nguồn dự án (.zip).
          </p>
        )}

        <div className="mt-3 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-3 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300">
          <div>
            <strong>Bước 1:</strong> Giải nén tệp <code className="font-mono">pms-du-an-vscode.zip</code> → mở thư mục bằng <strong>VS Code</strong>.
          </div>
          <div>
            <strong>Bước 2:</strong> Mở Terminal VS Code (<code className="font-mono">Ctrl + `</code>) chạy <code className="font-mono font-semibold">npm install</code>.
          </div>
          <div>
            <strong>Bước 3:</strong> Chạy <code className="font-mono font-semibold">npm run dev</code> (hoặc bấm <strong>F5</strong>) → mở <code className="font-mono">http://localhost:3000</code>.
          </div>
        </div>

        {sourceExportStatus && (
          <p
            className={`mt-3 text-xs font-medium ${
              sourceExportStatus.ok
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {sourceExportStatus.message}
          </p>
        )}
      </section>

      {/* Mandatory Confirmation Dialogs for Drive Mutations & Deletions */}
      <ConfirmModal
        open={!!confirmState}
        destructive={confirmState?.type === 'delete'}
        busy={driveBusy}
        title={
          confirmState?.type === 'delete'
            ? 'Xóa bản sao lưu trên Google Drive?'
            : confirmState?.type === 'restore'
            ? 'Khôi phục dữ liệu từ Google Drive?'
            : 'Tạo bản sao lưu mã hóa trên Google Drive?'
        }
        description={
          confirmState?.type === 'delete'
            ? `Bạn có chắc muốn xóa vĩnh viễn tệp "${confirmState.file?.name}" khỏi Google Drive? Thao tác này không thể hoàn tác.`
            : confirmState?.type === 'restore'
            ? `Thao tác này sẽ giải mã bản sao lưu "${confirmState.file?.name}" và thay thế toàn bộ trạng thái dự án hiện tại trên thiết bị này.`
            : `Hệ thống sẽ mã hóa toàn bộ dữ liệu dự án, hồ sơ PL02, nhật ký và tài liệu bằng AES-256-GCM rồi tải lên thư mục "PMS E2EE Backups" trong Google Drive của bạn.`
        }
        details={
          confirmState?.file
            ? [
                `Tên tệp: ${confirmState.file.name}`,
                `Cập nhật: ${new Date(confirmState.file.modifiedTime).toLocaleString('vi-VN')}`,
              ]
            : [`Nhãn bản sao lưu: ${backupLabel}`, `Phiên bản hiện tại: Rev #${revision}`]
        }
        confirmLabel={
          confirmState?.type === 'delete'
            ? 'Xác nhận xóa'
            : confirmState?.type === 'restore'
            ? 'Xác nhận khôi phục'
            : 'Tải lên Google Drive'
        }
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          const current = confirmState;
          setConfirmState(null);
          if (!current) return;
          if (current.type === 'create-backup') {
            await onCreateDriveBackup(backupLabel);
          } else if (current.type === 'restore' && current.file) {
            await onRestoreDriveBackup(current.file);
          } else if (current.type === 'delete' && current.file) {
            await onDeleteDriveBackup(current.file);
          }
        }}
      />
    </div>
  );
};
