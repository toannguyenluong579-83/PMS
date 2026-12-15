export interface PairingPayload {
  remoteUrl?: string;
  passphrase?: string;
}

export function normalizeRemoteBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function isLoopbackHost(hostnameOrUrl: string): boolean {
  const val = hostnameOrUrl.trim().toLowerCase();
  if (!val) return false;
  let host = val;
  if (val.startsWith('http://') || val.startsWith('https://')) {
    try {
      host = new URL(val).hostname.toLowerCase();
    } catch {
      return false;
    }
  }
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]'
  );
}

function toBase64Url(utf8Text: string): string {
  const bytes = new TextEncoder().encode(utf8Text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): string {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function buildMobilePairingUrl(options: {
  baseUrl: string;
  passphrase?: string;
  includePassphrase: boolean;
  remoteRelayUrl?: string;
}): string {
  const cleanBase = normalizeRemoteBaseUrl(options.baseUrl);
  if (!cleanBase) return '';

  const payload: PairingPayload = {};
  if (options.includePassphrase && options.passphrase?.trim()) {
    payload.passphrase = options.passphrase.trim();
  }
  const cleanRemote = options.remoteRelayUrl ? normalizeRemoteBaseUrl(options.remoteRelayUrl) : '';
  if (cleanRemote && cleanRemote !== cleanBase) {
    payload.remoteUrl = cleanRemote;
  }

  if (!payload.passphrase && !payload.remoteUrl) {
    return `${cleanBase}/#sync`;
  }

  const encoded = toBase64Url(JSON.stringify(payload));
  return `${cleanBase}/?pair=${encoded}#sync`;
}

export function parsePairingParamFromUrl(search: string): PairingPayload | null {
  try {
    const clean = search.startsWith('?') ? search.slice(1) : search;
    if (!clean) return null;
    const params = new URLSearchParams(clean);
    const token = params.get('pair');
    if (!token) return null;
    const parsed = JSON.parse(fromBase64Url(token)) as PairingPayload;
    const result: PairingPayload = {};
    if (typeof parsed.passphrase === 'string' && parsed.passphrase.trim().length >= 4) {
      result.passphrase = parsed.passphrase.trim();
    }
    if (typeof parsed.remoteUrl === 'string') {
      const normalized = normalizeRemoteBaseUrl(parsed.remoteUrl);
      if (normalized) result.remoteUrl = normalized;
    }
    return result.passphrase || result.remoteUrl ? result : null;
  } catch {
    return null;
  }
}

export function generateCustomRoomPassphrase(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
  };
  return `PMS-${pick(4)}-${pick(4)}`;
}
