import { useAppStore } from '../../store/useAppStore';
import type {
  JustWatchRequestParams,
  WatchmodeSearchResponse,
  WatchmodeTitleSource,
} from '../../types/api';
import type {
  CountryCode,
  ServiceResult,
  StreamingAvailability,
  StreamingOffer,
  StreamingOfferType,
} from '../../types/models';
import {
  RateLimiter,
  TtlCache,
  createServiceError,
  fetchWithResilience,
} from '../httpClient';
import { getTmdbWatchProviders } from './tmdb';

export const WATCHMODE_API_BASE_URL = 'https://api.watchmode.com/v1';

const CACHE_TTL_MS = 30 * 60 * 1000;
const availabilityCache = new TtlCache<StreamingAvailability>(CACHE_TTL_MS, 200);
const titleIdCache = new TtlCache<number>(CACHE_TTL_MS, 200);
const watchmodeRateLimiter = new RateLimiter(150);

export interface JustWatchRequestOptions {
  apiKey?: string;
  tmdbApiKey?: string;
  country?: CountryCode;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  bypassCache?: boolean;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

const PROVIDER_NAME_ALIASES: Record<string, string[]> = {
  netflix: ['netflix'],
  prime: ['amazon prime', 'prime video', 'amazon video'],
  disney: ['disney+', 'disney plus'],
  apple: ['apple tv+', 'apple tv plus', 'apple tv'],
  now: ['now tv', 'now'],
  bbc_iplayer: ['bbc iplayer', 'iplayer'],
  itvx: ['itvx', 'itv hub'],
  channel4: ['channel 4', 'all 4'],
  paramount: ['paramount+', 'paramount plus'],
  mubi: ['mubi'],
};

export const normaliseProviderSlug = (providerName: string): string => {
  const lower = providerName.trim().toLowerCase();
  for (const [slug, aliases] of Object.entries(PROVIDER_NAME_ALIASES)) {
    if (aliases.some((alias) => lower.includes(alias))) {
      return slug;
    }
  }
  return lower.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
};

const mapWatchmodeOfferType = (rawType: string): StreamingOfferType => {
  const lower = rawType.trim().toLowerCase();
  if (lower === 'sub' || lower === 'tve' || lower === 'flatrate') {
    return 'flatrate';
  }
  if (lower === 'rent') {
    return 'rent';
  }
  if (lower === 'buy') {
    return 'buy';
  }
  if (lower === 'free') {
    return 'free';
  }
  if (lower === 'ads') {
    return 'ads';
  }
  return 'flatrate';
};

export function normaliseWatchmodeSources(
  movieId: string,
  country: CountryCode,
  sources: WatchmodeTitleSource[]
): StreamingAvailability {
  const deduped = new Map<string, StreamingOffer>();
  const targetRegion = country.toUpperCase();

  for (const source of sources) {
    if (source.region && source.region.toUpperCase() !== targetRegion) {
      continue;
    }

    const offerType = mapWatchmodeOfferType(source.type);
    const providerSlug = normaliseProviderSlug(source.name);
    const dedupeKey = `${providerSlug}:${offerType}`;
    const url = source.web_url || source.ios_url || source.android_url;

    const existing = deduped.get(dedupeKey);
    const candidatePrice =
      typeof source.price === 'number' && Number.isFinite(source.price)
        ? source.price
        : undefined;

    if (!existing) {
      deduped.set(dedupeKey, {
        providerId: String(source.source_id),
        providerName: source.name.trim(),
        offerType,
        country,
        url,
        price: candidatePrice,
        quality: source.format?.trim() || undefined,
      });
    } else {
      // Keep the lowest price or richer URL/quality when collapsing SD/HD/4K duplicates
      if (
        candidatePrice !== undefined &&
        (existing.price === undefined || candidatePrice < existing.price)
      ) {
        existing.price = candidatePrice;
      }
      if (!existing.url && url) {
        existing.url = url;
      }
    }
  }

  return {
    movieId,
    country,
    offers: Array.from(deduped.values()),
    fetchedAt: new Date().toISOString(),
    source: 'watchmode',
  };
}

export function filterOffersByUserServices(
  availability: StreamingAvailability,
  preferredServices?: string[]
): StreamingOffer[] {
  const services =
    preferredServices ?? useAppStore.getState().preferences.streamingServices;

  if (!services || services.length === 0) {
    return availability.offers;
  }

  const wanted = new Set(services.map((s) => s.trim().toLowerCase()));
  return availability.offers.filter((offer) => {
    const slug = normaliseProviderSlug(offer.providerName);
    return (
      wanted.has(slug) ||
      wanted.has(offer.providerId.toLowerCase()) ||
      wanted.has(offer.providerName.trim().toLowerCase())
    );
  });
}

const resolveCredentials = (options?: JustWatchRequestOptions) => {
  const state = useAppStore.getState();
  return {
    apiKey: (options?.apiKey ?? state.apiKeys.justWatch).trim(),
    tmdbApiKey: (options?.tmdbApiKey ?? state.apiKeys.tmdb).trim(),
    country: options?.country ?? state.preferences.country,
  };
};

async function resolveWatchmodeTitleId(
  params: JustWatchRequestParams,
  apiKey: string,
  options: JustWatchRequestOptions
): Promise<
  { ok: true; titleId: number } | { ok: false; error: ReturnType<typeof createServiceError> }
> {
  const cacheKey = params.imdbId
    ? `imdb:${params.imdbId.toLowerCase()}`
    : params.tmdbId
      ? `tmdb:${params.tmdbId}`
      : params.title
        ? `title:${params.title.trim().toLowerCase()}`
        : '';

  if (!cacheKey) {
    return {
      ok: false,
      error: createServiceError(
        'justwatch',
        'INVALID_INPUT',
        'An IMDb ID, TMDB ID, or movie title is required to look up streaming offers.'
      ),
    };
  }

  if (!options.bypassCache) {
    const cachedId = titleIdCache.get(cacheKey);
    if (cachedId !== undefined) {
      return { ok: true, titleId: cachedId };
    }
  }

  const baseUrl = options.baseUrl ?? WATCHMODE_API_BASE_URL;
  const searchParams = new URLSearchParams({ apiKey });

  if (params.imdbId) {
    searchParams.set('search_field', 'imdb_id');
    searchParams.set('search_value', params.imdbId.trim());
  } else if (params.tmdbId) {
    searchParams.set('search_field', 'tmdb_movie_id');
    searchParams.set('search_value', String(params.tmdbId));
  } else if (params.title) {
    searchParams.set('search_field', 'name');
    searchParams.set('search_value', params.title.trim());
    searchParams.set('types', 'movie');
  }

  const response = await fetchWithResilience<WatchmodeSearchResponse>(
    `${baseUrl}/search/?${searchParams.toString()}`,
    {
      service: 'justwatch',
      timeoutMs: options.timeoutMs ?? 10_000,
      maxRetries: options.maxRetries ?? 1,
      rateLimiter: watchmodeRateLimiter,
      signal: options.signal,
      fetchFn: options.fetchFn,
    }
  );

  if ('error' in response) {
    return { ok: false, error: response.error };
  }

  const match = response.data.title_results?.[0];
  if (!match?.id) {
    return {
      ok: false,
      error: createServiceError(
        'justwatch',
        'NOT_FOUND',
        'No matching title found on Watchmode.'
      ),
    };
  }

  titleIdCache.set(cacheKey, match.id);
  return { ok: true, titleId: match.id };
}

async function tryTmdbFallback(
  params: JustWatchRequestParams,
  country: CountryCode,
  tmdbApiKey: string,
  options: JustWatchRequestOptions
): Promise<ServiceResult<StreamingAvailability> | null> {
  if (!params.tmdbId || !tmdbApiKey) {
    return null;
  }

  const tmdbResult = await getTmdbWatchProviders(params.tmdbId, country, {
    apiKey: tmdbApiKey,
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries,
    bypassCache: options.bypassCache,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });

  if (!tmdbResult.ok) {
    return null;
  }

  return {
    ok: true,
    data: {
      ...tmdbResult.data,
      movieId: params.movieId,
      source: 'tmdb-fallback',
    },
    cached: tmdbResult.cached,
    source: tmdbResult.cached ? 'tmdb-fallback-cache' : 'tmdb-fallback',
  };
}

export async function getStreamingAvailability(
  params: JustWatchRequestParams,
  options: JustWatchRequestOptions = {}
): Promise<ServiceResult<StreamingAvailability>> {
  if (!params.movieId.trim()) {
    return {
      ok: false,
      error: createServiceError(
        'justwatch',
        'INVALID_INPUT',
        'movieId is required.'
      ),
    };
  }

  const { apiKey, tmdbApiKey, country: storeCountry } = resolveCredentials(options);
  const country = params.country ?? storeCountry;
  const cacheKey = `availability:${params.movieId}:${country}`;

  if (!options.bypassCache) {
    const cached = availabilityCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'justwatch-cache',
      };
    }
  }

  if (!apiKey) {
    const fallback = await tryTmdbFallback(params, country, tmdbApiKey, options);
    if (fallback && fallback.ok) {
      availabilityCache.set(cacheKey, fallback.data);
      return fallback;
    }

    return {
      ok: false,
      error: createServiceError(
        'justwatch',
        'MISSING_API_KEY',
        'JustWatch/Watchmode API key is missing. Add your key in Settings.'
      ),
    };
  }

  const titleLookup = await resolveWatchmodeTitleId(params, apiKey, options);
  if ('error' in titleLookup) {
    const fallback = await tryTmdbFallback(params, country, tmdbApiKey, options);
    if (fallback && fallback.ok) {
      availabilityCache.set(cacheKey, fallback.data);
      return fallback;
    }
    return {
      ok: false,
      error: titleLookup.error,
    };
  }

  const baseUrl = options.baseUrl ?? WATCHMODE_API_BASE_URL;
  const sourcesUrl = `${baseUrl}/title/${titleLookup.titleId}/sources/?apiKey=${encodeURIComponent(
    apiKey
  )}&regions=${encodeURIComponent(country)}`;

  const sourcesResponse = await fetchWithResilience<WatchmodeTitleSource[]>(
    sourcesUrl,
    {
      service: 'justwatch',
      timeoutMs: options.timeoutMs ?? 10_000,
      maxRetries: options.maxRetries ?? 1,
      rateLimiter: watchmodeRateLimiter,
      signal: options.signal,
      fetchFn: options.fetchFn,
    }
  );

  if ('error' in sourcesResponse) {
    const fallback = await tryTmdbFallback(params, country, tmdbApiKey, options);
    if (fallback && fallback.ok) {
      availabilityCache.set(cacheKey, fallback.data);
      return fallback;
    }
    return {
      ok: false,
      error: sourcesResponse.error,
    };
  }

  const availability = normaliseWatchmodeSources(
    params.movieId,
    country,
    Array.isArray(sourcesResponse.data) ? sourcesResponse.data : []
  );

  availabilityCache.set(cacheKey, availability);
  return {
    ok: true,
    data: availability,
    cached: false,
    source: 'watchmode',
  };
}

export function clearJustWatchCache(): void {
  availabilityCache.clear();
  titleIdCache.clear();
  watchmodeRateLimiter.reset();
}