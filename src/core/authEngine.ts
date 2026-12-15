import { AppUser, DEFAULT_USER_PASSWORD } from './pmsData';
import { computeSha256Hex, derivePbkdf2BitsHex, safeRandomBytes } from './cryptoVault';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AUTH_PBKDF2_ITERATIONS = 100_000;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const clean = normalizeEmail(raw);
  return clean.length > 3 && clean.length <= 160 && EMAIL_RE.test(clean);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeStringEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashUserPassword(password: string, customSalt?: string): Promise<string> {
  const saltBytes = customSalt
    ? new TextEncoder().encode(customSalt)
    : safeRandomBytes(16);
  const saltHex = bytesToHex(saltBytes);
  const digest = await derivePbkdf2BitsHex(password, saltBytes, AUTH_PBKDF2_ITERATIONS, 32);
  return `v2$${AUTH_PBKDF2_ITERATIONS}$${saltHex}$${digest}`;
}

export async function verifyUserPassword(user: AppUser, candidatePassword: string): Promise<boolean> {
  if (!user.passwordHash) {
    return candidatePassword === DEFAULT_USER_PASSWORD;
  }
  if (user.passwordHash.startsWith('v2$')) {
    const parts = user.passwordHash.split('$');
    if (parts.length !== 4) return false;
    const [, iterRaw, saltHex, expectedHex] = parts;
    const iterations = Number(iterRaw);
    const saltBytes = hexToBytes(saltHex);
    if (!Number.isFinite(iterations) || iterations < 1000 || !saltBytes) return false;
    const actualHex = await derivePbkdf2BitsHex(candidatePassword, saltBytes, iterations, 32);
    return constantTimeStringEqual(actualHex, expectedHex);
  }
  if (user.passwordHash.startsWith('v1$')) {
    const parts = user.passwordHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const actualHex = await computeSha256Hex(`pms-auth-v1:${salt}:${candidatePassword}`);
    return constantTimeStringEqual(actualHex, expectedHex);
  }
  return false;
}

export async function authenticateUserByEmail(
  users: AppUser[],
  emailInput: string,
  passwordInput: string
): Promise<{ ok: true; user: AppUser } | { ok: false; error: string }> {
  const cleanEmail = normalizeEmail(emailInput);
  if (!isValidEmail(cleanEmail)) {
    return {
      ok: false,
      error: 'Vui lòng nhập địa chỉ email hợp lệ.',
    };
  }
  if (!passwordInput) {
    return {
      ok: false,
      error: 'Vui lòng nhập mật khẩu đăng nhập.',
    };
  }

  const matched = users.find(
    (u) => typeof u.email === 'string' && isValidEmail(u.email) && normalizeEmail(u.email) === cleanEmail
  );

  if (!matched) {
    return {
      ok: false,
      error: 'Email chưa được Giám đốc đầu tư cấp quyền trong danh sách nhân sự.',
    };
  }

  const valid = await verifyUserPassword(matched, passwordInput);
  if (!valid) {
    return {
      ok: false,
      error: 'Mật khẩu đăng nhập không chính xác.',
    };
  }

  return { ok: true, user: matched };
}

/**
 * Strips sensitive authentication fields (such as passwordHash)
 * from user objects before exposing to UI views or state consumers.
 */
export function sanitizeUser(user: AppUser): AppUser {
  if (!user.passwordHash) return user;
  const { passwordHash: _hash, ...safeUser } = user;
  return safeUser as AppUser;
}

/**
 * Strips passwordHash from an array of users.
 */
export function sanitizeUsers(users: AppUser[]): AppUser[] {
  return users.map(sanitizeUser);
}

