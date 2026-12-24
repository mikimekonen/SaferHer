import { SosSource, SosTriggerMode } from '@safeher/shared';

export interface OfflineSosPayload {
  clientAlertUuid: string;
  triggerMode: SosTriggerMode;
  source: SosSource;
  recipientIds?: string[];
  armOnly?: boolean;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  note?: string;
}

export interface QueuedOfflineSosRecord {
  clientAlertUuid: string;
  payload: OfflineSosPayload;
  queuedAt: string;
  attemptCount: number;
  lastError: string;
}

const DB_NAME = 'safeher_offline_sos_v1';
const STORE_NAME = 'queued_alerts';
const DB_VERSION = 1;

const memoryFallback = new Map<string, QueuedOfflineSosRecord>();

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'clientAlertUuid' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function enqueueOfflineSos(record: QueuedOfflineSosRecord): Promise<void> {
  memoryFallback.set(record.clientAlertUuid, record);
  const db = await openDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export async function listOfflineSos(): Promise<QueuedOfflineSosRecord[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(memoryFallback.values()).sort((a, b) =>
      a.queuedAt.localeCompare(b.queuedAt),
    );
  }

  return new Promise<QueuedOfflineSosRecord[]>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const rows = (req.result as QueuedOfflineSosRecord[]) ?? [];
      resolve(rows.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt)));
    };
    req.onerror = () => {
      db.close();
      resolve(Array.from(memoryFallback.values()));
    };
  });
}

export async function removeOfflineSos(clientAlertUuid: string): Promise<void> {
  memoryFallback.delete(clientAlertUuid);
  const db = await openDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(clientAlertUuid);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export function generateClientAlertUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
