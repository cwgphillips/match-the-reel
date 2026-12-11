import type { ServiceError, ServiceErrorCode, ServiceName } from '../types/models';

export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;

  constructor(defaultTtlMs = 5 * 60 * 1000, maxEntries = 200) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      return undefined;
    }

    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    if (ttlMs <= 0) {
      return;
    }

    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

const delay = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (ms <= 0) {
      resolve();
      return;
    }

    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });

export class RateLimiter {
  private readonly minIntervalMs: number;
  private lastExecutionTime = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(minIntervalMs: number) {
    this.minIntervalMs = Math.max(0, minIntervalMs);
  }

  async schedule<T>(fn: () => Promise<T>): Promise<T> {
    if (this.minIntervalMs === 0) {
      return fn();
    }

    const run = this.queue.then(async () => {
      const now = Date.now();
      const elapsed = now - this.lastExecutionTime;
      const waitMs = Math.max(0, this.minIntervalMs - elapsed);
      if (waitMs > 0) {
        await delay(waitMs);
      }
      this.lastExecutionTime = Date.now();
    });

    this.queue = run.catch(() => undefined);
    await run;
    return fn();
  }

  reset(): void {
    this.lastExecutionTime = 0;
    this.queue = Promise.resolve();
  }
}

export interface ResilientFetchOptions {
  service: ServiceName;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  rateLimiter?: RateLimiter;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

export type ResilientFetchResult<T> =
  | {
      ok: true;
      data: T;
      status: number;
    }
  | {
      ok: false;
      error: ServiceError;
    };

export const createServiceError = (
  service: ServiceName,
  code: ServiceErrorCode,
  message: string,
  options?: { status?: number; retryable?: boolean }
): ServiceError => ({
  service,
  code,
  message,
  status: options?.status,
  retryable: options?.retryable ?? false,
});

const parseRetryAfterMs = (headerValue: string | null): number | undefined => {
  if (!headerValue) {
    return undefined;
  }

  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 10_000);
  }

  const targetDateMs = Date.parse(headerValue);
  if (!Number.isNaN(targetDateMs)) {
    return Math.min(Math.max(0, targetDateMs - Date.now()), 10_000);
  }

  return undefined;
};

const isRetryableStatus = (status: number): boolean =>
  status === 429 || status === 408 || status >= 500;

const mapStatusToErrorCode = (status: number): ServiceErrorCode => {
  if (status === 429) {
    return 'RATE_LIMITED';
  }
  if (status === 408 || status === 504) {
    return 'TIMEOUT';
  }
  if (status === 404) {
    return 'NOT_FOUND';
  }
  return 'HTTP_ERROR';
};

export async function fetchWithResilience<T>(
  url: string,
  options: ResilientFetchOptions
): Promise<ResilientFetchResult<T>> {
  const {
    service,
    method = 'GET',
    headers,
    body,
    timeoutMs = 15_000,
    maxRetries = 2,
    retryDelayMs = 400,
    rateLimiter,
    signal,
    fetchFn = fetch,
  } = options;

  let lastError: ServiceError | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (signal?.aborted) {
      return {
        ok: false,
        error: createServiceError(
          service,
          'TIMEOUT',
          'The request was aborted before completion.',
          { retryable: false }
        ),
      };
    }

    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => {
      controller.abort();
    };
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const executeFetch = () =>
        fetchFn(url, {
          method,
          headers,
          body,
          signal: controller.signal,
        });

      const response = rateLimiter
        ? await rateLimiter.schedule(executeFetch)
        : await executeFetch();

      clearTimeout(timeoutHandle);
      signal?.removeEventListener('abort', onExternalAbort);

      if (!response.ok) {
        const code = mapStatusToErrorCode(response.status);
        const retryable = isRetryableStatus(response.status);
        lastError = createServiceError(
          service,
          code,
          `Request failed with HTTP status ${response.status}.`,
          {
            status: response.status,
            retryable,
          }
        );

        if (retryable && attempt < maxRetries) {
          const retryAfter = parseRetryAfterMs(
            response.headers?.get?.('Retry-After') ?? null
          );
          const backoffMs =
            retryAfter !== undefined
              ? retryAfter
              : retryDelayMs * Math.pow(2, attempt);
          await delay(backoffMs, signal);
          continue;
        }

        return { ok: false, error: lastError };
      }

      try {
        const data = (await response.json()) as T;
        return {
          ok: true,
          data,
          status: response.status,
        };
      } catch {
        return {
          ok: false,
          error: createServiceError(
            service,
            'PARSE_ERROR',
            'Unable to parse JSON response from service.',
            { status: response.status, retryable: false }
          ),
        };
      }
    } catch (error) {
      clearTimeout(timeoutHandle);
      signal?.removeEventListener('abort', onExternalAbort);

      const isAbort =
        error instanceof Error &&
        (error.name === 'AbortError' || error.message.includes('aborted'));

      if (isAbort && !timedOut && signal?.aborted) {
        return {
          ok: false,
          error: createServiceError(
            service,
            'TIMEOUT',
            'The request was aborted.',
            { retryable: false }
          ),
        };
      }

      const code: ServiceErrorCode = timedOut || isAbort ? 'TIMEOUT' : 'NETWORK_ERROR';
      const message =
        code === 'TIMEOUT'
          ? `Request timed out after ${timeoutMs}ms.`
          : error instanceof Error
            ? error.message
            : 'Network request failed.';

      lastError = createServiceError(service, code, message, {
        retryable: true,
      });

      if (attempt < maxRetries) {
        await delay(retryDelayMs * Math.pow(2, attempt), signal);
        continue;
      }

      return { ok: false, error: lastError };
    }
  }

  return {
    ok: false,
    error:
      lastError ??
      createServiceError(service, 'NETWORK_ERROR', 'Unknown request failure.', {
        retryable: false,
      }),
  };
}