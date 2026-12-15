import pg from 'pg';

const { Pool } = pg;

export interface PgEncryptedRelayEntry {
  envelope: Record<string, unknown>;
  receivedAt: string;
  authHash?: string;
}

let pool: pg.Pool | null = null;
let pgReady = false;
let pgLastError: string | null = null;

export function isPgConfigured(): boolean {
  const url = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
  const host = (process.env.PGHOST || '').trim();
  return Boolean(url || host);
}

export function isPgActive(): boolean {
  return Boolean(pool && pgReady);
}

export function getPgStatus(): {
  configured: boolean;
  connected: boolean;
  lastError: string | null;
} {
  return {
    configured: isPgConfigured(),
    connected: pgReady,
    lastError: pgLastError,
  };
}

function buildPoolConfig(): pg.PoolConfig {
  const connectionString = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
  const wantsSsl =
    process.env.DATABASE_SSL === 'true' ||
    process.env.PGSSLMODE === 'require' ||
    /sslmode=(require|verify-full|verify-ca)/i.test(connectionString);

  const base: pg.PoolConfig = {
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(wantsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };

  if (connectionString) {
    return {
      ...base,
      connectionString,
    };
  }

  return {
    ...base,
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE,
  };
}

export async function initPgStorage(
  syncChannels: Map<string, PgEncryptedRelayEntry>,
  channelAuthHashes: Map<string, string>
): Promise<boolean> {
  if (!isPgConfigured()) {
    return false;
  }

  try {
    pool = new Pool(buildPoolConfig());
    pool.on('error', (err) => {
      pgLastError = err.message;
      console.error('[PMS-PG-ERROR]', err.message);
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS pms_sync_channels (
        channel_id TEXT PRIMARY KEY,
        envelope JSONB NOT NULL,
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        auth_hash TEXT NOT NULL
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS pms_encrypted_blobs (
        channel_id TEXT NOT NULL,
        blob_id TEXT NOT NULL,
        envelope JSONB NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (channel_id, blob_id)
      );
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_pms_encrypted_blobs_channel
      ON pms_encrypted_blobs (channel_id);
    `);

    const res = await pool.query<{
      channel_id: string;
      envelope: Record<string, unknown>;
      received_at: Date | string;
      auth_hash: string;
    }>('SELECT channel_id, envelope, received_at, auth_hash FROM pms_sync_channels');

    for (const row of res.rows) {
      if (row.channel_id && row.envelope && row.auth_hash) {
        const receivedAt =
          row.received_at instanceof Date
            ? row.received_at.toISOString()
            : String(row.received_at || new Date().toISOString());
        syncChannels.set(row.channel_id, {
          envelope: row.envelope,
          receivedAt,
          authHash: row.auth_hash,
        });
        channelAuthHashes.set(row.channel_id, row.auth_hash);
      }
    }

    pgReady = true;
    pgLastError = null;
    console.log(
      `[PMS-PG] Kết nối PostgreSQL thành công. Đã nạp ${res.rows.length} kênh dữ liệu mã hóa.`
    );
    return true;
  } catch (err) {
    pgReady = false;
    pgLastError = err instanceof Error ? err.message : String(err);
    console.error('[PMS-PG] Không thể kết nối PostgreSQL, chuyển về chế độ lưu tệp cục bộ:', pgLastError);
    if (pool) {
      await pool.end().catch(() => {});
      pool = null;
    }
    return false;
  }
}

export async function saveChannelToPg(
  channelId: string,
  entry: PgEncryptedRelayEntry
): Promise<void> {
  if (!pool || !pgReady) return;
  await pool.query(
    `
      INSERT INTO pms_sync_channels (channel_id, envelope, received_at, auth_hash)
      VALUES ($1, $2::jsonb, $3::timestamptz, $4)
      ON CONFLICT (channel_id)
      DO UPDATE SET
        envelope = EXCLUDED.envelope,
        received_at = EXCLUDED.received_at,
        auth_hash = EXCLUDED.auth_hash
    `,
    [channelId, JSON.stringify(entry.envelope), entry.receivedAt, entry.authHash || '']
  );
}

export async function getChannelBlobStatsFromPg(
  channelId: string
): Promise<{ blobBytes: number; blobCount: number }> {
  if (!pool || !pgReady) return { blobBytes: 0, blobCount: 0 };
  const res = await pool.query<{ blob_count: number; blob_bytes: string | number }>(
    `
      SELECT
        COUNT(*)::int AS blob_count,
        COALESCE(SUM(size_bytes), 0)::bigint AS blob_bytes
      FROM pms_encrypted_blobs
      WHERE channel_id = $1
    `,
    [channelId]
  );
  const row = res.rows[0];
  return {
    blobCount: Number(row?.blob_count || 0),
    blobBytes: Number(row?.blob_bytes || 0),
  };
}

export async function getBlobSizeFromPg(
  channelId: string,
  blobId: string
): Promise<number> {
  if (!pool || !pgReady) return 0;
  const res = await pool.query<{ size_bytes: number }>(
    'SELECT size_bytes FROM pms_encrypted_blobs WHERE channel_id = $1 AND blob_id = $2',
    [channelId, blobId]
  );
  return Number(res.rows[0]?.size_bytes || 0);
}

export async function putBlobToPg(
  channelId: string,
  blobId: string,
  envelope: Record<string, unknown>,
  sizeBytes: number
): Promise<void> {
  if (!pool || !pgReady) return;
  await pool.query(
    `
      INSERT INTO pms_encrypted_blobs (channel_id, blob_id, envelope, size_bytes, updated_at)
      VALUES ($1, $2, $3::jsonb, $4, NOW())
      ON CONFLICT (channel_id, blob_id)
      DO UPDATE SET
        envelope = EXCLUDED.envelope,
        size_bytes = EXCLUDED.size_bytes,
        updated_at = NOW()
    `,
    [channelId, blobId, JSON.stringify(envelope), sizeBytes]
  );
}

export async function getBlobFromPg(
  channelId: string,
  blobId: string
): Promise<{ envelope: Record<string, unknown>; updatedAt: string } | null> {
  if (!pool || !pgReady) return null;
  const res = await pool.query<{ envelope: Record<string, unknown>; updated_at: Date | string }>(
    'SELECT envelope, updated_at FROM pms_encrypted_blobs WHERE channel_id = $1 AND blob_id = $2',
    [channelId, blobId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    envelope: row.envelope,
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export async function deleteBlobFromPg(
  channelId: string,
  blobId: string
): Promise<void> {
  if (!pool || !pgReady) return;
  await pool.query(
    'DELETE FROM pms_encrypted_blobs WHERE channel_id = $1 AND blob_id = $2',
    [channelId, blobId]
  );
}

export async function checkPgHealth(): Promise<boolean> {
  if (!pool || !pgReady) return false;
  try {
    await pool.query('SELECT 1');
    pgLastError = null;
    return true;
  } catch (err) {
    pgLastError = err instanceof Error ? err.message : String(err);
    return false;
  }
}
