import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  ChevronDown,
  Cloud,
  CloudOff,
  FileCheck2,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  AIDocument,
  DEFAULT_USER_PASSWORD,
  DocumentFolderId,
  DocumentFolderPermissionSet,
  FormAttachment,
  FormItem,
  LayoutPreferences,
  PMSState,
  ProjectPermissionSet,
  ProjectTask,
  ROLES,
  RiskItem,
  RoleCode,
  createSeedState,
  migratePMSState,
} from './core/pmsData';
import {
  CreateProjectInput,
  addDocumentWithPermission,
  addLogWithPermission,
  addProjectTaskWithPermission,
  addRiskWithPermission,
  attachFormFilesWithPermission,
  attachLogFilesWithPermission,
  confirmLogWithPermission,
  createFormWithPermission,
  createProjectWithPermission,
  createUserWithPermission,
  deleteDocumentWithPermission,
  deleteProjectWithPermission,
  deleteUserWithPermission,
  generateSmartAlerts,
  getCurrentDateIso,
  performFormActionWithPermission,
  recordAccessLog,
  recordAuditLog,
  removeFormAttachmentWithPermission,
  removeLogAttachmentWithPermission,
  removeProjectTaskWithPermission,
  replaceProjectTasksWithPermission,
  resetUserPasswordByAdminWithPermission,
  resolveRiskWithPermission,
  setUserBulkFolderPermissionsWithPermission,
  setUserBulkProjectPermissionsWithPermission,
  setUserFolderPermissionsWithPermission,
  setUserPasswordHash,
  setUserProjectPermissionsWithPermission,
  updateOwnProfile,
  updateProjectFinancialWithPermission,
  updateProjectTaskScheduleWithPermission,
  updateUserByAdminWithPermission,
  updateUserProjectsWithPermission,
} from './core/pmsEngine';
import {
  authenticateUserByEmail,
  hashUserPassword,
  isValidEmail,
  verifyUserPassword,
} from './core/authEngine';
import {
  EncryptedEnvelope,
  decryptPayload,
  deriveSyncChannelId,
  encryptPayload,
} from './core/cryptoVault';
import {
  OutboxMutation,
  clearOutboxMutations,
  getOrCreateDeviceId,
  listOutboxMutations,
  loadAuthSession,
  loadEncryptedVault,
  loadSyncSettings,
  queueOutboxMutation,
  saveAuthSession,
  saveEncryptedVault,
  saveSyncSettings,
} from './services/offlineVaultDb';
import {
  normalizeRemoteBaseUrl,
  parsePairingParamFromUrl,
} from './core/remotePairing';
import {
  getDriveAccessToken,
  initDriveAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from './services/googleDriveAuth';
import {
  DriveBackupFile,
  createDriveBackup,
  deleteDriveBackup,
  downloadDriveBackup,
  listDriveBackups,
  readSyncEnvelopeFromDrive,
  writeSyncEnvelopeToDrive,
} from './services/googleDriveSync';
import { dispatchSmartPushNotification } from './services/pushNotifications';
import {
  ChannelStorageStats,
  deleteStoredBlob,
  fetchChannelStorageStats,
  flushBlobOutbox,
} from './services/blobVault';
import {
  clearServerSession,
  configureActiveChannelCredentials,
  getActiveChannelCredentials,
  getChannelAuthHeaders,
  syncServerSessionFromUser,
} from './services/pmsSession';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { DashboardView } from './components/DashboardView';
import { ProjectView } from './components/ProjectView';
import { FormsView } from './components/FormsView';
import { CreateProjectModal } from './components/CreateProjectModal';
import { LoginView } from './components/LoginView';
import { AccountModal, AccountModalTab } from './components/AccountModal';

const AIDocumentsView = React.lazy(() =>
  import('./components/AIDocumentsView').then((m) => ({ default: m.AIDocumentsView }))
);
const LogsView = React.lazy(() =>
  import('./components/LogsRisksView').then((m) => ({ default: m.LogsView }))
);
const RisksView = React.lazy(() =>
  import('./components/LogsRisksView').then((m) => ({ default: m.RisksView }))
);
const SyncDriveView = React.lazy(() =>
  import('./components/SyncDriveView').then((m) => ({ default: m.SyncDriveView }))
);
const UsersView = React.lazy(() =>
  import('./components/UsersView').then((m) => ({ default: m.UsersView }))
);
const PrintModal = React.lazy(() =>
  import('./components/PrintModal').then((m) => ({ default: m.PrintModal }))
);
const ContextualSearchModal = React.lazy(() =>
  import('./components/ContextualSearchModal').then((m) => ({ default: m.ContextualSearchModal }))
);
const SettingsModal = React.lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

const ViewLoadingFallback = (
  <div className="flex min-h-[300px] w-full items-center justify-center py-12">
    <div className="flex flex-col items-center gap-3">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0b6b63] border-t-transparent dark:border-[#3fb6a8]" />
      <span className="text-xs text-slate-500 dark:text-slate-400">Đang tải phân hệ...</span>
    </div>
  </div>
);

const DEFAULT_E2EE_KEY = 'PMS-E2EE-2026';

type NavView = 'dash' | 'proj' | 'forms' | 'docs' | 'log' | 'risk' | 'sync' | 'users';

function parseHash(): {
  view: NavView;
  projCode?: string;
  projTab: 'td' | 'tc' | 'hs' | 'ns';
} {
  const raw = (typeof window !== 'undefined' ? window.location.hash.slice(1) : '') || 'dash';
  const [v, a, b] = raw.split(':');
  const validViews: NavView[] = ['dash', 'proj', 'forms', 'docs', 'log', 'risk', 'sync', 'users'];
  const view: NavView = validViews.includes(v as NavView) ? (v as NavView) : 'dash';
  const projTab: 'td' | 'tc' | 'hs' | 'ns' =
    b === 'tc' || b === 'hs' || b === 'ns' ? b : 'td';
  return { view, projCode: a, projTab };
}

export default function App() {
  const [state, setState] = useState<PMSState>(() => createSeedState());
  const [vaultPassphrase, setVaultPassphrase] = useState<string>(DEFAULT_E2EE_KEY);
  const [e2eeLocked, setE2eeLocked] = useState(false);
  const [lockedEnvelope, setLockedEnvelope] = useState<EncryptedEnvelope | null>(null);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const isOnline = useOnlineStatus(simulatedOffline);

  const [deviceMeta, setDeviceMeta] = useState({
    deviceId: 'dev-local',
    deviceName: 'Máy tính làm việc',
  });
  const [outbox, setOutbox] = useState<OutboxMutation[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [syncRelayBusy, setSyncRelayBusy] = useState(false);
  const [vaultReady, setVaultReady] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [remoteRelayUrl, setRemoteRelayUrl] = useState('');
  const [serverAppUrl, setServerAppUrl] = useState('');
  const [rememberPassphrase, setRememberPassphrase] = useState(false);
  const [storageStats, setStorageStats] = useState<ChannelStorageStats | null>(null);

  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [hasDriveToken, setHasDriveToken] = useState(false);
  const [driveBackups, setDriveBackups] = useState<DriveBackupFile[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveMessage, setDriveMessage] = useState<string | null>(null);

  const [route, setRoute] = useState(parseHash);
  const [authUserId, setAuthUserId] = useState<number | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState<AccountModalTab>('profile');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [printForm, setPrintForm] = useState<FormItem | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [inAppToast, setInAppToast] = useState<string | null>(null);

  const seenAlertsRef = useRef<Set<string>>(new Set());
  const stateRef = useRef(state);
  stateRef.current = state;
  const authUserIdRef = useRef<number | null>(authUserId);
  authUserIdRef.current = authUserId;
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const passphraseRef = useRef(vaultPassphrase);
  passphraseRef.current = vaultPassphrase;
  const remoteRelayUrlRef = useRef(remoteRelayUrl);
  remoteRelayUrlRef.current = remoteRelayUrl;
  const rememberPassphraseRef = useRef(rememberPassphrase);
  rememberPassphraseRef.current = rememberPassphrase;
  const driveSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const authUser = useMemo(() => {
    if (authUserId === null) return undefined;
    return state.users.find(
      (u) => u.id === authUserId && typeof u.email === 'string' && isValidEmail(u.email)
    );
  }, [state.users, authUserId]);

  const mustForcePasswordChange = Boolean(
    authUser && (authUser.mustChangePassword || !authUser.passwordHash)
  );
  const mustForcePasswordChangeRef = useRef(mustForcePasswordChange);
  mustForcePasswordChangeRef.current = mustForcePasswordChange;

  const effectiveState = useMemo(
    () => (authUser ? { ...state, me: authUser.id } : state),
    [state, authUser]
  );

  const getActorState = useCallback(
    (s: PMSState = stateRef.current): PMSState =>
      authUserIdRef.current !== null ? { ...s, me: authUserIdRef.current } : s,
    []
  );

  const relayApiUrl = useCallback((path: string) => {
    const base = remoteRelayUrlRef.current;
    return base ? `${base}${path}` : path;
  }, []);

  const showToast = useCallback((msg: string) => {
    setInAppToast(msg);
    setTimeout(() => {
      setInAppToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  // Hash navigation listener
  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Keyboard shortcut Ctrl+K / Cmd+K for contextual search & outside-click for user menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && authUserIdRef.current !== null) {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setSettingsOpen(false);
        setCreateProjectOpen(false);
        if (!mustForcePasswordChangeRef.current) {
          setAccountModalOpen(false);
        }
        setUserMenuOpen(false);
        setMobileMoreOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  const navigate = useCallback((target: string) => {
    window.location.hash = target.startsWith('#') ? target.slice(1) : target;
    setMobileMoreOpen(false);
  }, []);

  // Theme application (Light / Dark / System)
  useEffect(() => {
    const applyTheme = () => {
      const mode = state.layout.theme;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    };
    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [state.layout.theme]);

  // Initial load from IndexedDB Encrypted Vault + ?pair= link + sync settings + server health
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const meta = await getOrCreateDeviceId();
        if (mounted) setDeviceMeta(meta);

        const pending = await listOutboxMutations();
        if (mounted) setOutbox(pending);

        const syncSettings = await loadSyncSettings();
        const paired =
          typeof window !== 'undefined' ? parsePairingParamFromUrl(window.location.search) : null;

        let activeRemoteUrl = syncSettings?.remoteRelayUrl || '';
        if (paired?.remoteUrl && typeof window !== 'undefined') {
          activeRemoteUrl = paired.remoteUrl !== window.location.origin ? paired.remoteUrl : '';
        }

        const activeRemember = paired?.passphrase
          ? true
          : (syncSettings?.rememberPassphrase ?? false);
        const activePassphrase =
          paired?.passphrase ||
          (syncSettings?.rememberPassphrase && syncSettings?.savedPassphrase
            ? syncSettings.savedPassphrase
            : DEFAULT_E2EE_KEY);

        if (mounted) {
          setRemoteRelayUrl(activeRemoteUrl);
          remoteRelayUrlRef.current = activeRemoteUrl;
          setRememberPassphrase(activeRemember);
          rememberPassphraseRef.current = activeRemember;
          setVaultPassphrase(activePassphrase);
          passphraseRef.current = activePassphrase;
        }

        await configureActiveChannelCredentials(activePassphrase, activeRemoteUrl);

        if (paired) {
          await saveSyncSettings({
            remoteRelayUrl: activeRemoteUrl,
            rememberPassphrase: activeRemember,
            savedPassphrase: activeRemember ? activePassphrase : undefined,
          });
          if (typeof window !== 'undefined') {
            const cleanUrl = `${window.location.pathname}${window.location.hash || '#sync'}`;
            window.history.replaceState(null, '', cleanUrl);
          }
        }

        // Fetch /api/health to detect Cloud public appUrl if available
        fetch('/api/health')
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { appUrl?: string } | null) => {
            if (mounted && data?.appUrl) {
              const cleanAppUrl = normalizeRemoteBaseUrl(data.appUrl);
              if (cleanAppUrl) setServerAppUrl(cleanAppUrl);
            }
          })
          .catch(() => {
            // ignore offline
          });

        let resolvedInitialState = stateRef.current;
        let unlockedOk = true;
        const storedEnvelope = await loadEncryptedVault();
        if (storedEnvelope) {
          try {
            const decryptedRaw = await decryptPayload<PMSState>(storedEnvelope, activePassphrase);
            const { state: migratedState, migrated } = migratePMSState(decryptedRaw);
            if (migrated) {
              const upgraded: PMSState = {
                ...migratedState,
                revision: migratedState.revision + 1,
                updatedAt: new Date().toISOString(),
              };
              const upgradedEnv = await encryptPayload(upgraded, activePassphrase, {
                revision: upgraded.revision,
                updatedAt: upgraded.updatedAt,
                deviceId: meta.deviceId,
              });
              await saveEncryptedVault(upgradedEnv);
              resolvedInitialState = upgraded;
              if (mounted) {
                setState(upgraded);
                setLastSyncedAt(upgradedEnv.updatedAt);
              }
            } else {
              resolvedInitialState = migratedState;
              if (mounted) {
                setState(migratedState);
                setLastSyncedAt(storedEnvelope.updatedAt);
              }
            }
          } catch {
            unlockedOk = false;
            // If paired with a new passphrase while local storage only holds untouched default seed, switch seamlessly
            let switchedFromSeed = false;
            if (paired?.passphrase && activePassphrase !== DEFAULT_E2EE_KEY) {
              try {
                const seedRaw = await decryptPayload<PMSState>(storedEnvelope, DEFAULT_E2EE_KEY);
                if (seedRaw.revision <= 1) {
                  const { state: migratedSeed } = migratePMSState(seedRaw);
                  const reEncrypted = await encryptPayload(migratedSeed, activePassphrase, {
                    revision: migratedSeed.revision,
                    updatedAt: migratedSeed.updatedAt,
                    deviceId: meta.deviceId,
                  });
                  await saveEncryptedVault(reEncrypted);
                  resolvedInitialState = migratedSeed;
                  unlockedOk = true;
                  if (mounted) {
                    setState(migratedSeed);
                    setLastSyncedAt(reEncrypted.updatedAt);
                  }
                  switchedFromSeed = true;
                }
              } catch {
                // fallback to lock gate below
              }
            }
            if (!switchedFromSeed && mounted) {
              setLockedEnvelope(storedEnvelope);
              setE2eeLocked(true);
            }
          }
        } else {
          const seed = createSeedState();
          resolvedInitialState = seed;
          const env = await encryptPayload(seed, activePassphrase, {
            revision: seed.revision,
            updatedAt: seed.updatedAt,
            deviceId: meta.deviceId,
          });
          await saveEncryptedVault(env);
          if (mounted) setLastSyncedAt(env.updatedAt);
        }

        if (mounted && unlockedOk) {
          const savedAuth = await loadAuthSession();
          if (savedAuth) {
            const validSavedUser = resolvedInitialState.users.find(
              (u) =>
                u.id === savedAuth.userId &&
                typeof u.email === 'string' &&
                isValidEmail(u.email)
            );
            if (validSavedUser) {
              setAuthUserId(validSavedUser.id);
              authUserIdRef.current = validSavedUser.id;
              void syncServerSessionFromUser(validSavedUser, {
                passphrase: activePassphrase,
                relayBaseUrl: activeRemoteUrl,
              });
            } else {
              await saveAuthSession(null);
            }
          }
        }

        if (mounted && paired) {
          showToast('Đã áp dụng cấu hình ghép nối từ liên kết / mã QR.');
        }
      } catch {
        // Fallback safely to in-memory seed state so UI never stalls indefinitely on constrained browsers
      } finally {
        if (mounted) {
          setVaultReady(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [showToast]);

  // Firebase Auth listener for Google Drive
  useEffect(() => {
    return initDriveAuth(
      async (user, token) => {
        setGoogleUser(user);
        setHasDriveToken(!!token);
        if (token) {
          try {
            const backups = await listDriveBackups();
            setDriveBackups(backups);
          } catch {
            // ignore on boot
          }
        }
      },
      () => {
        setGoogleUser(null);
        setHasDriveToken(false);
        setDriveBackups([]);
      }
    );
  }, []);

  // BroadcastChannel for instant multi-tab sync on the same device
  const bcRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel('pms_e2ee_sync');
    bcRef.current = bc;
    bc.onmessage = async (event) => {
      const env = event.data as EncryptedEnvelope | undefined;
      if (!env || env.deviceId === deviceMeta.deviceId) return;
      if (env.revision <= stateRef.current.revision) return;
      try {
        const raw = await decryptPayload<PMSState>(env, passphraseRef.current);
        const { state: decrypted } = migratePMSState(raw);
        setState(decrypted);
        await saveEncryptedVault(env);
        setLastSyncedAt(env.updatedAt);
      } catch {
        // Different E2EE key
      }
    };
    return () => bc.close();
  }, [deviceMeta.deviceId]);

  const refreshStorageStats = useCallback(async () => {
    if (!vaultReady || !isOnline || e2eeLocked) return;
    const stats = await fetchChannelStorageStats();
    if (stats) setStorageStats(stats);
  }, [vaultReady, isOnline, e2eeLocked]);

  useEffect(() => {
    if (!vaultReady || e2eeLocked || !isOnline || !authUser) return;
    void syncServerSessionFromUser(authUser, {
      passphrase: passphraseRef.current,
      relayBaseUrl: remoteRelayUrlRef.current,
    });
    void refreshStorageStats();
  }, [
    vaultReady,
    e2eeLocked,
    isOnline,
    authUser,
    vaultPassphrase,
    remoteRelayUrl,
    refreshStorageStats,
  ]);

  const reconcileWithRelay = useCallback(
    async (manual = false) => {
      if (!vaultReady || !isOnline || e2eeLocked) return;
      if (manual) setSyncRelayBusy(true);
      try {
        await flushBlobOutbox();
        const creds =
          (await configureActiveChannelCredentials(
            passphraseRef.current,
            remoteRelayUrlRef.current
          )) || getActiveChannelCredentials();
        const channelId =
          creds?.channelId || (await deriveSyncChannelId(passphraseRef.current));
        const res = await fetch(relayApiUrl(`/api/sync/latest?channelId=${channelId}`), {
          headers: { ...getChannelAuthHeaders(creds?.channelAuthToken) },
        });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || res.redirected || !contentType.includes('application/json')) {
          if (manual) {
            showToast(
              res.redirected || !contentType.includes('application/json')
                ? 'Hãy mở trực tiếp đường link Cloud Web để xác thực phiên đồng bộ.'
                : 'Không thể kết nối máy chủ đồng bộ.'
            );
          }
          return;
        }
        const data = (await res.json()) as {
          entry?: { envelope?: EncryptedEnvelope; receivedAt?: string } | null;
        };
        const remoteEnv = data?.entry?.envelope;
        const local = stateRef.current;

        const remoteIsNewer =
          remoteEnv &&
          (remoteEnv.revision > local.revision ||
            (remoteEnv.revision === local.revision &&
              remoteEnv.updatedAt > local.updatedAt &&
              remoteEnv.deviceId !== deviceMeta.deviceId));

        if (remoteEnv && remoteIsNewer) {
          try {
            const raw = await decryptPayload<PMSState>(remoteEnv, passphraseRef.current);
            const { state: decrypted } = migratePMSState(raw);
            setState(decrypted);
            await saveEncryptedVault(remoteEnv);
            setLastSyncedAt(remoteEnv.updatedAt);
            void refreshStorageStats();
            showToast(`Đã tự động cập nhật dữ liệu mới nhất (Rev #${remoteEnv.revision}).`);
          } catch {
            if (manual) {
              showToast('Khóa E2EE khác với bản trên máy chủ.');
            }
          }
          return;
        }

        const localIsAhead =
          !remoteEnv ||
          local.revision > remoteEnv.revision ||
          (local.revision === remoteEnv.revision && local.updatedAt > remoteEnv.updatedAt);

        if (localIsAhead && (local.revision > 1 || manual)) {
          const env = await encryptPayload(local, passphraseRef.current, {
            revision: local.revision,
            updatedAt: local.updatedAt,
            deviceId: deviceMeta.deviceId,
          });
          await fetch(relayApiUrl('/api/sync/push'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...getChannelAuthHeaders(creds?.channelAuthToken),
            },
            body: JSON.stringify({ channelId, envelope: env }),
          });
          setLastSyncedAt(new Date().toISOString());
          void refreshStorageStats();
          if (manual) {
            showToast(`Đã đồng bộ lên máy chủ (Rev #${local.revision}).`);
          }
          return;
        }

        setLastSyncedAt(new Date().toISOString());
        void refreshStorageStats();
        if (manual) {
          showToast(`Dữ liệu đã đồng bộ mới nhất với trang web (Rev #${local.revision}).`);
        }
      } catch {
        if (manual) showToast('Kiểm tra đồng bộ thất bại. Đang giữ bản ngoại tuyến.');
      } finally {
        if (manual) setSyncRelayBusy(false);
      }
    },
    [vaultReady, isOnline, e2eeLocked, deviceMeta.deviceId, showToast, relayApiUrl, refreshStorageStats]
  );

  // Automatic relay reconciliation on boot, reconnect, tab focus, and 15s active-tab polling fallback
  useEffect(() => {
    if (!vaultReady || !isOnline || e2eeLocked) return;
    reconcileWithRelay(false);

    const onVisibleOrFocus = () => {
      if (document.visibilityState === 'visible') {
        reconcileWithRelay(false);
      }
    };
    window.addEventListener('focus', onVisibleOrFocus);
    document.addEventListener('visibilitychange', onVisibleOrFocus);
    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        reconcileWithRelay(false);
      }
    }, 15000);
    return () => {
      window.removeEventListener('focus', onVisibleOrFocus);
      document.removeEventListener('visibilitychange', onVisibleOrFocus);
      window.clearInterval(pollInterval);
    };
  }, [vaultReady, isOnline, e2eeLocked, vaultPassphrase, remoteRelayUrl, reconcileWithRelay]);

  // Real-time Server SSE Stream for cross-device E2EE ciphertext sync
  useEffect(() => {
    if (!vaultReady || !isOnline || e2eeLocked) {
      setSseConnected(false);
      return;
    }

    let es: EventSource | null = null;
    let cancelled = false;

    (async () => {
      const creds =
        (await configureActiveChannelCredentials(vaultPassphrase, remoteRelayUrl)) ||
        getActiveChannelCredentials();
      const channelId = creds?.channelId || (await deriveSyncChannelId(vaultPassphrase));
      if (cancelled) return;
      const authParam = creds?.channelAuthToken
        ? `&auth=${encodeURIComponent(creds.channelAuthToken)}`
        : '';
      es = new EventSource(relayApiUrl(`/api/sync/stream?channelId=${channelId}${authParam}`));
      es.addEventListener('connected', () => {
        setSseConnected(true);
      });
      es.addEventListener('sync', async (evt) => {
        setSseConnected(true);
        try {
          const payload = JSON.parse((evt as MessageEvent).data);
          const env = payload.envelope as EncryptedEnvelope;
          if (
            !env ||
            env.revision < stateRef.current.revision ||
            (env.revision === stateRef.current.revision &&
              env.updatedAt <= stateRef.current.updatedAt)
          ) {
            return;
          }
          const raw = await decryptPayload<PMSState>(env, passphraseRef.current);
          const { state: decrypted } = migratePMSState(raw);
          setState(decrypted);
          await saveEncryptedVault(env);
          setLastSyncedAt(env.updatedAt);
          if (env.deviceId !== deviceMeta.deviceId) {
            showToast(`Đã đồng bộ từ thiết bị khác (Rev #${env.revision}).`);
          }
        } catch {
          // ignore mismatched passphrase or malformed message
        }
      });
      es.onerror = () => {
        setSseConnected(false);
      };
    })();

    return () => {
      cancelled = true;
      es?.close();
      setSseConnected(false);
    };
  }, [
    vaultReady,
    isOnline,
    e2eeLocked,
    vaultPassphrase,
    remoteRelayUrl,
    deviceMeta.deviceId,
    showToast,
    relayApiUrl,
  ]);

  // Flush offline outbox automatically when back online
  useEffect(() => {
    if (!isOnline || e2eeLocked || outbox.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        await flushBlobOutbox();
        const env = await encryptPayload(stateRef.current, passphraseRef.current, {
          revision: stateRef.current.revision,
          updatedAt: stateRef.current.updatedAt,
          deviceId: deviceMeta.deviceId,
        });
        const creds =
          (await configureActiveChannelCredentials(
            passphraseRef.current,
            remoteRelayUrlRef.current
          )) || getActiveChannelCredentials();
        const channelId =
          creds?.channelId || (await deriveSyncChannelId(passphraseRef.current));
        const res = await fetch(relayApiUrl('/api/sync/push'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getChannelAuthHeaders(creds?.channelAuthToken),
          },
          body: JSON.stringify({ channelId, envelope: env }),
        });
        if (res.ok && !cancelled) {
          if (getDriveAccessToken()) {
            await writeSyncEnvelopeToDrive(env);
          }
          await clearOutboxMutations();
          setOutbox([]);
          setLastSyncedAt(new Date().toISOString());
          void refreshStorageStats();
          showToast('Đã đồng bộ toàn bộ thay đổi ngoại tuyến lên đám mây.');
        }
      } catch {
        // Keep in outbox to retry on next reconnect
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isOnline,
    e2eeLocked,
    outbox.length,
    deviceMeta.deviceId,
    showToast,
    relayApiUrl,
    refreshStorageStats,
  ]);

  // Auto-logout if active user was removed or lost valid email via remote sync
  useEffect(() => {
    if (!vaultReady || e2eeLocked || authUserId === null) return;
    const stillValid = state.users.some(
      (u) => u.id === authUserId && typeof u.email === 'string' && isValidEmail(u.email)
    );
    if (!stillValid) {
      setAuthUserId(null);
      authUserIdRef.current = null;
      setAccountModalOpen(false);
      setSettingsOpen(false);
      setCreateProjectOpen(false);
      setSearchOpen(false);
      setUserMenuOpen(false);
      clearServerSession();
      saveAuthSession(null);
      showToast('Phiên đăng nhập đã kết thúc do tài khoản bị xóa hoặc thu hồi email.');
    }
  }, [vaultReady, e2eeLocked, authUserId, state.users, showToast]);

  // Smart Push Notifications watcher
  useEffect(() => {
    const alerts = generateSmartAlerts(state);
    if (seenAlertsRef.current.size === 0) {
      alerts.forEach((a) => seenAlertsRef.current.add(a.id));
      return;
    }
    for (const al of alerts) {
      if (!seenAlertsRef.current.has(al.id)) {
        seenAlertsRef.current.add(al.id);
        dispatchSmartPushNotification(al, {
          notificationsEnabled: state.layout.notificationsEnabled,
          notifyOnCriticalOnly: state.layout.notifyOnCriticalOnly,
          quietHoursEnabled: state.layout.quietHoursEnabled,
        });
      }
    }
  }, [state]);

  // Central state commit pipeline (E2EE encrypt -> IndexedDB -> BroadcastChannel -> SSE Relay -> Drive AppData)
  const commitState = useCallback(
    async (updater: (prev: PMSState) => PMSState, summary: string) => {
      const nextRaw = updater(stateRef.current);
      const next: PMSState = {
        ...nextRaw,
        revision: stateRef.current.revision + 1,
        updatedAt: new Date().toISOString(),
      };
      setState(next);

      const env = await encryptPayload(next, passphraseRef.current, {
        revision: next.revision,
        updatedAt: next.updatedAt,
        deviceId: deviceMeta.deviceId,
      });
      await saveEncryptedVault(env);
      bcRef.current?.postMessage(env);

      if (isOnline) {
        try {
          await flushBlobOutbox();
          const creds =
            (await configureActiveChannelCredentials(
              passphraseRef.current,
              remoteRelayUrlRef.current
            )) || getActiveChannelCredentials();
          const channelId =
            creds?.channelId || (await deriveSyncChannelId(passphraseRef.current));
          const pushRes = await fetch(relayApiUrl('/api/sync/push'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...getChannelAuthHeaders(creds?.channelAuthToken),
            },
            body: JSON.stringify({ channelId, envelope: env }),
          });
          if (!pushRes.ok) {
            throw new Error(`HTTP ${pushRes.status}`);
          }
          setLastSyncedAt(new Date().toISOString());
          void refreshStorageStats();
        } catch {
          const item: OutboxMutation = {
            id: `mut-${Date.now()}`,
            createdAt: new Date().toISOString(),
            summary,
            revision: next.revision,
          };
          await queueOutboxMutation(item);
          setOutbox((prev) => [...prev, item]);
        }

        if (getDriveAccessToken()) {
          if (driveSyncTimerRef.current) clearTimeout(driveSyncTimerRef.current);
          driveSyncTimerRef.current = setTimeout(async () => {
            try {
              await writeSyncEnvelopeToDrive(env);
              setLastSyncedAt(new Date().toISOString());
            } catch {
              // Ignore transient Drive background errors
            }
          }, 1200);
        }
      } else {
        const item: OutboxMutation = {
          id: `mut-${Date.now()}`,
          createdAt: new Date().toISOString(),
          summary,
          revision: next.revision,
        };
        await queueOutboxMutation(item);
        setOutbox((prev) => [...prev, item]);
      }
    },
    [deviceMeta.deviceId, isOnline, relayApiUrl, refreshStorageStats]
  );

  // Domain action handlers
  const handleFormAction = (
    formId: string,
    action: 'ok' | 'back' | 'no' | 're',
    note: string = ''
  ) => {
    const dateIso = getCurrentDateIso();
    const check = performFormActionWithPermission(getActorState(), formId, action, note, dateIso);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = performFormActionWithPermission(
          getActorState(prev),
          formId,
          action,
          note,
          dateIso
        );
        return res.ok ? res.state : prev;
      },
      `Cập nhật hồ sơ ${formId}`
    );
    if (
      check.form.bm === '9.1' &&
      action === 'ok' &&
      check.state.projects.some(
        (p) => p.code === check.form.pj && p.tt !== stateRef.current.projects.find((old) => old.code === p.code)?.tt
      )
    ) {
      showToast(
        `Đã phê duyệt hoàn tất ${check.form.id} và tự động cập nhật lũy kế giải ngân dự án ${check.form.pj} (+${check.form.amt} tỷ).`
      );
    }
  };

  const handleCreateForm = (input: {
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
  }) => {
    const payload = { ...input, dateIso: getCurrentDateIso() };
    const check = createFormWithPermission(getActorState(), payload);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = createFormWithPermission(getActorState(prev), payload);
        return res.ok ? res.state : prev;
      },
      `Tạo hồ sơ ${input.bm}`
    );
    showToast(
      input.submitImmediately
        ? 'Đã lập hồ sơ kèm tài liệu và trình phê duyệt.'
        : 'Đã lưu nháp hồ sơ mới vào kho mã hóa.'
    );
  };

  const handleAttachFormFiles = (formId: string, attachments: FormAttachment[]) => {
    if (attachments.length === 0) return;
    const dateIso = getCurrentDateIso();
    const check = attachFormFilesWithPermission(getActorState(), formId, attachments, dateIso);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = attachFormFilesWithPermission(
          getActorState(prev),
          formId,
          attachments,
          dateIso
        );
        return res.ok ? res.state : prev;
      },
      `Đính kèm tệp vào hồ sơ ${formId}`
    );
    showToast(`Đã đính kèm ${attachments.length} tệp vào hồ sơ ${formId}.`);
  };

  const handleRemoveFormAttachment = (formId: string, attachmentId: string) => {
    const check = removeFormAttachmentWithPermission(getActorState(), formId, attachmentId);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    const removedBlobId = check.removed?.blobId;
    commitState(
      (prev) => {
        const res = removeFormAttachmentWithPermission(getActorState(prev), formId, attachmentId);
        return res.ok ? res.state : prev;
      },
      `Gỡ tệp khỏi hồ sơ ${formId}`
    );
    if (removedBlobId) {
      void deleteStoredBlob(removedBlobId);
    }
    showToast(`Đã xóa tệp đính kèm khỏi hồ sơ ${formId}.`);
  };

  const handleUpdateTaskProgress = (projectCode: string, taskIdx: number, percent: number) => {
    const res = updateProjectTaskScheduleWithPermission(getActorState(), projectCode, taskIdx, {
      p: percent,
    });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    commitState(
      (prev) => {
        const nextRes = updateProjectTaskScheduleWithPermission(
          getActorState(prev),
          projectCode,
          taskIdx,
          { p: percent }
        );
        return nextRes.ok ? nextRes.state : prev;
      },
      `Cập nhật tiến độ ${projectCode}`
    );
  };

  const handleUpdateTaskSchedule = (
    projectCode: string,
    taskIdx: number,
    patch: Partial<Pick<ProjectTask, 'n' | 'ps' | 'pe' | 'p' | 'ae' | 'detail'>>
  ): { ok: true } | { ok: false; error: string } => {
    const check = updateProjectTaskScheduleWithPermission(
      getActorState(),
      projectCode,
      taskIdx,
      patch
    );
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const nextRes = updateProjectTaskScheduleWithPermission(
          getActorState(prev),
          projectCode,
          taskIdx,
          patch
        );
        return nextRes.ok ? nextRes.state : prev;
      },
      `Điều chỉnh tiến độ ${projectCode}`
    );
    return { ok: true };
  };

  const handleAddProjectTask = (
    projectCode: string
  ): { ok: true } | { ok: false; error: string } => {
    const check = addProjectTaskWithPermission(getActorState(), projectCode);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const nextRes = addProjectTaskWithPermission(getActorState(prev), projectCode);
        return nextRes.ok ? nextRes.state : prev;
      },
      `Thêm hạng mục tiến độ ${projectCode}`
    );
    return { ok: true };
  };

  const handleRemoveProjectTask = (
    projectCode: string,
    taskIdx: number
  ): { ok: true } | { ok: false; error: string } => {
    const check = removeProjectTaskWithPermission(getActorState(), projectCode, taskIdx);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const nextRes = removeProjectTaskWithPermission(getActorState(prev), projectCode, taskIdx);
        return nextRes.ok ? nextRes.state : prev;
      },
      `Xóa hạng mục tiến độ ${projectCode}`
    );
    return { ok: true };
  };

  const handleReplaceProjectTasks = (
    projectCode: string,
    tasks: ProjectTask[]
  ): { ok: true } | { ok: false; error: string } => {
    const check = replaceProjectTasksWithPermission(getActorState(), projectCode, tasks);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const nextRes = replaceProjectTasksWithPermission(getActorState(prev), projectCode, tasks);
        return nextRes.ok ? nextRes.state : prev;
      },
      `Cập nhật bảng tiến độ Excel ${projectCode}`
    );
    return { ok: true };
  };

  const handleUpdateFinancial = (
    projectCode: string,
    field: 'tmdt' | 'bud' | 'hd' | 'nt' | 'tt' | 'fc',
    value: number
  ) => {
    const check = updateProjectFinancialWithPermission(getActorState(), projectCode, field, value);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = updateProjectFinancialWithPermission(
          getActorState(prev),
          projectCode,
          field,
          value
        );
        return res.ok ? res.state : prev;
      },
      `Cập nhật tài chính ${projectCode}`
    );
  };

  const handleAddDocument = (doc: AIDocument): { ok: true } | { ok: false; error: string } => {
    const check = addDocumentWithPermission(getActorState(), doc);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = addDocumentWithPermission(getActorState(prev), doc);
        return res.ok ? res.state : prev;
      },
      `Lưu tài liệu ${doc.fileName}`
    );
    showToast(`Đã lưu tài liệu "${doc.fileName}".`);
    return { ok: true };
  };

  const handleDeleteDocument = (docId: string): { ok: true } | { ok: false; error: string } => {
    const check = deleteDocumentWithPermission(getActorState(), docId);
    if (!check.ok) return { ok: false, error: check.error };
    const targetDoc = stateRef.current.documents.find((d) => d.id === docId);
    commitState(
      (prev) => {
        const res = deleteDocumentWithPermission(getActorState(prev), docId);
        return res.ok ? res.state : prev;
      },
      `Xóa tài liệu ${docId}`
    );
    if (targetDoc?.blobId) {
      void deleteStoredBlob(targetDoc.blobId);
    }
    showToast('Đã xóa tài liệu khỏi kho lưu trữ.');
    return { ok: true };
  };

  const handleAddLog = (input: {
    pj: string;
    d: string;
    w: string;
    crew: number;
    work: string;
    issue: string;
    attachments?: FormAttachment[];
  }) => {
    const check = addLogWithPermission(getActorState(), input);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = addLogWithPermission(getActorState(prev), input);
        return res.ok ? res.state : prev;
      },
      `Ghi nhật ký ${input.pj}`
    );
    showToast(
      input.attachments && input.attachments.length > 0
        ? `Đã ghi nhật ký ${input.pj} kèm ${input.attachments.length} tệp đính kèm.`
        : `Đã ghi nhật ký thi công ${input.pj}.`
    );
  };

  const handleConfirmLog = (logId: string) => {
    const check = confirmLogWithPermission(getActorState(), logId);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = confirmLogWithPermission(getActorState(prev), logId);
        return res.ok ? res.state : prev;
      },
      `Xác nhận nhật ký ${logId}`
    );
  };

  const handleAttachLogFiles = (logId: string, attachments: FormAttachment[]) => {
    if (attachments.length === 0) return;
    const check = attachLogFilesWithPermission(getActorState(), logId, attachments);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = attachLogFilesWithPermission(getActorState(prev), logId, attachments);
        return res.ok ? res.state : prev;
      },
      `Đính kèm tệp vào nhật ký ${logId}`
    );
    showToast(`Đã đính kèm ${attachments.length} tệp vào nhật ký ${logId}.`);
  };

  const handleRemoveLogAttachment = (logId: string, attachmentId: string) => {
    const check = removeLogAttachmentWithPermission(getActorState(), logId, attachmentId);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    const removedBlobId = check.removed?.blobId;
    commitState(
      (prev) => {
        const res = removeLogAttachmentWithPermission(getActorState(prev), logId, attachmentId);
        return res.ok ? res.state : prev;
      },
      `Xóa tệp khỏi nhật ký ${logId}`
    );
    if (removedBlobId) {
      void deleteStoredBlob(removedBlobId);
    }
    showToast(`Đã xóa tệp đính kèm khỏi nhật ký ${logId}.`);
  };

  const handleAddRisk = (input: {
    pj: string;
    ty: RiskItem['ty'];
    t: string;
    lv: RiskItem['lv'];
    amt: number;
  }) => {
    const check = addRiskWithPermission(getActorState(), input);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = addRiskWithPermission(getActorState(prev), input);
        return res.ok ? res.state : prev;
      },
      `Thêm ${input.ty} ${input.pj}`
    );
  };

  const handleResolveRisk = (id: number) => {
    const check = resolveRiskWithPermission(getActorState(), id);
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    commitState(
      (prev) => {
        const res = resolveRiskWithPermission(getActorState(prev), id);
        return res.ok ? res.state : prev;
      },
      `Xử lý rủi ro #${id}`
    );
  };

  const handleCreateProject = (
    input: CreateProjectInput
  ): { ok: true } | { ok: false; error: string } => {
    const check = createProjectWithPermission(getActorState(), input);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = createProjectWithPermission(getActorState(prev), input);
        return res.ok ? res.state : prev;
      },
      `Tạo dự án ${check.project.code}`
    );
    showToast(`Đã tạo dự án ${check.project.code} – ${check.project.name}.`);
    if (route.view === 'proj') {
      navigate(`proj:${check.project.code}:td`);
    }
    return { ok: true };
  };

  const handleAddUser = (
    name: string,
    email: string,
    role: RoleCode,
    pj: string[],
    phone?: string,
    department?: string
  ): { ok: true } | { ok: false; error: string } => {
    const check = createUserWithPermission(getActorState(), {
      name,
      email,
      role,
      pj,
      phone,
      department,
    });
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = createUserWithPermission(getActorState(prev), {
          name,
          email,
          role,
          pj,
          phone,
          department,
        });
        return res.ok ? res.state : prev;
      },
      `Thêm nhân sự ${check.user.name}`
    );
    showToast(`Đã tạo nhân sự mới: ${check.user.name} (${check.user.email}).`);
    return { ok: true };
  };

  const handleUpdateUserProjects = (
    targetUserId: number,
    pj: string[]
  ): { ok: true } | { ok: false; error: string } => {
    const check = updateUserProjectsWithPermission(getActorState(), targetUserId, pj);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = updateUserProjectsWithPermission(getActorState(prev), targetUserId, pj);
        return res.ok ? res.state : prev;
      },
      `Cập nhật phân công nhân sự #${targetUserId}`
    );
    showToast('Đã cập nhật phân công dự án cho nhân sự.');
    return { ok: true };
  };

  const handleUpdateUserByAdmin = (
    targetUserId: number,
    patch: { name?: string; email?: string; phone?: string; department?: string }
  ): { ok: true } | { ok: false; error: string } => {
    const check = updateUserByAdminWithPermission(getActorState(), targetUserId, patch);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = updateUserByAdminWithPermission(getActorState(prev), targetUserId, patch);
        return res.ok ? res.state : prev;
      },
      `Cập nhật thông tin nhân sự #${targetUserId}`
    );
    showToast(`Đã cập nhật thông tin cho "${check.user.name}".`);
    return { ok: true };
  };

  const handleResetUserPassword = (
    targetUserId: number
  ): { ok: true } | { ok: false; error: string } => {
    const check = resetUserPasswordByAdminWithPermission(getActorState(), targetUserId);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = resetUserPasswordByAdminWithPermission(getActorState(prev), targetUserId);
        return res.ok ? res.state : prev;
      },
      `Đặt lại mật khẩu nhân sự #${targetUserId}`
    );
    showToast(`Đã đặt lại mật khẩu của "${check.user.name}" về mặc định.`);
    return { ok: true };
  };

  const handleDeleteUser = (
    targetUserId: number
  ): { ok: true } | { ok: false; error: string } => {
    const check = deleteUserWithPermission(getActorState(), targetUserId);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = deleteUserWithPermission(getActorState(prev), targetUserId);
        return res.ok ? res.state : prev;
      },
      `Xóa nhân sự ${check.deletedUser.name}`
    );
    showToast(`Đã xóa nhân sự "${check.deletedUser.name}".`);
    return { ok: true };
  };

  const handleSetUserProjectPermissions = (
    targetUserId: number,
    projectCode: string,
    nextPartial: Partial<ProjectPermissionSet>
  ): { ok: true } | { ok: false; error: string } => {
    const check = setUserProjectPermissionsWithPermission(
      getActorState(),
      targetUserId,
      projectCode,
      nextPartial
    );
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = setUserProjectPermissionsWithPermission(
          getActorState(prev),
          targetUserId,
          projectCode,
          nextPartial
        );
        return res.ok ? res.state : prev;
      },
      `Phân quyền ${projectCode} cho nhân sự #${targetUserId}`
    );
    return { ok: true };
  };

  const handleSetUserBulkProjectPermissions = (
    targetUserId: number,
    projectCodes: string[],
    perm: ProjectPermissionSet
  ): { ok: true } | { ok: false; error: string } => {
    const check = setUserBulkProjectPermissionsWithPermission(
      getActorState(),
      targetUserId,
      projectCodes,
      perm
    );
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = setUserBulkProjectPermissionsWithPermission(
          getActorState(prev),
          targetUserId,
          projectCodes,
          perm
        );
        return res.ok ? res.state : prev;
      },
      `Phân quyền hàng loạt cho nhân sự #${targetUserId}`
    );
    showToast('Đã cập nhật ma trận phân quyền chi tiết.');
    return { ok: true };
  };

  const handleSetUserFolderPermissions = (
    targetUserId: number,
    folderId: DocumentFolderId,
    nextPartial: Partial<DocumentFolderPermissionSet>
  ): { ok: true } | { ok: false; error: string } => {
    const check = setUserFolderPermissionsWithPermission(
      getActorState(),
      targetUserId,
      folderId,
      nextPartial
    );
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = setUserFolderPermissionsWithPermission(
          getActorState(prev),
          targetUserId,
          folderId,
          nextPartial
        );
        return res.ok ? res.state : prev;
      },
      `Phân quyền thư mục ${folderId} cho nhân sự #${targetUserId}`
    );
    return { ok: true };
  };

  const handleSetUserBulkFolderPermissions = (
    targetUserId: number,
    folderIds: DocumentFolderId[],
    perm: DocumentFolderPermissionSet
  ): { ok: true } | { ok: false; error: string } => {
    const check = setUserBulkFolderPermissionsWithPermission(
      getActorState(),
      targetUserId,
      folderIds,
      perm
    );
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = setUserBulkFolderPermissionsWithPermission(
          getActorState(prev),
          targetUserId,
          folderIds,
          perm
        );
        return res.ok ? res.state : prev;
      },
      `Phân quyền hàng loạt thư mục cho nhân sự #${targetUserId}`
    );
    showToast('Đã cập nhật phân quyền thư mục tài liệu.');
    return { ok: true };
  };

  const handleDeleteProject = (
    projectCode: string
  ): { ok: true } | { ok: false; error: string } => {
    const check = deleteProjectWithPermission(getActorState(), projectCode);
    if (!check.ok) return { ok: false, error: check.error };
    const upperCode = projectCode.trim().toUpperCase();
    const orphanBlobIds = new Set<string>();
    stateRef.current.documents.forEach((d) => {
      if (d.projectCode.toUpperCase() === upperCode && d.blobId) orphanBlobIds.add(d.blobId);
    });
    stateRef.current.forms.forEach((f) => {
      if (f.pj.toUpperCase() === upperCode) {
        (f.attachments || []).forEach((a) => {
          if (a.blobId) orphanBlobIds.add(a.blobId);
        });
      }
    });
    stateRef.current.logs.forEach((l) => {
      if (l.pj.toUpperCase() === upperCode) {
        (l.attachments || []).forEach((a) => {
          if (a.blobId) orphanBlobIds.add(a.blobId);
        });
      }
    });
    commitState(
      (prev) => {
        const res = deleteProjectWithPermission(getActorState(prev), projectCode);
        return res.ok ? res.state : prev;
      },
      `Xóa dự án ${check.deletedCode}`
    );
    orphanBlobIds.forEach((bid) => {
      void deleteStoredBlob(bid);
    });
    showToast(`Đã xóa dự án ${check.deletedCode}.`);
    navigate('dash');
    return { ok: true };
  };

  const handleLogin = async (
    emailInput: string,
    passwordInput: string,
    rememberDevice: boolean
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    const authRes = await authenticateUserByEmail(
      stateRef.current.users,
      emailInput,
      passwordInput
    );
    if (!authRes.ok) {
      void commitState(
        (prev) =>
          recordAccessLog(prev, {
            userEmail: emailInput.trim().toLowerCase(),
            action: 'login_failed',
            note: authRes.error,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
          }).state,
        'Ghi nhận đăng nhập thất bại'
      );
      return authRes;
    }

    authUserIdRef.current = authRes.user.id;
    setAuthUserId(authRes.user.id);
    if (rememberDevice) {
      await saveAuthSession({
        userId: authRes.user.id,
        email: authRes.user.email || emailInput.trim().toLowerCase(),
        loggedInAt: new Date().toISOString(),
      });
    } else {
      await saveAuthSession(null);
    }
    await syncServerSessionFromUser(authRes.user, {
      passphrase: passphraseRef.current,
      relayBaseUrl: remoteRelayUrlRef.current,
    });
    void commitState(
      (prev) =>
        recordAccessLog(prev, {
          userId: authRes.user.id,
          userName: authRes.user.name,
          userEmail: authRes.user.email || emailInput.trim().toLowerCase(),
          role: authRes.user.role,
          action: 'login_success',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
        }).state,
      `Đăng nhập: ${authRes.user.name}`
    );
    showToast(`Đăng nhập thành công: ${authRes.user.name}.`);
    return { ok: true };
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    setAccountModalOpen(false);
    setSettingsOpen(false);
    setCreateProjectOpen(false);
    setSearchOpen(false);
    setMobileMoreOpen(false);

    if (authUser) {
      await commitState(
        (prev) =>
          recordAccessLog(prev, {
            userId: authUser.id,
            userName: authUser.name,
            userEmail: authUser.email || '',
            role: authUser.role,
            action: 'logout',
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
          }).state,
        `Đăng xuất: ${authUser.name}`
      );
    }

    authUserIdRef.current = null;
    setAuthUserId(null);
    clearServerSession();
    await saveAuthSession(null);
    showToast('Đã đăng xuất khỏi tài khoản.');
  };

  const handleUpdateOwnProfile = (patch: {
    name: string;
    phone?: string;
    department?: string;
  }): { ok: true } | { ok: false; error: string } => {
    const uid = authUserIdRef.current;
    if (uid === null) return { ok: false, error: 'Chưa đăng nhập.' };
    const check = updateOwnProfile(stateRef.current, uid, patch);
    if (!check.ok) return { ok: false, error: check.error };
    commitState(
      (prev) => {
        const res = updateOwnProfile(prev, uid, patch);
        return res.ok ? res.state : prev;
      },
      `Cập nhật thông tin cá nhân ${check.user.name}`
    );
    showToast('Đã cập nhật thông tin cá nhân.');
    return { ok: true };
  };

  const handleChangeOwnPassword = async (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    const uid = authUserIdRef.current;
    if (uid === null) return { ok: false, error: 'Chưa đăng nhập.' };
    const target = stateRef.current.users.find((u) => u.id === uid);
    if (!target) return { ok: false, error: 'Không tìm thấy tài khoản.' };

    const validCurrent = await verifyUserPassword(target, currentPassword);
    if (!validCurrent) {
      return { ok: false, error: 'Mật khẩu hiện tại không chính xác.' };
    }
    if (newPassword.length < 6) {
      return { ok: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: 'Xác nhận mật khẩu mới không khớp.' };
    }
    if (newPassword === currentPassword) {
      return { ok: false, error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' };
    }
    if (target.mustChangePassword && newPassword === DEFAULT_USER_PASSWORD) {
      return { ok: false, error: 'Không được đặt lại mật khẩu khởi tạo mặc định.' };
    }

    const hashed = await hashUserPassword(newPassword);
    commitState(
      (prev) => {
        const res = setUserPasswordHash(prev, uid, hashed);
        return res.ok ? res.state : prev;
      },
      `Đổi mật khẩu tài khoản ${target.name}`
    );
    showToast('Đã đổi mật khẩu đăng nhập thành công.');
    return { ok: true };
  };

  const handleResetSeed = () => {
    const fresh = createSeedState();
    commitState(() => fresh, 'Đặt lại dữ liệu mẫu');
    if (authUserIdRef.current !== null && !fresh.users.some((u) => u.id === authUserIdRef.current)) {
      authUserIdRef.current = null;
      setAuthUserId(null);
      clearServerSession();
      saveAuthSession(null);
    }
    showToast('Đã khôi phục dữ liệu mẫu ban đầu.');
  };

  const handleUpdateLayout = (nextLayout: LayoutPreferences) => {
    commitState((prev) => ({ ...prev, layout: nextLayout }), 'Tùy chỉnh giao diện');
  };

  // E2EE & Google Drive handlers
  const handleChangePassphrase = async (newPassphrase: string) => {
    setVaultPassphrase(newPassphrase);
    passphraseRef.current = newPassphrase;
    await saveSyncSettings({
      remoteRelayUrl: remoteRelayUrlRef.current,
      rememberPassphrase: rememberPassphraseRef.current,
      savedPassphrase: rememberPassphraseRef.current ? newPassphrase : undefined,
    });
    const creds = await configureActiveChannelCredentials(newPassphrase, remoteRelayUrlRef.current);
    const env = await encryptPayload(stateRef.current, newPassphrase, {
      revision: stateRef.current.revision,
      updatedAt: stateRef.current.updatedAt,
      deviceId: deviceMeta.deviceId,
    });
    await saveEncryptedVault(env);
    if (isOnline) {
      const channelId = creds?.channelId || (await deriveSyncChannelId(newPassphrase));
      await fetch(relayApiUrl('/api/sync/push'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getChannelAuthHeaders(creds?.channelAuthToken),
        },
        body: JSON.stringify({ channelId, envelope: env }),
      }).catch(() => {});
      void refreshStorageStats();
    }
  };

  const handleToggleRememberPassphrase = async (remember: boolean) => {
    setRememberPassphrase(remember);
    rememberPassphraseRef.current = remember;
    await saveSyncSettings({
      remoteRelayUrl: remoteRelayUrlRef.current,
      rememberPassphrase: remember,
      savedPassphrase: remember ? passphraseRef.current : undefined,
    });
    showToast(
      remember
        ? 'Đã bật ghi nhớ khóa đồng bộ E2EE trên thiết bị này.'
        : 'Đã tắt ghi nhớ khóa E2EE (sẽ hỏi mật khẩu khi tải lại nếu đổi khóa mặc định).'
    );
  };

  const handleUpdateRemoteRelayUrl = async (rawUrl: string) => {
    const cleaned = rawUrl.trim() ? normalizeRemoteBaseUrl(rawUrl) : '';
    setRemoteRelayUrl(cleaned);
    remoteRelayUrlRef.current = cleaned;
    await configureActiveChannelCredentials(passphraseRef.current, cleaned);
    await saveSyncSettings({
      remoteRelayUrl: cleaned,
      rememberPassphrase: rememberPassphraseRef.current,
      savedPassphrase: rememberPassphraseRef.current ? passphraseRef.current : undefined,
    });
    if (cleaned) {
      showToast(`Đã cập nhật máy chủ đồng bộ từ xa: ${cleaned}`);
    } else {
      showToast('Đã chuyển đồng bộ về địa chỉ trang web hiện tại.');
    }
  };

  const handleLockVault = async () => {
    await saveSyncSettings({
      remoteRelayUrl: remoteRelayUrlRef.current,
      rememberPassphrase: false,
      savedPassphrase: undefined,
    });
    setRememberPassphrase(false);
    rememberPassphraseRef.current = false;
    const env = await loadEncryptedVault();
    setLockedEnvelope(env);
    setE2eeLocked(true);
  };

  const handleUnlockVault = async (pass: string): Promise<boolean> => {
    const targetEnv = lockedEnvelope || (await loadEncryptedVault());
    if (!targetEnv) return false;
    try {
      const raw = await decryptPayload<PMSState>(targetEnv, pass);
      const { state: decrypted } = migratePMSState(raw);
      setVaultPassphrase(pass);
      passphraseRef.current = pass;
      await configureActiveChannelCredentials(pass, remoteRelayUrlRef.current);
      if (rememberPassphraseRef.current) {
        await saveSyncSettings({
          remoteRelayUrl: remoteRelayUrlRef.current,
          rememberPassphrase: true,
          savedPassphrase: pass,
        });
      }
      setState(decrypted);
      setE2eeLocked(false);
      setLockedEnvelope(null);
      setUnlockError(null);
      const savedAuth = await loadAuthSession();
      if (savedAuth) {
        const validUser = decrypted.users.find(
          (u) => u.id === savedAuth.userId && typeof u.email === 'string' && isValidEmail(u.email)
        );
        if (validUser) {
          authUserIdRef.current = validUser.id;
          setAuthUserId(validUser.id);
          void syncServerSessionFromUser(validUser, {
            passphrase: pass,
            relayBaseUrl: remoteRelayUrlRef.current,
          });
        } else {
          await saveAuthSession(null);
        }
      }
      return true;
    } catch {
      setUnlockError('Sai mật khẩu mã hóa đầu cuối.');
      return false;
    }
  };

  const handleGoogleSignIn = async () => {
    setDriveBusy(true);
    setDriveMessage(null);
    try {
      const { user } = await signInWithGoogleDrive();
      setGoogleUser(user);
      setHasDriveToken(true);
      const backups = await listDriveBackups();
      setDriveBackups(backups);
      setDriveMessage('Đã kết nối Google Drive thành công.');
    } catch (err) {
      setDriveMessage(err instanceof Error ? err.message : 'Đăng nhập Google Drive thất bại.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleDrive();
    setGoogleUser(null);
    setHasDriveToken(false);
    setDriveBackups([]);
    setDriveMessage('Đã ngắt kết nối Google Drive.');
  };

  const handleSyncDriveNow = async () => {
    setDriveBusy(true);
    setDriveMessage(null);
    try {
      const remoteEnv = await readSyncEnvelopeFromDrive();
      if (remoteEnv && remoteEnv.revision > stateRef.current.revision) {
        const raw = await decryptPayload<PMSState>(remoteEnv, passphraseRef.current);
        const { state: decrypted } = migratePMSState(raw);
        setState(decrypted);
        await saveEncryptedVault(remoteEnv);
        setLastSyncedAt(remoteEnv.updatedAt);
        setDriveMessage(`Đã tải bản đồng bộ mới hơn từ Drive (Rev #${remoteEnv.revision}).`);
      } else {
        const localEnv = await encryptPayload(stateRef.current, passphraseRef.current, {
          revision: stateRef.current.revision,
          updatedAt: stateRef.current.updatedAt,
          deviceId: deviceMeta.deviceId,
        });
        await writeSyncEnvelopeToDrive(localEnv);
        setLastSyncedAt(new Date().toISOString());
        setDriveMessage(`Đã đẩy dữ liệu mã hóa (Rev #${localEnv.revision}) lên Google Drive.`);
      }
      const backups = await listDriveBackups();
      setDriveBackups(backups);
    } catch (err) {
      setDriveMessage(err instanceof Error ? err.message : 'Đồng bộ Drive gặp lỗi.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleCreateDriveBackup = async (label: string) => {
    setDriveBusy(true);
    setDriveMessage(null);
    try {
      const env = await encryptPayload(stateRef.current, passphraseRef.current, {
        revision: stateRef.current.revision,
        updatedAt: stateRef.current.updatedAt,
        deviceId: deviceMeta.deviceId,
      });
      const created = await createDriveBackup(label, env);
      setDriveBackups((prev) => [created, ...prev]);
      setDriveMessage(`Đã tạo bản sao lưu mã hóa "${created.name}" trên Google Drive.`);
    } catch (err) {
      setDriveMessage(err instanceof Error ? err.message : 'Tạo bản sao lưu Drive thất bại.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleRestoreDriveBackup = async (file: DriveBackupFile) => {
    setDriveBusy(true);
    setDriveMessage(null);
    try {
      const env = await downloadDriveBackup(file.id);
      const raw = await decryptPayload<PMSState>(env, passphraseRef.current);
      const { state: decrypted } = migratePMSState(raw);
      setState(decrypted);
      await saveEncryptedVault(env);
      setLastSyncedAt(new Date().toISOString());
      setDriveMessage(`Đã giải mã và khôi phục thành công từ "${file.name}".`);
    } catch (err) {
      setDriveMessage(err instanceof Error ? err.message : 'Khôi phục thất bại.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDeleteDriveBackup = async (file: DriveBackupFile) => {
    setDriveBusy(true);
    setDriveMessage(null);
    try {
      await deleteDriveBackup(file.id);
      setDriveBackups((prev) => prev.filter((b) => b.id !== file.id));
      setDriveMessage(`Đã xóa bản sao lưu "${file.name}" khỏi Google Drive.`);
    } catch (err) {
      setDriveMessage(err instanceof Error ? err.message : 'Xóa bản sao lưu thất bại.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleExportLocalEncrypted = async () => {
    const env = await encryptPayload(stateRef.current, passphraseRef.current, {
      revision: stateRef.current.revision,
      updatedAt: stateRef.current.updatedAt,
      deviceId: deviceMeta.deviceId,
    });
    const blob = new Blob([JSON.stringify(env, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PMS_Backup_Rev${env.revision}.pmsenc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLocalEncrypted = async (env: EncryptedEnvelope) => {
    const raw = await decryptPayload<PMSState>(env, passphraseRef.current);
    const { state: decrypted } = migratePMSState(raw);
    setState(decrypted);
    await saveEncryptedVault(env);
    setLastSyncedAt(new Date().toISOString());
  };

  const navItems: Array<{ id: NavView; label: string; Icon: React.ElementType }> = [
    { id: 'dash', label: 'Tổng quan', Icon: LayoutDashboard },
    { id: 'proj', label: 'Dự án', Icon: FolderKanban },
    { id: 'forms', label: 'Hồ sơ & phê duyệt', Icon: FileCheck2 },
    { id: 'docs', label: 'Tài liệu AI', Icon: Sparkles },
    { id: 'log', label: 'Nhật ký', Icon: BookOpen },
    { id: 'risk', label: 'Rủi ro & phát sinh', Icon: AlertTriangle },
    { id: 'sync', label: 'Đồng bộ & Drive', Icon: Cloud },
    { id: 'users', label: 'Người dùng', Icon: Users },
  ];

  const currentNavLabel = navItems.find((n) => n.id === route.view)?.label || 'Tổng quan';
  const alertCount = generateSmartAlerts(state).length;
  const isDarkActive =
    state.layout.theme === 'dark' ||
    (state.layout.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  // If E2EE Vault is locked, show dedicated unlock gate
  if (e2eeLocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef0ed] p-4 dark:bg-[#10171d]">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#18222b]">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#e6f1ef] text-[#0b6b63] dark:bg-[#17302f] dark:text-[#3fb6a8]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100">
            Kho dữ liệu PMS đang khóa (E2EE)
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Dữ liệu ngoại tuyến được bảo vệ bằng mã hóa đầu cuối AES-256-GCM. Nhập mật khẩu khóa để giải mã phiên làm việc.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await handleUnlockVault(unlockInput);
            }}
            className="mt-4 space-y-3"
          >
            <input
              type="password"
              autoFocus
              value={unlockInput}
              onChange={(e) => setUnlockInput(e.target.value)}
              placeholder="Nhập mật khẩu mã hóa đầu cuối..."
              aria-label="Mật khẩu mã hóa đầu cuối"
              className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            />
            {unlockError && <p className="text-xs font-medium text-red-600">{unlockError}</p>}
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
            >
              Mở khóa kho dữ liệu
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Wait briefly for encrypted vault + session check before rendering gate
  if (!vaultReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef0ed] p-4 text-sm font-medium text-slate-600 dark:bg-[#10171d] dark:text-slate-300">
        Đang khởi tạo phiên bảo mật PMS...
      </div>
    );
  }

  // Dedicated pre-home Authentication Gate
  if (!authUser) {
    return (
      <LoginView
        users={state.users}
        isOnline={isOnline}
        syncBusy={syncRelayBusy}
        onRefreshUsers={() => reconcileWithRelay(true)}
        onLogin={handleLogin}
      />
    );
  }

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-[#eef0ed] text-[#1d2733] dark:bg-[#10171d] dark:text-[#e6ebef]">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-slate-200 bg-[#16212b] text-slate-100 transition-all md:flex ${
          state.layout.sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-800 px-3.5">
          {!state.layout.sidebarCollapsed && (
            <span className="truncate font-display text-sm font-bold tracking-tight text-white">
              PMS · Quản trị đầu tư
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              handleUpdateLayout({
                ...state.layout,
                sidebarCollapsed: !state.layout.sidebarCollapsed,
              })
            }
            aria-label={state.layout.sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            {state.layout.sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-2.5" aria-label="Điều hướng chính">
          {navItems.map(({ id, label, Icon }) => {
            const active = route.view === id;
            return (
              <a
                key={id}
                href={`#${id}`}
                title={label}
                className={`flex min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-[#0b6b63] text-white'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!state.layout.sidebarCollapsed && <span className="truncate">{label}</span>}
              </a>
            );
          })}
        </nav>

        {!state.layout.sidebarCollapsed && (
          <div className="border-t border-slate-800 p-3 text-xs text-slate-400">
            <div className="flex items-center gap-2 font-medium text-slate-200">
              {isOnline ? (
                <Cloud className="h-3.5 w-3.5 text-[#3fb6a8]" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>{isOnline ? 'Trực tuyến · E2EE' : 'Ngoại tuyến · Cục bộ'}</span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400">
              Rev #{state.revision} · {outbox.length} chờ đồng bộ
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Desktop & Mobile) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-md sm:gap-3 sm:px-4 dark:border-slate-800 dark:bg-[#16212b]/95">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden text-slate-400 sm:inline">PMS</span>
            <span className="hidden text-slate-400 sm:inline" aria-hidden="true">
              /
            </span>
            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {currentNavLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm ngữ cảnh"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 transition hover:border-[#0b6b63] hover:text-slate-900 sm:px-3 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300 dark:hover:border-[#3fb6a8] dark:hover:text-white"
            >
              <Search className="h-4 w-4" />
              <span className="hidden sm:inline">Tìm ngữ cảnh...</span>
              <span className="hidden rounded border border-slate-300 px-1 font-mono text-[10px] text-slate-400 lg:inline dark:border-slate-600">
                Ctrl+K
              </span>
            </button>

            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-label="Menu tài khoản cá nhân"
                aria-expanded={userMenuOpen}
                className="flex min-h-[40px] max-w-[175px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 transition hover:border-[#0b6b63] sm:max-w-[250px] dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:hover:border-[#3fb6a8]"
              >
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#0b6b63] text-[11px] font-bold text-white dark:bg-[#3fb6a8] dark:text-slate-950">
                  {authUser.name.trim().split(/\s+/).slice(-1)[0]?.[0]?.toUpperCase() || 'U'}
                  {(authUser.mustChangePassword || !authUser.passwordHash) && (
                    <span
                      className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-500 dark:border-[#10171d]"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="hidden min-w-0 truncate sm:inline">
                  {authUser.name}
                  <span className="ml-1 font-normal text-slate-500 dark:text-slate-400">
                    · {ROLES[authUser.role]}
                  </span>
                </span>
                <span className="truncate sm:hidden">{authUser.name.split(' ').slice(-1)[0]}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 z-50 mt-2 w-64 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#18222b]">
                  <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#10171d]">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {authUser.name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-[#0b6b63] dark:text-[#3fb6a8]">
                      {authUser.email}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {ROLES[authUser.role]}
                    </div>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setAccountModalTab('profile');
                        setAccountModalOpen(true);
                      }}
                      className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <UserIcon className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                      Thông tin cá nhân
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setAccountModalTab('password');
                        setAccountModalOpen(true);
                      }}
                      className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center gap-2">
                        <KeyRound className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                        Đổi mật khẩu
                      </span>
                      {(authUser.mustChangePassword || !authUser.passwordHash) && (
                        <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          Mặc định
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setSettingsOpen(true);
                      }}
                      className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                      Cài đặt & Phân quyền
                    </button>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Đăng xuất
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                handleUpdateLayout({
                  ...state.layout,
                  theme: isDarkActive ? 'light' : 'dark',
                })
              }
              aria-label={isDarkActive ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
              className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 sm:flex dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isDarkActive ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Cài đặt bố cục và thông báo thông minh"
              className="relative flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Settings className="h-4 w-4" />
              {alertCount > 0 && (
                <span className="sr-only">{alertCount} cảnh báo</span>
              )}
            </button>
          </div>
        </header>

        {/* Non-intrusive Offline / Toast Strip */}
        {!isOnline && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
            Chế độ ngoại tuyến đang bật — mọi thay đổi được mã hóa AES-256-GCM vào bộ nhớ cục bộ ({outbox.length} thay đổi chờ đồng bộ).
          </div>
        )}

        {inAppToast && (
          <div className="fixed top-16 left-4 right-4 z-40 flex items-center justify-between gap-2 rounded-lg border border-[#0b6b63]/40 bg-[#0b6b63] px-3.5 py-2 text-xs font-medium text-white shadow-lg sm:left-auto sm:right-4 sm:max-w-md">
            <div className="flex min-w-0 items-center gap-2">
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">{inAppToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setInAppToast(null)}
              aria-label="Đóng thông báo"
              className="ml-1 shrink-0 rounded p-0.5 hover:bg-white/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="mx-auto w-full min-w-0 max-w-[1240px] flex-1 p-4 pb-24 md:p-6 md:pb-8">
          {route.view === 'dash' && (
            <DashboardView
              state={effectiveState}
              isOnline={isOnline}
              onOpenProject={(code) => navigate(`proj:${code}:td`)}
              onFormAction={handleFormAction}
              onAttachFormFiles={handleAttachFormFiles}
              onRemoveFormAttachment={handleRemoveFormAttachment}
              onPrintForm={setPrintForm}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenCreateProject={() => setCreateProjectOpen(true)}
              onNavigate={navigate}
              onNotify={showToast}
            />
          )}

          {route.view === 'proj' && (
            <ProjectView
              state={effectiveState}
              projectCode={route.projCode}
              activeTab={route.projTab}
              onSelectProject={(code) => navigate(`proj:${code}:${route.projTab}`)}
              onSelectTab={(tab) =>
                navigate(`proj:${route.projCode || state.projects[0].code}:${tab}`)
              }
              onUpdateTaskProgress={handleUpdateTaskProgress}
              onUpdateTaskSchedule={handleUpdateTaskSchedule}
              onAddProjectTask={handleAddProjectTask}
              onRemoveProjectTask={handleRemoveProjectTask}
              onReplaceProjectTasks={handleReplaceProjectTasks}
              onUpdateFinancial={handleUpdateFinancial}
              onOpenCreateProject={() => setCreateProjectOpen(true)}
              onCreateUser={(name, role, pj, email) => handleAddUser(name, email, role, pj)}
              onUpdateUserProjects={handleUpdateUserProjects}
              onDeleteUser={handleDeleteUser}
              onDeleteProject={handleDeleteProject}
              onNotify={showToast}
            />
          )}

          {route.view === 'forms' && (
            <FormsView
              state={effectiveState}
              onCreateForm={handleCreateForm}
              onFormAction={handleFormAction}
              onAttachFormFiles={handleAttachFormFiles}
              onRemoveFormAttachment={handleRemoveFormAttachment}
              onPrintForm={setPrintForm}
              onNotify={showToast}
            />
          )}

          {route.view === 'docs' && (
            <Suspense fallback={ViewLoadingFallback}>
              <AIDocumentsView
                state={effectiveState}
                isOnline={isOnline}
                onAddDocument={handleAddDocument}
                onDeleteDocument={handleDeleteDocument}
                onSetUserFolderPermissions={handleSetUserFolderPermissions}
                onSetUserBulkFolderPermissions={handleSetUserBulkFolderPermissions}
                onOpenSearch={() => setSearchOpen(true)}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {route.view === 'log' && (
            <Suspense fallback={ViewLoadingFallback}>
              <LogsView
                state={effectiveState}
                onAddLog={handleAddLog}
                onConfirmLog={handleConfirmLog}
                onAttachLogFiles={handleAttachLogFiles}
                onRemoveLogAttachment={handleRemoveLogAttachment}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {route.view === 'risk' && (
            <Suspense fallback={ViewLoadingFallback}>
              <RisksView
                state={effectiveState}
                onAddRisk={handleAddRisk}
                onResolveRisk={handleResolveRisk}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {route.view === 'sync' && (
            <Suspense fallback={ViewLoadingFallback}>
              <SyncDriveView
                isOnline={isOnline}
                userRole={authUser.role}
                storageStats={storageStats}
                simulatedOffline={simulatedOffline}
                onToggleSimulatedOffline={() => setSimulatedOffline((v) => !v)}
                deviceId={deviceMeta.deviceId}
                deviceName={deviceMeta.deviceName}
                revision={state.revision}
                lastSyncedAt={lastSyncedAt}
                sseConnected={sseConnected}
                syncBusy={syncRelayBusy}
                onSyncRelayNow={() => reconcileWithRelay(true)}
                outbox={outbox}
                e2eeLocked={e2eeLocked}
                activePassphrase={vaultPassphrase}
                passphraseHint={
                  vaultPassphrase === DEFAULT_E2EE_KEY ? 'Mặc định phiên' : 'Khóa tùy chỉnh đã đặt'
                }
                rememberPassphrase={rememberPassphrase}
                onToggleRememberPassphrase={handleToggleRememberPassphrase}
                remoteRelayUrl={remoteRelayUrl}
                serverAppUrl={serverAppUrl}
                onUpdateRemoteRelayUrl={handleUpdateRemoteRelayUrl}
                onChangePassphrase={handleChangePassphrase}
                onLockVault={handleLockVault}
                onUnlockVault={handleUnlockVault}
                googleUser={googleUser}
                hasDriveToken={hasDriveToken}
                driveBackups={driveBackups}
                driveBusy={driveBusy}
                driveMessage={driveMessage}
                onGoogleSignIn={handleGoogleSignIn}
                onGoogleSignOut={handleGoogleSignOut}
                onSyncDriveNow={handleSyncDriveNow}
                onCreateDriveBackup={handleCreateDriveBackup}
                onRestoreDriveBackup={handleRestoreDriveBackup}
                onDeleteDriveBackup={handleDeleteDriveBackup}
                onExportLocalEncrypted={handleExportLocalEncrypted}
                onImportLocalEncrypted={handleImportLocalEncrypted}
              />
            </Suspense>
          )}

          {route.view === 'users' && (
            <Suspense fallback={ViewLoadingFallback}>
              <UsersView
                state={effectiveState}
                onAddUser={handleAddUser}
                onUpdateUserProjects={handleUpdateUserProjects}
                onUpdateUserByAdmin={handleUpdateUserByAdmin}
                onResetUserPassword={handleResetUserPassword}
                onDeleteUser={handleDeleteUser}
                onResetSeed={handleResetSeed}
              />
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Thumb Zone, min-h 64px + safe-area) */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="pb-safe fixed right-0 bottom-0 left-0 z-30 grid min-h-[64px] grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden dark:border-slate-800 dark:bg-[#16212b]/95"
      >
        {[
          { id: 'dash' as const, label: 'Tổng quan', Icon: LayoutDashboard },
          { id: 'proj' as const, label: 'Dự án', Icon: FolderKanban },
          { id: 'forms' as const, label: 'Hồ sơ', Icon: FileCheck2 },
          { id: 'docs' as const, label: 'Tài liệu', Icon: Sparkles },
        ].map(({ id, label, Icon }) => {
          const active = route.view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium ${
                active
                  ? 'text-[#0b6b63] dark:text-[#3fb6a8]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium ${
            ['log', 'risk', 'sync', 'users'].includes(route.view)
              ? 'text-[#0b6b63] dark:text-[#3fb6a8]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span>Mở rộng</span>
        </button>
      </nav>

      {/* Mobile Bottom Sheet for Additional Modules */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-xs md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Danh mục mở rộng"
        >
          <div className="w-full rounded-t-3xl border-t border-slate-200 bg-white p-5 pb-8 dark:border-slate-700 dark:bg-[#18222b]">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Chức năng khác
              </h2>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Đóng danh mục"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'log', label: 'Nhật ký thi công', Icon: BookOpen },
                { id: 'risk', label: 'Rủi ro & phát sinh', Icon: AlertTriangle },
                { id: 'sync', label: 'Đồng bộ & Drive', Icon: Cloud },
                { id: 'users', label: 'Người dùng & quyền', Icon: Users },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                >
                  <Icon className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-700 dark:bg-[#10171d]">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {authUser.name} · {ROLES[authUser.role]}
              </div>
              <div className="truncate font-mono text-[11px] text-[#0b6b63] dark:text-[#3fb6a8]">
                {authUser.email}
              </div>
            </div>

            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setAccountModalTab('profile');
                  setAccountModalOpen(true);
                }}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
              >
                <KeyRound className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
                Tài khoản & Đổi MK
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-600 dark:border-red-900/60 dark:bg-[#10171d] dark:text-red-400"
              >
                <LogOut className="h-4 w-4" />
                Đăng xuất
              </button>
            </div>

            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setSettingsOpen(true);
                }}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <Settings className="h-4 w-4" />
                Giao diện & Thông báo
              </button>
              <button
                type="button"
                onClick={() => {
                  handleUpdateLayout({
                    ...state.layout,
                    theme: isDarkActive ? 'light' : 'dark',
                  });
                }}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                {isDarkActive ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {isDarkActive ? 'Sáng' : 'Tối'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <Suspense fallback={null}>
        {printForm && (
          <PrintModal
            form={printForm}
            project={state.projects.find((p) => p.code === printForm.pj)}
            onClose={() => setPrintForm(null)}
          />
        )}

        {searchOpen && (
          <ContextualSearchModal
            open={searchOpen}
            state={effectiveState}
            isOnline={isOnline}
            onClose={() => setSearchOpen(false)}
            onNavigate={navigate}
          />
        )}

        {settingsOpen && (
          <SettingsModal
            open={settingsOpen}
            state={effectiveState}
            prefs={state.layout}
            simulatedOffline={simulatedOffline}
            onToggleSimulatedOffline={() => setSimulatedOffline((v) => !v)}
            onUpdatePrefs={handleUpdateLayout}
            onSetUserProjectPermissions={handleSetUserProjectPermissions}
            onSetUserBulkProjectPermissions={handleSetUserBulkProjectPermissions}
            onSetUserFolderPermissions={handleSetUserFolderPermissions}
            onSetUserBulkFolderPermissions={handleSetUserBulkFolderPermissions}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </Suspense>

      <CreateProjectModal
        open={createProjectOpen}
        projects={state.projects}
        users={state.users}
        onCreate={handleCreateProject}
        onClose={() => setCreateProjectOpen(false)}
      />

      <AccountModal
        open={accountModalOpen || mustForcePasswordChange}
        initialTab={mustForcePasswordChange ? 'password' : accountModalTab}
        requirePasswordChange={mustForcePasswordChange}
        user={authUser}
        onUpdateProfile={handleUpdateOwnProfile}
        onChangePassword={handleChangeOwnPassword}
        onLogout={handleLogout}
        onClose={() => {
          if (!mustForcePasswordChange) setAccountModalOpen(false);
        }}
      />
    </div>
  );
}
