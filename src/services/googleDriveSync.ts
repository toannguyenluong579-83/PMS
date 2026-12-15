import { EncryptedEnvelope } from '../core/cryptoVault';
import { getDriveAccessToken } from './googleDriveAuth';

const SYNC_FILENAME = 'pms-e2ee-sync-v1.enc.json';
const BACKUP_FOLDER_NAME = 'PMS E2EE Backups';

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  size: string;
  description?: string;
}

function authHeaders(token: string, extra?: Record<string, string>) {
  return {
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

function requireToken(): string {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error('Vui lòng đăng nhập Google Drive trước khi đồng bộ hoặc sao lưu.');
  }
  return token;
}

// 1. Real-time Cloud Sync via Google Drive hidden appDataFolder
export async function findAppDataSyncFile(token: string): Promise<string | null> {
  const q = encodeURIComponent(`name = '${SYNC_FILENAME}' and trashed = false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`,
    { headers: authHeaders(token) }
  );
  if (!res.ok) {
    throw new Error(`Drive API error (${res.status})`);
  }
  const data = await res.json();
  return data.files?.[0]?.id || null;
}

export async function readSyncEnvelopeFromDrive(): Promise<EncryptedEnvelope | null> {
  const token = requireToken();
  const fileId = await findAppDataSyncFile(token);
  if (!fileId) return null;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(`Không đọc được dữ liệu đồng bộ từ Drive (${res.status}).`);
  return (await res.json()) as EncryptedEnvelope;
}

export async function writeSyncEnvelopeToDrive(envelope: EncryptedEnvelope): Promise<string> {
  const token = requireToken();
  const existingId = await findAppDataSyncFile(token);
  const bodyContent = JSON.stringify(envelope);

  if (existingId) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: authHeaders(token, { 'Content-Type': 'application/json' }),
        body: bodyContent,
      }
    );
    if (!res.ok) throw new Error(`Không thể cập nhật đồng bộ Drive (${res.status}).`);
    return existingId;
  }

  const boundary = '-------pms_e2ee_boundary_314159';
  const metadata = JSON.stringify({
    name: SYNC_FILENAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${bodyContent}\r\n--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: authHeaders(token, {
        'Content-Type': `multipart/related; boundary="${boundary}"`,
      }),
      body: multipart,
    }
  );
  if (!res.ok) throw new Error(`Không thể khởi tạo tệp đồng bộ trên Drive (${res.status}).`);
  const created = await res.json();
  return created.id;
}

// 2. User-Visible High-Security Encrypted Backups via drive.file
export async function ensureDriveBackupFolder(token: string): Promise<string> {
  const q = encodeURIComponent(
    `name = '${BACKUP_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    { headers: authHeaders(token) }
  );
  if (!res.ok) throw new Error(`Không thể truy vấn thư mục sao lưu (${res.status}).`);
  const data = await res.json();
  if (data.files?.[0]?.id) return data.files[0].id;

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) throw new Error(`Không thể tạo thư mục sao lưu trên Drive (${createRes.status}).`);
  const folder = await createRes.json();
  return folder.id;
}

export async function listDriveBackups(): Promise<DriveBackupFile[]> {
  const token = requireToken();
  const folderId = await ensureDriveBackupFolder(token);
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size,description)`,
    { headers: authHeaders(token) }
  );
  if (!res.ok) throw new Error(`Không tải được danh sách bản sao lưu Drive (${res.status}).`);
  const data = await res.json();
  return (data.files || []) as DriveBackupFile[];
}

export async function createDriveBackup(
  label: string,
  envelope: EncryptedEnvelope
): Promise<DriveBackupFile> {
  const token = requireToken();
  const folderId = await ensureDriveBackupFolder(token);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_') || 'snapshot';
  const fileName = `PMS_${safeLabel}_${stamp}.pmsenc`;
  const boundary = '-------pms_backup_boundary_271828';
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    description: `AES-256-GCM E2EE Backup · rev ${envelope.revision} · SHA256 ${envelope.sha256.slice(0, 12)}`,
    mimeType: 'application/json',
  });
  const body = JSON.stringify(envelope, null, 2);
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,description',
    {
      method: 'POST',
      headers: authHeaders(token, {
        'Content-Type': `multipart/related; boundary="${boundary}"`,
      }),
      body: multipart,
    }
  );
  if (!res.ok) throw new Error(`Tạo bản sao lưu Google Drive thất bại (${res.status}).`);
  return (await res.json()) as DriveBackupFile;
}

export async function downloadDriveBackup(fileId: string): Promise<EncryptedEnvelope> {
  const token = requireToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(`Không tải được bản sao lưu (${res.status}).`);
  return (await res.json()) as EncryptedEnvelope;
}

export async function deleteDriveBackup(fileId: string): Promise<void> {
  const token = requireToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(`Không xóa được bản sao lưu trên Drive (${res.status}).`);
}
