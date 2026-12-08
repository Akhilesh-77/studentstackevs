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

async function fetchGeminiProxy<T>(endpoint: string, payload: unknown, timeoutMs = 14000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'StudentStack',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(
        typeof data?.error === 'string' ? data.error : `AI service error (${res.status})`,
        res.status
      );
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

function parseBody(body: BodyInit | null | undefined): Record<string, any> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body as Record<string, any>;
}

/**
 * Hybrid Local-First + Secure Server-Side AI router:
 * - All user accounts, listings, requests, swaps, messages, bookmarks, and admin
 *   operations run directly against the persistent on-device database (zero 404s,
 *   full offline support).
 * - AI features (Fair Price AI, Description Writer, Smart Search, StackMate Chat)
 *   call the secure server-side `/api/gemini/*` proxy with real local marketplace
 *   context and gracefully fall back to the local on-device engine if offline or
 *   the API is unavailable, transparently annotating the source.
 */
export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const token = getAuthToken();

  try {
    // 1. Fair Price AI: Gemini server proxy -> transparent local fallback
    if (method === 'POST' && url === '/api/ai/fair-price') {
      const payload = parseBody(options.body);
      const compCtx = await dispatchLocalRequest<{
        categoryName: string;
        comparables: unknown[];
      }>('/api/ai/comparables', {
        method: 'POST',
        body: payload,
        token,
      });

      try {
        return await fetchGeminiProxy<T>('/api/gemini/fair-price', {
          title: payload.title,
          category: compCtx.categoryName || payload.category,
          condition: payload.condition,
          exchangeType: payload.exchangeType,
          rentalDuration: payload.rentalDuration,
          description: payload.description,
          branch: payload.branch,
          comparables: compCtx.comparables,
        });
      } catch (aiErr: any) {
        const fallback = await dispatchLocalRequest<{ suggestion: Record<string, any> }>(
          '/api/ai/fair-price',
          { method: 'POST', body: payload, token }
        );
        return {
          suggestion: {
            ...fallback.suggestion,
            source: 'local-fallback',
            fallbackReason:
              aiErr?.message || 'Live AI service unavailable — calculated from campus marketplace benchmarks.',
          },
        } as T;
      }
    }

    // 2. Listing Description Writer: Gemini server proxy -> local fallback
    if (method === 'POST' && url === '/api/ai/generate-description') {
      const payload = parseBody(options.body);
      try {
        return await fetchGeminiProxy<T>('/api/gemini/generate-description', payload);
      } catch {
        return await dispatchLocalRequest<T>(url, { method, body: payload, token });
      }
    }

    // 3. Smart Search Parser: Gemini server proxy -> local fallback
    if (method === 'POST' && url === '/api/ai/parse-search') {
      const payload = parseBody(options.body);
      try {
        const ctx = await dispatchLocalRequest<{ categories: Array<{ slug: string; name: string }> }>(
          '/api/ai/catalog-context',
          { method: 'GET', token }
        );
        return await fetchGeminiProxy<T>('/api/gemini/parse-search', {
          query: payload.query,
          categories: ctx.categories,
        });
      } catch {
        return await dispatchLocalRequest<T>(url, { method, body: payload, token });
      }
    }

    // 4. StackMate Chat: Gemini server proxy with live local catalog -> local fallback
    if (method === 'POST' && url === '/api/ai/chat') {
      const payload = parseBody(options.body);
      try {
        const ctx = await dispatchLocalRequest<{
          categories: Array<{ slug: string; name: string }>;
          listings: Array<Record<string, unknown>>;
        }>('/api/ai/catalog-context', { method: 'GET', token });
        return await fetchGeminiProxy<T>('/api/gemini/chat', {
          message: payload.message,
          history: payload.history || [],
          categories: ctx.categories,
          listings: ctx.listings,
        });
      } catch {
        return await dispatchLocalRequest<T>(url, { method, body: payload, token });
      }
    }

    return await dispatchLocalRequest<T>(url, {
      method,
      body: options.body,
      token,
    });
  } catch (err: any) {
    if (err instanceof LocalDbError) {
      throw new ApiError(err.message, err.status);
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(err?.message || 'Data operation failed. Please try again.', 500);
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
