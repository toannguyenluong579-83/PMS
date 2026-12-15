import { AppUser } from '../core/pmsData';
import { deriveChannelAuthToken, deriveSyncChannelId } from '../core/cryptoVault';

const SERVER_SESSION_STORAGE_KEY = 'pms_server_auth_token_v1';

export interface ActiveChannelCredentials {
  channelId: string;
  channelAuthToken: string;
  passphrase: string;
  relayBaseUrl: string;
}

let cachedServerToken: string | null = null;
let cachedChannelCreds: ActiveChannelCredentials | null = null;

function safeSessionStorageGet(key: string): string | null {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage.getItem(key);
    }
  } catch {
    // ignore private-mode storage errors
  }
  return null;
}

function safeSessionStorageSet(key: string, val: string | null): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (val) sessionStorage.setItem(key, val);
      else sessionStorage.removeItem(key);
    }
  } catch {
    // ignore private-mode storage errors
  }
}

export function normalizeRelayBaseUrl(remoteRelayUrl?: string): string {
  return (remoteRelayUrl || '').trim().replace(/\/+$/, '');
}

export async function configureActiveChannelCredentials(
  passphrase: string,
  remoteRelayUrl?: string
): Promise<ActiveChannelCredentials | null> {
  const cleanPass = (passphrase || '').trim();
  if (cleanPass.length < 4) {
    cachedChannelCreds = null;
    return null;
  }
  const [channelId, channelAuthToken] = await Promise.all([
    deriveSyncChannelId(cleanPass),
    deriveChannelAuthToken(cleanPass),
  ]);
  cachedChannelCreds = {
    channelId,
    channelAuthToken,
    passphrase: cleanPass,
    relayBaseUrl: normalizeRelayBaseUrl(remoteRelayUrl),
  };
  return cachedChannelCreds;
}

export function getActiveChannelCredentials(): ActiveChannelCredentials | null {
  return cachedChannelCreds;
}

export function getChannelAuthHeaders(
  overrideToken?: string
): Record<string, string> {
  const tok = (overrideToken || cachedChannelCreds?.channelAuthToken || '').trim();
  return tok ? { 'X-PMS-Channel-Auth': tok } : {};
}

export function getServerSessionToken(): string | null {
  if (cachedServerToken) return cachedServerToken;
  const stored = safeSessionStorageGet(SERVER_SESSION_STORAGE_KEY);
  if (stored) {
    cachedServerToken = stored;
    return stored;
  }
  return null;
}

export function setServerSessionToken(token: string | null): void {
  cachedServerToken = token;
  safeSessionStorageSet(SERVER_SESSION_STORAGE_KEY, token);
}

export function getSessionAuthHeaders(): Record<string, string> {
  const tok = getServerSessionToken();
  return tok ? { 'X-PMS-Auth': tok } : {};
}

export function clearServerSession(): void {
  setServerSessionToken(null);
}

export async function syncServerSessionFromUser(
  user: Pick<AppUser, 'id' | 'email' | 'role'> | null,
  options?: {
    passphrase?: string;
    relayBaseUrl?: string;
  }
): Promise<{ ok: boolean; token?: string }> {
  if (!user || !user.email) {
    clearServerSession();
    return { ok: false };
  }

  let creds = cachedChannelCreds;
  if (options?.passphrase) {
    creds = await configureActiveChannelCredentials(
      options.passphrase,
      options.relayBaseUrl
    );
  }
  if (!creds) {
    return { ok: false };
  }

  const base = creds.relayBaseUrl;
  try {
    const res = await fetch(`${base}/api/auth/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PMS-Channel-Auth': creds.channelAuthToken,
      },
      body: JSON.stringify({
        userId: user.id,
        email: user.email,
        role: user.role,
        channelId: creds.channelId,
      }),
    });
    if (!res.ok) {
      return { ok: false };
    }
    const payload = (await res.json()) as { ok?: boolean; token?: string };
    if (payload.ok && payload.token) {
      setServerSessionToken(payload.token);
      return { ok: true, token: payload.token };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}
