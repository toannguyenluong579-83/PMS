import { AppUser, FormAttachment } from '../core/pmsData';
import { MAX_ATTACHMENT_BYTES, getCurrentDateIso } from '../core/pmsEngine';
import {
  BLOB_OFFLOAD_THRESHOLD_BYTES,
  resolveBlobDataUrl,
  saveEncryptedBlobFromDataUrl,
  triggerBlobDownload,
} from './blobVault';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Không thể đọc tệp ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export async function readFormAttachmentFiles(params: {
  files: FileList | File[];
  actor: AppUser;
  stepIndex: number;
  uploadedAt?: string;
}): Promise<{ attachments: FormAttachment[]; rejectedNames: string[]; quotaError?: string }> {
  const { files, actor, stepIndex, uploadedAt = getCurrentDateIso() } = params;
  const list = Array.from(files);
  const attachments: FormAttachment[] = [];
  const rejectedNames: string[] = [];
  let quotaError: string | undefined;

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    if (file.size > MAX_ATTACHMENT_BYTES) {
      rejectedNames.push(file.name);
      continue;
    }
    const dataUrl = await readFileAsDataUrl(file);
    let blobId: string | undefined;
    let inlineDataUrl: string | undefined = dataUrl;

    if (file.size > BLOB_OFFLOAD_THRESHOLD_BYTES) {
      const saved = await saveEncryptedBlobFromDataUrl({
        dataUrl,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        sizeBytes: file.size,
      });
      if (saved?.quotaError) {
        quotaError = saved.quotaError;
        rejectedNames.push(file.name);
        continue;
      }
      if (saved?.blobId) {
        blobId = saved.blobId;
        inlineDataUrl = undefined;
      }
    }

    attachments.push({
      id: `ATT-${Date.now().toString(36).toUpperCase()}-${i}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      uploadedBy: actor.name,
      roleCode: actor.role,
      stepIndex,
      uploadedAt,
      ...(inlineDataUrl ? { dataUrl: inlineDataUrl } : {}),
      ...(blobId ? { blobId } : {}),
    });
  }

  return { attachments, rejectedNames, ...(quotaError ? { quotaError } : {}) };
}

export async function downloadFormAttachment(att: FormAttachment): Promise<boolean> {
  const resolved = att.dataUrl || (await resolveBlobDataUrl(att.blobId));
  if (!resolved) return false;
  return triggerBlobDownload(resolved, att.fileName, att.mimeType);
}
