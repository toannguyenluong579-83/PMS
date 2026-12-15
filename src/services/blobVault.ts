import { EncryptedEnvelope, base64ToBytes, decryptPayload, encryptPayload } from '../core/cryptoVault';
import {
  getOrCreateDeviceId,
  deleteLocalEncryptedBlob,
  listBlobOutbox,
  loadLocalEncryptedBlob,
  queueBlobOutbox,
  removeBlobOutbox,
  saveLocalEncryptedBlob,
} from './offlineVaultDb';
import { getActiveChannelCredentials } from './pmsSession';

export const BLOB_OFFLOAD_THRESHOLD_BYTES = 32 * 1024; // 32 KB

export interface BlobPayload {
  dataUrl: string;
  mimeType: string;
  fileName?: string;
}

export interface ChannelStorageStats {
  usedBytes: number;
  maxBytes: number;
  blobCount: number;
  envelopeBytes: number;
}

function makeBlobId(prefix = 'BLB'): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase()}`;
}

export async function uploadEncryptedBlobToRelay(
  blobId: string,
  envelope: EncryptedEnvelope
): Promise<{ ok: boolean; error?: string; stats?: ChannelStorageStats }> {
  const creds = getActiveChannelCredentials();
  if (!creds) return { ok: false, error: 'Chưa cấu hình kênh đồng bộ E2EE.' };
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) return { ok: false, error: 'Thiết bị đang ngoại tuyến.' };

  try {
    const res = await fetch(
      `${creds.relayBaseUrl}/api/blobs/${encodeURIComponent(creds.channelId)}/${encodeURIComponent(blobId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-PMS-Channel-Auth': creds.channelAuthToken,
        },
        body: JSON.stringify({ envelope }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      stats?: ChannelStorageStats;
    };
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || `Không thể tải tệp lên kho lưu trữ (HTTP ${res.status}).`,
      };
    }
    return { ok: true, stats: data.stats };
  } catch {
    return { ok: false, error: 'Lỗi kết nối máy chủ lưu trữ tệp.' };
  }
}

export async function saveEncryptedBlobFromDataUrl(params: {
  dataUrl: string;
  mimeType: string;
  fileName?: string;
  sizeBytes?: number;
}): Promise<{ blobId: string; uploaded: boolean; quotaError?: string } | null> {
  const creds = getActiveChannelCredentials();
  if (!creds) return null;

  const blobId = makeBlobId('BLB');
  const dev = await getOrCreateDeviceId();
  const envelope = await encryptPayload<BlobPayload>(
    {
      dataUrl: params.dataUrl,
      mimeType: params.mimeType,
      fileName: params.fileName,
    },
    creds.passphrase,
    {
      revision: 1,
      updatedAt: new Date().toISOString(),
      deviceId: dev.deviceId,
    }
  );

  await saveLocalEncryptedBlob({
    id: blobId,
    channelId: creds.channelId,
    envelope,
    sizeBytes: params.sizeBytes || params.dataUrl.length,
    updatedAt: envelope.updatedAt,
  });

  const pushed = await uploadEncryptedBlobToRelay(blobId, envelope);
  if (!pushed.ok) {
    if (pushed.error && pushed.error.includes('vượt giới hạn')) {
      await deleteLocalEncryptedBlob(blobId);
      return { blobId, uploaded: false, quotaError: pushed.error };
    }
    await queueBlobOutbox({
      id: blobId,
      channelId: creds.channelId,
      createdAt: envelope.updatedAt,
    });
    return { blobId, uploaded: false };
  }

  return { blobId, uploaded: true };
}

export async function flushBlobOutbox(): Promise<{
  flushedCount: number;
  remainingCount: number;
}> {
  const creds = getActiveChannelCredentials();
  if (!creds) return { flushedCount: 0, remainingCount: 0 };
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) {
    const queued = await listBlobOutbox();
    return { flushedCount: 0, remainingCount: queued.length };
  }

  const queued = await listBlobOutbox();
  let flushedCount = 0;
  let remainingCount = 0;

  for (const item of queued) {
    const localRec = await loadLocalEncryptedBlob(item.id);
    if (!localRec) {
      await removeBlobOutbox(item.id);
      continue;
    }
    const res = await uploadEncryptedBlobToRelay(item.id, localRec.envelope);
    if (res.ok) {
      await removeBlobOutbox(item.id);
      flushedCount += 1;
    } else {
      remainingCount += 1;
    }
  }

  return { flushedCount, remainingCount };
}

export async function resolveBlobDataUrl(blobId?: string): Promise<string | null> {
  if (!blobId) return null;
  const creds = getActiveChannelCredentials();
  if (!creds) return null;

  const localRec = await loadLocalEncryptedBlob(blobId);
  if (localRec?.envelope) {
    try {
      const payload = await decryptPayload<BlobPayload>(localRec.envelope, creds.passphrase);
      if (payload?.dataUrl) return payload.dataUrl;
    } catch {
      // fall through to remote fetch if local cache passphrase mismatched
    }
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) return null;

  try {
    const res = await fetch(
      `${creds.relayBaseUrl}/api/blobs/${encodeURIComponent(creds.channelId)}/${encodeURIComponent(blobId)}`,
      {
        headers: {
          'X-PMS-Channel-Auth': creds.channelAuthToken,
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; envelope?: EncryptedEnvelope };
    if (!data.ok || !data.envelope) return null;
    const payload = await decryptPayload<BlobPayload>(data.envelope, creds.passphrase);
    if (!payload?.dataUrl) return null;

    await saveLocalEncryptedBlob({
      id: blobId,
      channelId: creds.channelId,
      envelope: data.envelope,
      sizeBytes: payload.dataUrl.length,
      updatedAt: data.envelope.updatedAt || new Date().toISOString(),
    });
    return payload.dataUrl;
  } catch {
    return null;
  }
}

export async function deleteStoredBlob(blobId?: string): Promise<void> {
  if (!blobId) return;
  await deleteLocalEncryptedBlob(blobId);
  const creds = getActiveChannelCredentials();
  if (!creds) return;
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) return;
  try {
    await fetch(
      `${creds.relayBaseUrl}/api/blobs/${encodeURIComponent(creds.channelId)}/${encodeURIComponent(blobId)}`,
      {
        method: 'DELETE',
        headers: {
          'X-PMS-Channel-Auth': creds.channelAuthToken,
        },
      }
    );
  } catch {
    // ignore remote cleanup error
  }
}

export async function fetchChannelStorageStats(): Promise<ChannelStorageStats | null> {
  const creds = getActiveChannelCredentials();
  if (!creds) return null;
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) return null;

  try {
    const res = await fetch(
      `${creds.relayBaseUrl}/api/storage/stats?channelId=${encodeURIComponent(creds.channelId)}`,
      {
        headers: {
          'X-PMS-Channel-Auth': creds.channelAuthToken,
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as ChannelStorageStats & { ok?: boolean };
    if (!data.ok) return null;
    return {
      usedBytes: Number(data.usedBytes || 0),
      maxBytes: Number(data.maxBytes || 500 * 1024 * 1024),
      blobCount: Number(data.blobCount || 0),
      envelopeBytes: Number(data.envelopeBytes || 0),
    };
  } catch {
    return null;
  }
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    return new Blob([dataUrl], { type: fallbackMime });
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;

  if (/;base64/i.test(header)) {
    const bytes = base64ToBytes(body);
    return new Blob([bytes.buffer as ArrayBuffer], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

export function triggerBlobDownload(
  dataUrl: string,
  fileName: string,
  fallbackMime = 'application/octet-stream'
): boolean {
  if (!dataUrl || typeof document === 'undefined') return false;
  const blob = dataUrlToBlob(dataUrl, fallbackMime);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return true;
}
