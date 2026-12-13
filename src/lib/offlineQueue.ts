// Durable, owner-bound offline saves. Legacy array data remains recoverable.
export type PendingOp = 'insert' | 'update';
export interface PendingSave {
  ownerId: string;
  version: 2;
  id: string;
  op: PendingOp;
  rowId?: string;
  setupType: 'base' | 'heat' | 'main' | 'extra1' | 'extra2' | 'extra3';
  setupName: string;
  payload: Record<string, unknown>;
  queuedAt: number;
}
const QUEUE_KEY = 'onlyfast_pending_saves_v1';
const ITEM_PREFIX = QUEUE_KEY + ':v2:';

function readStoredQueue(): PendingSave[] {
  const raw = localStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Legacy pending saves require recovery');
  return parsed;
}

function own(item: PendingSave | null, ownerId: string): item is PendingSave {
  return !!item && item.version === 2 && item.ownerId === ownerId && item.payload?.user_id === ownerId;
}

function storedItems(): PendingSave[] {
  const entries: PendingSave[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(ITEM_PREFIX)) continue;
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      if (value) entries.push(value);
    } catch { /* Leave malformed storage intact for recovery. */ }
  }
  return entries;
}

export function readQueue(ownerId?: string | null): PendingSave[] {
  if (!ownerId) return [];
  let legacy: PendingSave[] = [];
  try { legacy = readStoredQueue(); } catch { /* Retain the raw legacy value. */ }
  return [...legacy, ...storedItems()].filter(item => own(item, ownerId))
    .sort((a,b) => a.queuedAt - b.queuedAt);
}

// Kept for explicit legacy recovery. New operations use separate keys so tabs
// cannot overwrite other queued operations through an array read/modify/write.
export function writeQueue(queue: PendingSave[]): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

function itemKey(item: Pick<PendingSave, 'ownerId' | 'setupType' | 'rowId' | 'payload'>): string {
  const row = item.rowId || item.payload.id;
  if (typeof row !== 'string' || !row) throw new Error('Pending save requires a stable row ID');
  return ITEM_PREFIX + item.ownerId + ':' + item.setupType + ':' + row;
}

export function enqueue(item: Omit<PendingSave, 'id' | 'queuedAt' | 'version'>): PendingSave {
  if (!item.ownerId || item.payload.user_id !== item.ownerId) throw new Error('Pending save owner mismatch');
  const value: PendingSave = { ...item, version: 2, id: crypto.randomUUID(), queuedAt: Date.now() };
  localStorage.setItem(itemKey(value), JSON.stringify(value));
  return value;
}

export function removeFromQueue(id: string, ownerId: string): void {
  for (const item of storedItems().filter(item => own(item, ownerId) && item.id === id)) {
    const key = itemKey(item);
    // A newer edit of this same row may have replaced the in-flight snapshot.
    const current = JSON.parse(localStorage.getItem(key) || 'null');
    if (current?.id === id) localStorage.removeItem(key);
  }
  try {
    const legacy = readStoredQueue();
    const remaining = legacy.filter(item => !own(item, ownerId) || item.id !== id);
    if (remaining.length !== legacy.length) writeQueue(remaining);
  } catch { /* Unknown ownership and malformed legacy data are retained. */ }
}

export function clearQueue(ownerId: string): void {
  for (const item of readQueue(ownerId)) removeFromQueue(item.id, ownerId);
}
export function queueSize(ownerId: string): number { return readQueue(ownerId).length; }

function pendingRowId(item: PendingSave): string {
  const { id } = item.payload;
  const rowId = item.op === 'insert' ? id ?? item.rowId : item.rowId;
  if ((item.op !== 'insert' && item.op !== 'update') || typeof rowId !== 'string' || !rowId ||
      (id !== undefined && id !== rowId) || (item.rowId !== undefined && item.rowId !== rowId)) {
    throw new Error('PENDING_SETUP_ID_INVALID');
  }
  return rowId;
}

type SavedSetupIdentity = { id: string; user_id: string };

export function confirmPendingSave(item: PendingSave, row: SavedSetupIdentity | null): void {
  if (row?.id !== pendingRowId(item) || row.user_id !== item.ownerId) {
    throw new Error('SETUP_WRITE_UNCONFIRMED');
  }
}

export type SetupSyncFailure = { item: PendingSave; error: unknown };

const drains = new Map<string, Promise<SetupSyncFailure | null>>();
export function drainOwnedQueue(ownerId: string, replay: {
  currentUser(): Promise<string | null>;
  save(item: PendingSave, rowId: string): Promise<SavedSetupIdentity | null>;
  changed(): void;
}): Promise<SetupSyncFailure | null> {
  const pending = drains.get(ownerId);
  if (pending) return pending;
  const run = async (): Promise<SetupSyncFailure | null> => {
    for (const item of readQueue(ownerId)) {
      try {
        if (await replay.currentUser() !== ownerId) throw new Error('SETUP_SIGN_IN_REQUIRED');
        const row = await replay.save(item, pendingRowId(item));
        confirmPendingSave(item, row);
      } catch (error) {
        return { item, error };
      }
      removeFromQueue(item.id, ownerId);
      if (await replay.currentUser() === ownerId) replay.changed();
    }
    return null;
  };
  const task = typeof navigator !== 'undefined' && navigator.locks
    ? Promise.resolve(navigator.locks.request(`onlyfast-save-queue:${ownerId}`, run))
    : run();
  const finished = task.finally(() => { drains.delete(ownerId); });
  drains.set(ownerId, finished);
  return finished;
}

const syncReasons: Record<string, string> = {
  SETUP_SIGN_IN_REQUIRED: 'Sign in with the account that saved this change and try again.',
  PENDING_SETUP_ID_INVALID: 'The saved change is missing a valid setup reference.',
  SETUP_WRITE_UNCONFIRMED: 'The server did not confirm saving this setup.',
  ROOKIE_SETUP_EDIT_LOCKED: 'This race weekend is past the 48-hour Rookie edit window.',
  ROOKIE_RACE_WEEKEND_LIMIT: 'Your Rookie plan has reached its race weekend limit.',
  ROOKIE_BASE_SETUP_LIMIT: 'Your Rookie plan has reached its base setup limit.',
  SETUP_VEHICLE_LOCKED: 'This setup’s vehicle class is locked for your account.',
  SETUP_SCHEDULE_OWNER_REQUIRED: 'The linked schedule entry is unavailable to this account.',
  SETUP_WEEKEND_OWNER_REQUIRED: 'The linked race weekend is unavailable to this account.',
  SETUP_WEEKEND_MISMATCH: 'The setup does not match its linked race weekend.',
  SETUP_IDENTITY_IMMUTABLE: 'The saved change would alter the setup’s vehicle or race weekend identity.',
  SETUP_NAME_REQUIRED: 'The setup needs a name.',
  PGRST116: 'The setup is unavailable to this account.',
  PGRST204: 'The server does not recognize a field in this setup.',
  '42703': 'The server does not recognize a field in this setup.',
  '42501': 'The server denied permission to save this setup.',
  '23503': 'A record linked to this setup is unavailable.',
  '23505': 'This setup conflicts with a saved record.',
  '23514': 'A setup value does not meet the server’s requirements.',
  '22P02': 'A setup value is in a format the server cannot save.',
};

export function setupSyncError(error: unknown): string {
  const { code, message, status } = (error ?? {}) as { code?: string; message?: string; status?: number };
  if (status === 401 || /^PGRST30[1-3]$/.test(code ?? '') || code === 'refresh_token_not_found') {
    return syncReasons.SETUP_SIGN_IN_REQUIRED;
  }
  if (/^PGRST00[0-3]$/.test(code ?? '')) return `The setup service is temporarily unavailable. Try again shortly. (${code})`;
  if (isNetworkError(error)) return 'Check your internet connection and try again.';
  const reason = [message, code].find(value => value && Object.prototype.hasOwnProperty.call(syncReasons, value));
  const description = reason ? syncReasons[reason] : 'The server could not save this setup.';
  return code && /^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(code) ? `${description} (${code})` : description;
}

export function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  const error = err as { code?: string; message?: string; status?: number };
  const message = String(error.message || err).toLowerCase();
  return ['failed to fetch','networkerror','network request failed','load failed','timeout','timed out','504','502','503','gateway']
    .some(text => message.includes(text)) || [504,502,503].includes(error.status || 0) || /^PGRST00[0-3]$/.test(error.code ?? '');
}
