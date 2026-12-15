import { EncryptedEnvelope } from '../core/cryptoVault';

const DB_NAME = 'pms_e2ee_vault_db';
const DB_VERSION = 2;
const STORE_VAULT = 'vault';
const STORE_OUTBOX = 'outbox';
const STORE_META = 'meta';
const STORE_BLOBS = 'blobs';
const STORE_BLOB_OUTBOX = 'blob_outbox';

export interface OutboxMutation {
  id: string;
  createdAt: string;
  summary: string;
  revision: number;
}

export interface StoredEncryptedBlobRecord {
  id: string;
  channelId: string;
  envelope: EncryptedEnvelope;
  sizeBytes: number;
  updatedAt: string;
}

export interface BlobOutboxEntry {
  id: string;
  channelId: string;
  createdAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        db.createObjectStore(STORE_VAULT, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOB_OUTBOX)) {
        db.createObjectStore(STORE_BLOB_OUTBOX, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveEncryptedVault(envelope: EncryptedEnvelope): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VAULT, 'readwrite');
    tx.objectStore(STORE_VAULT).put({ id: 'active_envelope', envelope });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadEncryptedVault(): Promise<EncryptedEnvelope | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_VAULT, 'readonly');
      const req = tx.objectStore(STORE_VAULT).get('active_envelope');
      req.onsuccess = () => resolve(req.result?.envelope || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearEncryptedVault(): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        [STORE_VAULT, STORE_OUTBOX, STORE_BLOBS, STORE_BLOB_OUTBOX],
        'readwrite'
      );
      tx.objectStore(STORE_VAULT).clear();
      tx.objectStore(STORE_OUTBOX).clear();
      tx.objectStore(STORE_BLOBS).clear();
      tx.objectStore(STORE_BLOB_OUTBOX).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveLocalEncryptedBlob(record: StoredEncryptedBlobRecord): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLocalEncryptedBlob(
  blobId: string
): Promise<StoredEncryptedBlobRecord | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(blobId);
      req.onsuccess = () => resolve((req.result as StoredEncryptedBlobRecord) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalEncryptedBlob(blobId: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction([STORE_BLOBS, STORE_BLOB_OUTBOX], 'readwrite');
      tx.objectStore(STORE_BLOBS).delete(blobId);
      tx.objectStore(STORE_BLOB_OUTBOX).delete(blobId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function queueBlobOutbox(entry: BlobOutboxEntry): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_BLOB_OUTBOX, 'readwrite');
      tx.objectStore(STORE_BLOB_OUTBOX).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function removeBlobOutbox(blobId: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_BLOB_OUTBOX, 'readwrite');
      tx.objectStore(STORE_BLOB_OUTBOX).delete(blobId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function listBlobOutbox(): Promise<BlobOutboxEntry[]> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_BLOB_OUTBOX, 'readonly');
      const req = tx.objectStore(STORE_BLOB_OUTBOX).getAll();
      req.onsuccess = () => resolve((req.result as BlobOutboxEntry[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function queueOutboxMutation(entry: OutboxMutation): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function listOutboxMutations(): Promise<OutboxMutation[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const req = tx.objectStore(STORE_OUTBOX).getAll();
      req.onsuccess = () => resolve((req.result as OutboxMutation[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function clearOutboxMutations(): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getOrCreateDeviceId(): Promise<{ deviceId: string; deviceName: string }> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobile = /iphone|ipad|android|mobile/i.test(ua);
  const deviceName = isMobile ? 'Thiết bị di động' : 'Máy tính làm việc';
  try {
    const db = await openDb();
    const existing = await new Promise<string | null>((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('device_id');
      req.onsuccess = () => resolve(req.result?.value || null);
      req.onerror = () => resolve(null);
    });
    if (existing) {
      return { deviceId: existing, deviceName };
    }
    const fresh = `dev-${Math.random().toString(36).slice(2, 10)}`;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ id: 'device_id', value: fresh });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    return { deviceId: fresh, deviceName };
  } catch {
    return { deviceId: 'dev-session', deviceName };
  }
}

export interface StoredSyncSettings {
  remoteRelayUrl: string;
  rememberPassphrase: boolean;
  savedPassphrase?: string;
}

export async function loadSyncSettings(): Promise<StoredSyncSettings | null> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('sync_settings');
      req.onsuccess = () => resolve((req.result?.value as StoredSyncSettings) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveSyncSettings(settings: StoredSyncSettings): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ id: 'sync_settings', value: settings });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export interface StoredAuthSession {
  userId: number;
  email: string;
  loggedInAt: string;
}

export async function loadAuthSession(): Promise<StoredAuthSession | null> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('auth_session');
      req.onsuccess = () => resolve((req.result?.value as StoredAuthSession) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveAuthSession(session: StoredAuthSession | null): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      if (session) {
        tx.objectStore(STORE_META).put({ id: 'auth_session', value: session });
      } else {
        tx.objectStore(STORE_META).delete('auth_session');
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}


