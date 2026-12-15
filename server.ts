import dotenv from 'dotenv';
dotenv.config();

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { CURRENT_SEED_VERSION, PL02_CAT, type RoleCode } from './src/core/pmsData.ts';
import { buildZipBuffer, collectProjectSourceEntries } from './src/core/zipBuilder.ts';
import {
  checkPgHealth,
  deleteBlobFromPg,
  getBlobFromPg,
  getBlobSizeFromPg,
  getChannelBlobStatsFromPg,
  getPgStatus,
  initPgStorage,
  isPgActive,
  putBlobToPg,
  saveChannelToPg,
} from './src/core/pgStorage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd =
  process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';

const DATA_DIR = path.resolve(
  process.env.PMS_DATA_DIR || process.env.PMS_RELAY_DIR || path.join(__dirname, '.pms-data')
);
const RELAY_STORE_PATH = path.join(DATA_DIR, 'relay-channels.json');
const LEGACY_RELAY_STORE_PATH = path.resolve(os.tmpdir(), 'pms-e2ee-relay-channels.json');
const BLOBS_DIR = path.join(DATA_DIR, 'blobs');
const SESSION_SECRET_PATH = path.join(DATA_DIR, '.session-secret');

const MAX_CHANNEL_BYTES = Math.max(50, Number(process.env.PMS_MAX_CHANNEL_MB) || 500) * 1024 * 1024;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_REQUESTS = 45;
const AI_MODEL = (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim() || 'gemini-4-hydrogen';
const AI_FAST_MODEL =
  (process.env.GEMINI_FAST_MODEL || 'gemini-3.1-flash-lite').trim() || 'gemini-3.1-flash-lite';

function ensureDataDirs(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(BLOBS_DIR, { recursive: true });
    if (!fs.existsSync(RELAY_STORE_PATH) && fs.existsSync(LEGACY_RELAY_STORE_PATH)) {
      fs.copyFileSync(LEGACY_RELAY_STORE_PATH, RELAY_STORE_PATH);
    }
  } catch {
    // Ignore read-only filesystem errors
  }
}

ensureDataDirs();

function loadOrCreateSessionSecret(): string {
  const fromEnv = process.env.PMS_SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  try {
    if (fs.existsSync(SESSION_SECRET_PATH)) {
      const saved = fs.readFileSync(SESSION_SECRET_PATH, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

interface ServerSessionClaims {
  userId: number;
  email: string;
  role: RoleCode;
  channelId: string;
  exp: number;
}

const VALID_ROLES = new Set<RoleCode>(['E', 'G', 'D', 'I', 'K']);

function signSessionToken(claims: ServerSessionClaims): string {
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifySessionToken(token: string | undefined): ServerSessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (sigB64.length !== expectedSig.length) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sigB64), Buffer.from(expectedSig))) {
      return null;
    }
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<ServerSessionClaims>;
    if (
      typeof parsed.userId !== 'number' ||
      typeof parsed.email !== 'string' ||
      !VALID_ROLES.has(parsed.role as RoleCode) ||
      typeof parsed.channelId !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed as ServerSessionClaims;
  } catch {
    return null;
  }
}

function extractSessionFromReq(req: express.Request): ServerSessionClaims | null {
  const rawHeader = req.headers['x-pms-auth'] || req.headers.authorization;
  const raw = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!raw) return null;
  const token = raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw.trim();
  return verifySessionToken(token);
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiApiError(err: unknown): { status: number; message: string } {
  let raw = err instanceof Error ? err.message : 'Lỗi kết nối trợ lý AI Gemini.';
  let code =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status) || 502
      : 502;

  for (let depth = 0; depth < 3; depth++) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) break;
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { code?: number; message?: string; status?: string };
        code?: number;
        message?: string;
      };
      if (parsed.error?.code) code = Number(parsed.error.code);
      else if (parsed.code) code = Number(parsed.code);

      if (typeof parsed.error?.message === 'string' && parsed.error.message.trim()) {
        raw = parsed.error.message;
      } else if (typeof parsed.message === 'string' && parsed.message.trim()) {
        raw = parsed.message;
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  if (code === 503 || /high demand|unavailable/i.test(raw)) {
    return {
      status: 503,
      message:
        'Mô hình Gemini đang quá tải tạm thời (503). Vui lòng nhấn "Thử lại" hoặc chuyển sang chế độ "Nhanh".',
    };
  }
  if (code === 429 || /quota|rate limit|resource_exhausted/i.test(raw)) {
    return {
      status: 429,
      message:
        'Đã vượt giới hạn tần suất gọi Gemini API (429). Vui lòng đợi ít giây rồi thử lại.',
    };
  }
  return { status: code >= 400 && code < 600 ? code : 502, message: raw };
}

interface EncryptedRelayEntry {
  envelope: Record<string, unknown>;
  receivedAt: string;
  authHash?: string;
}

const syncChannels = new Map<string, EncryptedRelayEntry>();
const channelAuthHashes = new Map<string, string>();
const sseClients = new Map<string, Set<express.Response>>();
const aiRateBuckets = new Map<string, number[]>();

try {
  if (fs.existsSync(RELAY_STORE_PATH)) {
    const raw = JSON.parse(fs.readFileSync(RELAY_STORE_PATH, 'utf8')) as Record<
      string,
      EncryptedRelayEntry
    >;
    Object.entries(raw || {}).forEach(([k, v]) => {
      if (k && v && typeof v.envelope?.ciphertextB64 === 'string') {
        syncChannels.set(k, v);
        if (typeof v.authHash === 'string' && v.authHash.length === 64) {
          channelAuthHashes.set(k, v.authHash);
        }
      }
    });
  }
} catch {
  // Ignore corrupted or missing relay cache on boot
}

let relayPersistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistRelayChannels() {
  if (relayPersistTimer) clearTimeout(relayPersistTimer);
  relayPersistTimer = setTimeout(() => {
    try {
      ensureDataDirs();
      const obj = Object.fromEntries(syncChannels.entries());
      fs.writeFile(RELAY_STORE_PATH, JSON.stringify(obj), 'utf8', () => {});
    } catch {
      // Ignore write failures in read-only sandboxes
    }
  }, 150);
}

function serializeEntryForClient(entry: EncryptedRelayEntry) {
  return {
    envelope: entry.envelope,
    receivedAt: entry.receivedAt,
  };
}

function broadcastChannel(channelId: string, payload: EncryptedRelayEntry) {
  const clients = sseClients.get(channelId);
  if (!clients) return;
  const dataStr = `event: sync\ndata: ${JSON.stringify(serializeEntryForClient(payload))}\n\n`;
  clients.forEach((res) => {
    try {
      res.write(dataStr);
    } catch {
      clients.delete(res);
    }
  });
}

function sanitizeChannelId(raw: unknown): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function sanitizeBlobId(raw: unknown): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function extractChannelAuthToken(req: express.Request): string {
  const headerVal = req.headers['x-pms-channel-auth'];
  const raw = Array.isArray(headerVal)
    ? headerVal[0]
    : headerVal || (typeof req.query.auth === 'string' ? req.query.auth : '');
  return String(raw || '').trim();
}

function verifyOrBindChannelAuth(
  channelId: string,
  req: express.Request
): { ok: true; authHash: string } | { ok: false; status: number; error: string } {
  const token = extractChannelAuthToken(req);
  if (!token || token.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(token)) {
    return { ok: false, status: 401, error: 'Thiếu mã xác thực kênh đồng bộ (X-PMS-Channel-Auth).' };
  }
  const incomingHash = sha256Hex(token);
  const existingEntry = syncChannels.get(channelId);
  const boundHash = existingEntry?.authHash || channelAuthHashes.get(channelId);
  if (boundHash) {
    if (!timingSafeHexEqual(boundHash, incomingHash)) {
      return {
        ok: false,
        status: 403,
        error: 'Mã xác thực kênh E2EE không khớp. Kiểm tra lại khóa phòng đồng bộ.',
      };
    }
    return { ok: true, authHash: boundHash };
  }
  channelAuthHashes.set(channelId, incomingHash);
  return { ok: true, authHash: incomingHash };
}

function getChannelBlobDir(channelId: string): string {
  return path.join(BLOBS_DIR, channelId);
}

function computeChannelStorageStats(channelId: string): {
  usedBytes: number;
  maxBytes: number;
  blobCount: number;
  envelopeBytes: number;
} {
  const existing = syncChannels.get(channelId);
  const envelopeBytes = existing ? Buffer.byteLength(JSON.stringify(existing.envelope), 'utf8') : 0;
  let blobBytes = 0;
  let blobCount = 0;
  const dir = getChannelBlobDir(channelId);
  try {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir, { withFileTypes: true });
      for (const f of files) {
        if (f.isFile() && f.name.endsWith('.json')) {
          const st = fs.statSync(path.join(dir, f.name));
          blobBytes += st.size;
          blobCount += 1;
        }
      }
    }
  } catch {
    // ignore fs read errors
  }
  return {
    usedBytes: envelopeBytes + blobBytes,
    maxBytes: MAX_CHANNEL_BYTES,
    blobCount,
    envelopeBytes,
  };
}

function isOriginAllowed(origin: string | undefined, req: express.Request): boolean {
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const hostHeader = String(req.headers.host || '').toLowerCase();
  if (hostHeader && parsed.host.toLowerCase() === hostHeader) {
    return true;
  }

  const envAppUrl = process.env.APP_URL;
  if (envAppUrl && envAppUrl !== 'MY_APP_URL') {
    try {
      if (new URL(envAppUrl).origin === parsed.origin) return true;
    } catch {
      // ignore invalid APP_URL
    }
  }

  const extraOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extraOrigins.some((o) => o === parsed.origin)) {
    return true;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
    return true;
  }
  // Allow RFC1918 LAN IPs for PC <-> Mobile local development
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) || /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) {
    return true;
  }
  const m172 = hostname.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return true;
  }

  return false;
}

function checkAiRateLimit(req: express.Request): boolean {
  const ip =
    String(req.headers['x-forwarded-for'] || req.ip || 'local')
      .split(',')[0]
      .trim() || 'local';
  const now = Date.now();
  const prev = aiRateBuckets.get(ip) || [];
  const active = prev.filter((ts) => now - ts < AI_RATE_WINDOW_MS);
  if (active.length >= AI_RATE_MAX_REQUESTS) {
    aiRateBuckets.set(ip, active);
    return false;
  }
  active.push(now);
  aiRateBuckets.set(ip, active);
  return true;
}

const apiRateBuckets = new Map<string, number[]>();
const API_RATE_WINDOW_MS = 60_000;
const API_RATE_MAX_REQUESTS = Math.max(60, Number(process.env.PMS_API_RATE_LIMIT_MAX || 300));
const AUTH_RATE_MAX_REQUESTS = Math.max(15, Number(process.env.PMS_AUTH_RATE_LIMIT_MAX || 60));
const authRateBuckets = new Map<string, number[]>();

function checkBucketRateLimit(
  buckets: Map<string, number[]>,
  ip: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const prev = buckets.get(ip) || [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxRequests) {
    buckets.set(ip, active);
    return false;
  }
  active.push(now);
  buckets.set(ip, active);
  return true;
}

async function startServer() {
  await initPgStorage(syncChannels, channelAuthHashes);
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '60mb' }));

  const telemetry = {
    startedAt: Date.now(),
    requestsTotal: 0,
    errors5xx: 0,
    slowRequestsOver1s: 0,
    totalDurationMs: 0,
  };

  // HTTP Security Headers + Telemetry & Slow-Request Alert Logging
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const startHr = Date.now();
    res.on('finish', () => {
      if (!req.path.startsWith('/api')) return;
      const elapsed = Date.now() - startHr;
      telemetry.requestsTotal += 1;
      telemetry.totalDurationMs += elapsed;
      if (res.statusCode >= 500) {
        telemetry.errors5xx += 1;
        console.error(`[PMS-ALERT-5XX] ${req.method} ${req.path} -> ${res.statusCode} (${elapsed}ms)`);
      } else if (elapsed > 1000) {
        telemetry.slowRequestsOver1s += 1;
        console.warn(`[PMS-PERF-SLOW] ${req.method} ${req.path} took ${elapsed}ms`);
      }
    });
    next();
  });

  // Scoped CORS allowlist & Rate Limiting middleware for API routes
  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const allowed = isOriginAllowed(origin, req);

    if (origin && !allowed) {
      if (req.method === 'OPTIONS') {
        res.status(403).end();
        return;
      }
      res.status(403).json({ error: 'Origin không nằm trong danh sách cho phép (CORS).' });
      return;
    }

    if (origin && allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-PMS-Auth, X-PMS-Channel-Auth'
    );
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-PMS-Archive-Files, Content-Disposition'
    );

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    if (req.path !== '/health') {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      if (!checkBucketRateLimit(apiRateBuckets, clientIp, API_RATE_MAX_REQUESTS, API_RATE_WINDOW_MS)) {
        res.status(429).json({ error: 'Quá nhiều yêu cầu API. Vui lòng thử lại sau ít phút.' });
        return;
      }
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const envAppUrl = process.env.APP_URL;
    const appUrl = envAppUrl && envAppUrl !== 'MY_APP_URL' ? envAppUrl.replace(/\/+$/, '') : '';
    const mem = process.memoryUsage();
    const pgStatus = getPgStatus();
    const dbConnected = pgStatus.connected ? await checkPgHealth() : false;
    res.json({
      ok: true,
      seedVersion: CURRENT_SEED_VERSION,
      mode: isProd ? 'production' : 'development',
      appUrl,
      maxChannelMb: Math.round(MAX_CHANNEL_BYTES / (1024 * 1024)),
      storage: {
        backend: isPgActive() ? 'postgresql' : 'filesystem',
        pgConfigured: pgStatus.configured,
        dbConnected,
        ...(pgStatus.lastError ? { lastError: pgStatus.lastError } : {}),
      },
      uptimeSeconds: Math.round((Date.now() - telemetry.startedAt) / 1000),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      telemetry: {
        requestsTotal: telemetry.requestsTotal,
        errors5xx: telemetry.errors5xx,
        slowRequestsOver1s: telemetry.slowRequestsOver1s,
        avgResponseMs:
          telemetry.requestsTotal > 0
            ? Number((telemetry.totalDurationMs / telemetry.requestsTotal).toFixed(1))
            : 0,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Issue HMAC-SHA256 session token bound to an authenticated channel & PMS user
  app.post('/api/auth/session', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkBucketRateLimit(authRateBuckets, clientIp, AUTH_RATE_MAX_REQUESTS, API_RATE_WINDOW_MS)) {
      res.status(429).json({ error: 'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau.' });
      return;
    }
    const { userId, email, role, channelId } = req.body || {};
    const cleanChannel = sanitizeChannelId(channelId);
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (
      typeof userId !== 'number' ||
      !Number.isInteger(userId) ||
      userId < 0 ||
      !cleanEmail ||
      !VALID_ROLES.has(role as RoleCode) ||
      !cleanChannel
    ) {
      res.status(400).json({ error: 'Thông tin khởi tạo phiên không hợp lệ.' });
      return;
    }

    const authCheck = verifyOrBindChannelAuth(cleanChannel, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const claims: ServerSessionClaims = {
      userId,
      email: cleanEmail,
      role: role as RoleCode,
      channelId: cleanChannel,
      exp: Date.now() + SESSION_TTL_MS,
    };
    const token = signSessionToken(claims);
    res.json({ ok: true, token, expiresAt: new Date(claims.exp).toISOString() });
  });

  app.get('/api/auth/session', (req, res) => {
    const session = extractSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
      return;
    }
    res.json({ ok: true, session });
  });

  // Zero-knowledge E2EE Sync Relay (requires channel proof token derived from E2EE key)
  app.get('/api/sync/stream', (req, res) => {
    const channelId = sanitizeChannelId(req.query.channelId);
    if (!channelId) {
      res.status(400).json({ error: 'Missing channelId' });
      return;
    }
    const authCheck = verifyOrBindChannelAuth(channelId, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let set = sseClients.get(channelId);
    if (!set) {
      set = new Set();
      sseClients.set(channelId, set);
    }
    set.add(res);

    const existing = syncChannels.get(channelId);
    if (existing) {
      res.write(`event: sync\ndata: ${JSON.stringify(serializeEntryForClient(existing))}\n\n`);
    } else {
      res.write(`event: connected\ndata: ${JSON.stringify({ channelId })}\n\n`);
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      set?.delete(res);
    });
  });

  app.get('/api/sync/latest', (req, res) => {
    const channelId = sanitizeChannelId(req.query.channelId);
    if (!channelId) {
      res.status(400).json({ error: 'Missing channelId' });
      return;
    }
    const authCheck = verifyOrBindChannelAuth(channelId, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const existing = syncChannels.get(channelId);
    res.json({ entry: existing ? serializeEntryForClient(existing) : null });
  });

  app.post('/api/sync/push', async (req, res) => {
    const { channelId, envelope } = req.body || {};
    const cleanChannel = sanitizeChannelId(channelId);
    if (!cleanChannel || !envelope || typeof envelope.ciphertextB64 !== 'string') {
      res.status(400).json({ error: 'Invalid encrypted sync payload' });
      return;
    }
    const authCheck = verifyOrBindChannelAuth(cleanChannel, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const existing = syncChannels.get(cleanChannel);
    const incomingRev = Number(envelope.revision || 0);
    const existingRev = Number((existing?.envelope as Record<string, unknown>)?.revision || 0);
    const incomingAt = String(envelope.updatedAt || '');
    const existingAt = String((existing?.envelope as Record<string, unknown>)?.updatedAt || '');

    if (
      existing &&
      (incomingRev < existingRev ||
        (incomingRev === existingRev && existingAt && incomingAt <= existingAt))
    ) {
      res.json({ accepted: false, conflict: true, latest: serializeEntryForClient(existing) });
      return;
    }

    const entry: EncryptedRelayEntry = {
      envelope,
      receivedAt: new Date().toISOString(),
      authHash: existing?.authHash || authCheck.authHash,
    };
    syncChannels.set(cleanChannel, entry);
    if (isPgActive()) {
      try {
        await saveChannelToPg(cleanChannel, entry);
      } catch (err) {
        console.error('[PMS-PG] Lỗi ghi kênh đồng bộ:', err);
        res.status(500).json({ error: 'Không thể ghi dữ liệu đồng bộ vào cơ sở dữ liệu PostgreSQL.' });
        return;
      }
    } else {
      schedulePersistRelayChannels();
    }
    broadcastChannel(cleanChannel, entry);
    res.json({ accepted: true, entry: serializeEntryForClient(entry) });
  });

  // Encrypted Blob Offload Storage (PostgreSQL when DATABASE_URL is set, or durable disk)
  app.get('/api/storage/stats', async (req, res) => {
    const channelId = sanitizeChannelId(req.query.channelId);
    if (!channelId) {
      res.status(400).json({ error: 'Missing channelId' });
      return;
    }
    const authCheck = verifyOrBindChannelAuth(channelId, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (isPgActive()) {
      try {
        const existing = syncChannels.get(channelId);
        const envelopeBytes = existing
          ? Buffer.byteLength(JSON.stringify(existing.envelope), 'utf8')
          : 0;
        const { blobBytes, blobCount } = await getChannelBlobStatsFromPg(channelId);
        res.json({
          ok: true,
          channelId,
          usedBytes: envelopeBytes + blobBytes,
          maxBytes: MAX_CHANNEL_BYTES,
          blobCount,
          envelopeBytes,
        });
      } catch (err) {
        res.status(500).json({ error: 'Không đọc được thống kê lưu trữ từ PostgreSQL.' });
      }
      return;
    }
    const stats = computeChannelStorageStats(channelId);
    res.json({ ok: true, channelId, ...stats });
  });

  app.put('/api/blobs/:channelId/:blobId', async (req, res) => {
    const channelId = sanitizeChannelId(req.params.channelId);
    const blobId = sanitizeBlobId(req.params.blobId);
    const { envelope } = req.body || {};
    if (!channelId || !blobId || blobId.length < 4 || !envelope || typeof envelope.ciphertextB64 !== 'string') {
      res.status(400).json({ error: 'Payload tệp mã hóa không hợp lệ.' });
      return;
    }

    const authCheck = verifyOrBindChannelAuth(channelId, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const record = {
      channelId,
      blobId,
      updatedAt: new Date().toISOString(),
      envelope,
    };
    const serialized = JSON.stringify(record);
    const newBytes = Buffer.byteLength(serialized, 'utf8');

    if (isPgActive()) {
      try {
        const existing = syncChannels.get(channelId);
        const envelopeBytes = existing
          ? Buffer.byteLength(JSON.stringify(existing.envelope), 'utf8')
          : 0;
        const [prevBytes, pgStats] = await Promise.all([
          getBlobSizeFromPg(channelId, blobId),
          getChannelBlobStatsFromPg(channelId),
        ]);
        if (envelopeBytes + pgStats.blobBytes - prevBytes + newBytes > MAX_CHANNEL_BYTES) {
          res.status(413).json({
            error: `Kho lưu trữ kênh đồng bộ đã vượt giới hạn ${Math.round(MAX_CHANNEL_BYTES / (1024 * 1024))} MB.`,
          });
          return;
        }
        await putBlobToPg(channelId, blobId, envelope, newBytes);
        const nextStats = await getChannelBlobStatsFromPg(channelId);
        res.json({
          ok: true,
          blobId,
          storedBytes: newBytes,
          stats: {
            usedBytes: envelopeBytes + nextStats.blobBytes,
            maxBytes: MAX_CHANNEL_BYTES,
            blobCount: nextStats.blobCount,
            envelopeBytes,
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Không ghi được tệp mã hóa vào PostgreSQL.';
        res.status(500).json({ error: message });
      }
      return;
    }

    const channelDir = getChannelBlobDir(channelId);
    const blobPath = path.join(channelDir, `${blobId}.json`);
    let previousBytes = 0;
    try {
      if (fs.existsSync(blobPath)) {
        previousBytes = fs.statSync(blobPath).size;
      }
    } catch {
      previousBytes = 0;
    }

    const stats = computeChannelStorageStats(channelId);
    if (stats.usedBytes - previousBytes + newBytes > MAX_CHANNEL_BYTES) {
      res.status(413).json({
        error: `Kho lưu trữ kênh đồng bộ đã vượt giới hạn ${Math.round(MAX_CHANNEL_BYTES / (1024 * 1024))} MB.`,
      });
      return;
    }

    try {
      fs.mkdirSync(channelDir, { recursive: true });
      fs.writeFileSync(blobPath, serialized, 'utf8');
      res.json({
        ok: true,
        blobId,
        storedBytes: newBytes,
        stats: computeChannelStorageStats(channelId),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không ghi được tệp mã hóa lên máy chủ.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/blobs/:channelId/:blobId', async (req, res) => {
    const channelId = sanitizeChannelId(req.params.channelId);
    const blobId = sanitizeBlobId(req.params.blobId);
    if (!channelId || !blobId) {
      res.status(400).json({ error: 'Thiếu channelId hoặc blobId.' });
      return;
    }
    const authCheck = verifyOrBindChannelAuth(channelId, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (isPgActive()) {
      try {
        const row = await getBlobFromPg(channelId, blobId);
        if (!row) {
          res.status(404).json({ error: 'Không tìm thấy tệp mã hóa trên cơ sở dữ liệu.' });
          return;
        }
        res.json({ ok: true, envelope: row.envelope, updatedAt: row.updatedAt });
      } catch {
        res.status(500).json({ error: 'Không đọc được tệp mã hóa từ PostgreSQL.' });
      }
      return;
    }
    const blobPath = path.join(getChannelBlobDir(channelId), `${blobId}.json`);
    if (!fs.existsSync(blobPath)) {
      res.status(404).json({ error: 'Không tìm thấy tệp mã hóa trên máy chủ.' });
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(blobPath, 'utf8')) as {
        envelope: Record<string, unknown>;
        updatedAt?: string;
      };
      res.json({ ok: true, envelope: parsed.envelope, updatedAt: parsed.updatedAt });
    } catch {
      res.status(500).json({ error: 'Không đọc được tệp mã hóa.' });
    }
  });

  app.delete('/api/blobs/:channelId/:blobId', async (req, res) => {
    const channelId = sanitizeChannelId(req.params.channelId);
    const blobId = sanitizeBlobId(req.params.blobId);
    if (!channelId || !blobId) {
      res.status(400).json({ error: 'Thiếu channelId hoặc blobId.' });
      return;
    }
    const authCheck = verifyOrBindChannelAuth(channelId, req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (isPgActive()) {
      try {
        await deleteBlobFromPg(channelId, blobId);
        res.json({ ok: true, deleted: true });
      } catch {
        res.status(500).json({ error: 'Không xóa được tệp mã hóa trên PostgreSQL.' });
      }
      return;
    }
    const blobPath = path.join(getChannelBlobDir(channelId), `${blobId}.json`);
    try {
      if (fs.existsSync(blobPath)) {
        fs.unlinkSync(blobPath);
      }
      res.json({ ok: true, deleted: true });
    } catch {
      res.status(500).json({ error: 'Không xóa được tệp mã hóa.' });
    }
  });

  // Authenticated + rate-limited middleware for AI routes
  app.use('/api/ai', (req, res, next) => {
    const session = extractSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Yêu cầu đăng nhập để sử dụng dịch vụ AI.' });
      return;
    }
    if (!checkAiRateLimit(req)) {
      res.status(429).json({
        error: 'Bạn gửi quá nhiều yêu cầu AI liên tiếp. Vui lòng đợi vài giây rồi thử lại.',
      });
      return;
    }
    next();
  });

  // Server-side Gemini AI Automatic File Classifier
  app.post('/api/ai/classify-file', async (req, res) => {
    const { fileName, mimeType, textContent, base64Data, projectCodes } = req.body || {};
    if (!fileName) {
      res.status(400).json({ error: 'Missing fileName' });
      return;
    }
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY chưa được cấu hình trên máy chủ.' });
      return;
    }

    const pl02List = Object.entries(PL02_CAT)
      .map(([code, cat]) => `${code}: ${cat.n}`)
      .join('\n');

    const promptText = `Bạn là trợ lý quản trị hồ sơ xây dựng & đầu tư PMS tại Việt Nam.
Hãy phân loại tệp tin sau vào đúng danh mục biểu mẫu PL02 và mã dự án phù hợp nhất.

Tên tệp: ${fileName}
Định dạng MIME: ${mimeType || 'unknown'}
Danh sách mã dự án hiện có: ${(projectCodes || ['DA001', 'DA002', 'DA003', 'DA004', 'DA005', 'DA006', 'DA007', 'DA008', 'DA009', 'DA010']).join(', ')}

Danh mục biểu mẫu PL02 hợp lệ:
${pl02List}

Nội dung trích xuất (nếu có):
${String(textContent || '').slice(0, 6000)}

Hãy trả về JSON chuẩn xác bằng tiếng Việt:
- bmCode: mã biểu mẫu chính xác từ danh sách trên (ví dụ "3.2", "9.1", "2.3", "5")
- projectCode: mã dự án phù hợp nhất từ danh sách dự án
- docCategory: tên danh mục PL02 tương ứng
- summary: tóm tắt ngắn gọn 1-2 câu về nội dung tài liệu
- tags: 3 đến 5 từ khóa ngắn gọn
- confidence: độ tin cậy từ 50 đến 99`;

    try {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (
        base64Data &&
        typeof base64Data === 'string' &&
        (String(mimeType).startsWith('image/') || mimeType === 'application/pdf')
      ) {
        parts.push({
          inlineData: {
            mimeType: String(mimeType),
            data: base64Data,
          },
        });
      }
      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: AI_MODEL,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bmCode: { type: Type.STRING },
              projectCode: { type: Type.STRING },
              docCategory: { type: Type.STRING },
              summary: { type: Type.STRING },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              confidence: { type: Type.INTEGER },
            },
            required: ['bmCode', 'projectCode', 'docCategory', 'summary', 'tags', 'confidence'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      if (!PL02_CAT[parsed.bmCode]) {
        parsed.bmCode = '8.4';
        parsed.docCategory = PL02_CAT['8.4'].n;
      } else {
        parsed.docCategory = PL02_CAT[parsed.bmCode].n;
      }
      res.json({ ok: true, classification: parsed });
    } catch (err) {
      const { status, message } = formatGeminiApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Server-side Gemini AI Contextual Content Search
  app.post('/api/ai/contextual-search', async (req, res) => {
    const { query, items } = req.body || {};
    if (!query || !Array.isArray(items)) {
      res.status(400).json({ error: 'Invalid search payload' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY chưa được cấu hình.' });
      return;
    }

    const compactItems = items.slice(0, 60).map((it: Record<string, unknown>) => ({
      id: String(it.id || ''),
      type: String(it.typeLabel || ''),
      pj: String(it.projectCode || ''),
      title: String(it.title || ''),
      sub: String(it.subtitle || ''),
    }));

    try {
      const response = await ai.models.generateContent({
        model: AI_MODEL,
        contents: `Truy vấn tìm kiếm ngữ cảnh của người dùng PMS: "${String(query)}"

Dữ liệu hiện có:
${JSON.stringify(compactItems)}

Hãy phân tích ngữ cảnh ý định của người dùng (tài chính, tiến độ chậm, thiếu thiết bị, vật liệu, rủi ro, hồ sơ PL02) và trả về:
1. expandedTerms: các từ khóa mở rộng tiếng Việt không dấu/có dấu liên quan
2. insights: nhận định ngắn gọn 1 câu trả lời trực tiếp câu hỏi tìm kiếm dựa trên dữ liệu trên
3. matches: tối đa 8 mục phù hợp nhất theo ngữ cảnh (kèm id chính xác, reason giải thích ngắn vì sao khớp, và score 1-100).`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              expandedTerms: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              insights: { type: Type.STRING },
              matches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    score: { type: Type.INTEGER },
                  },
                  required: ['id', 'reason', 'score'],
                },
              },
            },
            required: ['expandedTerms', 'insights', 'matches'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      res.json({ ok: true, result: JSON.parse(raw) });
    } catch (err) {
      const { status, message } = formatGeminiApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Server-side Gemini Multi-Turn Streaming Chatbot for Dashboard ("Tổng quan")
  app.post('/api/ai/chat', async (req, res) => {
    const { message, history, model, systemInstruction } = req.body || {};
    const cleanMessage = typeof message === 'string' ? message.trim() : '';
    if (!cleanMessage) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung câu hỏi trước khi gửi.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY chưa được cấu hình trên máy chủ.' });
      return;
    }

    const requestedModel = typeof model === 'string' ? model.replace(/^models\//, '').trim() : '';
    const safeModel =
      requestedModel === AI_FAST_MODEL || requestedModel === 'gemini-3.1-flash-lite'
        ? AI_FAST_MODEL
        : AI_MODEL;

    const cleanSystemInstruction =
      typeof systemInstruction === 'string' ? systemInstruction.trim().slice(0, 14000) : '';

    const mappedHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-24)) {
        if (!item || (item.role !== 'user' && item.role !== 'model')) continue;
        const text = typeof item.text === 'string' ? item.text.trim() : '';
        if (!text) continue;
        mappedHistory.push({
          role: item.role,
          parts: [{ text: text.slice(0, 12000) }],
        });
      }
    }

    try {
      const chat = ai.chats.create({
        model: safeModel,
        history: mappedHistory,
        config: {
          ...(cleanSystemInstruction ? { systemInstruction: cleanSystemInstruction } : {}),
          ...(safeModel === AI_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const stream = await chat.sendMessageStream({ message: cleanMessage.slice(0, 12000) });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let closed = false;
      req.on('close', () => {
        closed = true;
      });

      for await (const chunk of stream) {
        if (closed) break;
        const delta = chunk.text ?? '';
        if (delta) {
          res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
        }
      }

      if (!closed) {
        res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
        res.end();
      }
    } catch (err) {
      const { status, message } = formatGeminiApiError(err);
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      } else {
        try {
          res.write(`data: ${JSON.stringify({ type: 'error', error: message })}\n\n`);
          res.end();
        } catch {
          // ignore broken socket
        }
      }
    }
  });

  // Strictly restricted to authenticated Giám đốc đầu tư (role 'I')
  app.get('/api/export-source-zip', (req, res) => {
    const session = extractSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Yêu cầu đăng nhập hợp lệ trước khi tải mã nguồn.' });
      return;
    }
    if (session.role !== 'I') {
      res.status(403).json({
        error: 'Chỉ Giám đốc đầu tư mới được phép tải gói mã nguồn VS Code.',
      });
      return;
    }

    try {
      const entries = collectProjectSourceEntries(__dirname, 'pms-du-an-vscode');
      if (entries.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy tệp mã nguồn để đóng gói.' });
        return;
      }
      const zipBuffer = buildZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="pms-du-an-vscode.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.setHeader('X-PMS-Archive-Files', String(entries.length));
      res.send(zipBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi đóng gói mã nguồn.';
      res.status(500).json({ error: message });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  const serveProductionDist = () => {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(503).send('Ứng dụng chưa được build (thiếu thư mục dist). Hãy chạy npm run build.');
      }
    });
  };

  if (!isProd) {
    // HMR is disabled behind the AI Studio proxy; serve a zero-WebSocket
    // /@vite/client shim so Vite never opens a failing port-24678 WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export class ErrorOverlay extends HTMLElement {}
if (typeof customElements !== 'undefined' && !customElements.get('vite-error-overlay')) {
  customElements.define('vite-error-overlay', ErrorOverlay);
}
`);
    });

    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch {
      serveProductionDist();
    }
  } else {
    serveProductionDist();
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
