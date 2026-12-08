import {
  dispatchLocalRequest,
  getPersistedSessionToken,
  LocalDbError,
  processLocalImageUploads,
  setPersistedSessionToken,
} from './localDb';

let memoryToken: string | null = getPersistedSessionToken();

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  setPersistedSessionToken(token);
}

export function getAuthToken(): string | null {
  return memoryToken || getPersistedSessionToken();
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Routes all application requests directly to the on-device persistent local
 * database (IndexedDB + localStorage) — zero remote API calls and zero 404s.
 */
export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  try {
    return await dispatchLocalRequest<T>(url, {
      method: options.method || 'GET',
      body: options.body,
      token: getAuthToken(),
    });
  } catch (err: any) {
    if (err instanceof LocalDbError) {
      throw new ApiError(err.message, err.status);
    }
    throw new ApiError(err?.message || 'Local storage operation failed.', 500);
  }
}

export async function uploadImages(files: FileList | File[]): Promise<string[]> {
  try {
    return await processLocalImageUploads(files);
  } catch (err: any) {
    throw new ApiError(err?.message || 'Image upload failed.', err?.status || 400);
  }
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatRelativeDate(dateStr: string): string {
  if (!dateStr) return '';
  const normalized = dateStr.includes('T') ? dateStr : `${dateStr.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
