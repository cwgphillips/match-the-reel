import { useAppStore } from '../../store/useAppStore';
import type {
  TmdbCountryWatchProviders,
  TmdbFindResponse,
  TmdbMovieDetailsResponse,
  TmdbMovieSummaryItem,
  TmdbPersonSearchResponse,
  TmdbSearchResponse,
  TmdbVideoItem,
  TmdbWatchProviderEntry,
  TmdbWatchProvidersResponse,
} from '../../types/api';
import type {
  CastMember,
  CountryCode,
  MovieDetails,
  MovieSummary,
  ServiceResult,
  StreamingAvailability,
  StreamingOffer,
  StreamingOfferType,
  TrailerVideo,
} from '../../types/models';
import {
  RateLimiter,
  TtlCache,
  createServiceError,
  fetchWithResilience,
} from '../httpClient';

export const TMDB_API_BASE_URL = 'https://api.themoviedb.org/3';
export const TMDB_IMAGE_BASE_URL = 'https://image.tmdb.org/t/p';

const CACHE_TTL_MS = 15 * 60 * 1000;

const detailsCache = new TtlCache<MovieDetails>(CACHE_TTL_MS, 150);
const searchCache = new TtlCache<MovieSummary[]>(CACHE_TTL_MS, 100);
const personSearchCache = new TtlCache<Array<{ id: number; name: string }>>(
  CACHE_TTL_MS,
  100
);
const findCache = new TtlCache<MovieSummary | null>(CACHE_TTL_MS, 100);
const providersCache = new TtlCache<StreamingAvailability>(CACHE_TTL_MS, 150);

// TMDB enforces roughly ~40 requests / second; 50ms interval keeps client calls polite
const tmdbRateLimiter = new RateLimiter(50);

export interface TmdbRequestOptions {
  apiKey?: string;
  country?: CountryCode;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  bypassCache?: boolean;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

const resolveCredentials = (options?: TmdbRequestOptions) => {
  const storeState = useAppStore.getState();
  const apiKey = (options?.apiKey ?? storeState.apiKeys.tmdb).trim();
  const country = options?.country ?? storeState.preferences.country;
  return { apiKey, country };
};

const isBearerToken = (apiKey: string): boolean =>
  apiKey.startsWith('eyJ') || apiKey.length > 64;

const buildTmdbRequest = (
  path: string,
  apiKey: string,
  params: Record<string, string | number | undefined> = {},
  baseUrl = TMDB_API_BASE_URL
): { url: string; headers: Record<string, string> } => {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).length > 0) {
      searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (isBearerToken(apiKey)) {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    searchParams.set('api_key', apiKey);
  }

  const queryString = searchParams.toString();
  const url = `${baseUrl}${path}${queryString ? `?${queryString}` : ''}`;
  return { url, headers };
};

export const buildTmdbImageUrl = (
  path: string | null | undefined,
  size: 'w185' | 'w342' | 'w500' | 'w780' | 'original' = 'w500'
): string | undefined => {
  if (!path) {
    return undefined;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${TMDB_IMAGE_BASE_URL}/${size}${cleanPath}`;
};

const parseYearFromDate = (dateString?: string): number | undefined => {
  if (!dateString) {
    return undefined;
  }
  const match = dateString.match(/^(\d{4})/);
  if (!match) {
    return undefined;
  }
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const normaliseTmdbVideos = (videos: TmdbVideoItem[] = []): TrailerVideo[] => {
  const youtubeVideos = videos.filter(
    (video) => video.site.toLowerCase() === 'youtube' && Boolean(video.key)
  );

  const typePriority = (type: string): number => {
    const normalised = type.toLowerCase();
    if (normalised === 'trailer') {
      return 0;
    }
    if (normalised === 'teaser') {
      return 1;
    }
    return 2;
  };

  return [...youtubeVideos]
    .sort((a, b) => {
      if (a.official !== b.official) {
        return a.official ? -1 : 1;
      }
      return typePriority(a.type) - typePriority(b.type);
    })
    .map((video) => ({
      id: video.id,
      key: video.key,
      name: video.name,
      site: video.site,
      type: video.type,
      official: video.official,
      embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(video.key)}`,
    }));
};

const extractCertification = (
  raw: TmdbMovieDetailsResponse,
  country: CountryCode
): string | undefined => {
  const results = raw.release_dates?.results ?? [];
  const preferredCountries: string[] = [country, 'GB', 'US'];

  for (const iso of preferredCountries) {
    const entry = results.find((item) => item.iso_3166_1 === iso);
    if (!entry) {
      continue;
    }
    const cert = entry.release_dates.find(
      (item) => item.certification && item.certification.trim().length > 0
    );
    if (cert) {
      return cert.certification.trim();
    }
  }

  return undefined;
};

export function normaliseTmdbWatchProviders(
  movieId: string,
  country: CountryCode,
  countryProviders?: TmdbCountryWatchProviders
): StreamingAvailability {
  const fetchedAt = new Date().toISOString();

  if (!countryProviders) {
    return {
      movieId,
      country,
      offers: [],
      fetchedAt,
      source: 'tmdb-fallback',
    };
  }

  const offerTypes: Array<{
    type: StreamingOfferType;
    entries?: TmdbWatchProviderEntry[];
  }> = [
    { type: 'flatrate', entries: countryProviders.flatrate },
    { type: 'free', entries: countryProviders.free },
    { type: 'ads', entries: countryProviders.ads },
    { type: 'rent', entries: countryProviders.rent },
    { type: 'buy', entries: countryProviders.buy },
  ];

  const offers: StreamingOffer[] = [];
  for (const group of offerTypes) {
    for (const provider of group.entries ?? []) {
      offers.push({
        providerId: String(provider.provider_id),
        providerName: provider.provider_name,
        offerType: group.type,
        country,
        url: countryProviders.link,
        logoUrl: buildTmdbImageUrl(provider.logo_path, 'w185'),
      });
    }
  }

  return {
    movieId,
    country,
    offers,
    fetchedAt,
    source: 'tmdb-fallback',
  };
}

export function normaliseTmdbSummary(item: TmdbMovieSummaryItem): MovieSummary {
  const releaseDate = item.release_date || undefined;
  return {
    id: `tmdb:${item.id}`,
    tmdbId: item.id,
    title: item.title,
    releaseDate,
    releaseYear: parseYearFromDate(releaseDate),
    genres: [],
    countries: [],
    actors: [],
    posterUrl: buildTmdbImageUrl(item.poster_path, 'w500'),
    imdbScore:
      typeof item.vote_average === 'number' && item.vote_average > 0
        ? Number(item.vote_average.toFixed(1))
        : undefined,
  };
}

export function normaliseTmdbMovieDetails(
  raw: TmdbMovieDetailsResponse,
  country: CountryCode
): MovieDetails {
  const releaseDate = raw.release_date || undefined;
  const director = raw.credits?.crew.find((member) => member.job === 'Director')?.name;
  const writers = Array.from(
    new Set(
      (raw.credits?.crew ?? [])
        .filter(
          (member) =>
            member.department === 'Writing' ||
            member.job === 'Screenplay' ||
            member.job === 'Writer'
        )
        .map((member) => member.name)
    )
  );

  const cast: CastMember[] = (raw.credits?.cast ?? [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .slice(0, 15)
    .map((member) => ({
      id: String(member.id),
      name: member.name,
      character: member.character || undefined,
      profileUrl: buildTmdbImageUrl(member.profile_path, 'w185'),
      order: member.order,
    }));

  const countryWatch = raw['watch/providers']?.results?.[country];
  const streaming = countryWatch
    ? normaliseTmdbWatchProviders(`tmdb:${raw.id}`, country, countryWatch)
    : undefined;

  const tmdbRating =
    typeof raw.vote_average === 'number' && raw.vote_average > 0
      ? Number(raw.vote_average.toFixed(1))
      : undefined;

  return {
    id: `tmdb:${raw.id}`,
    tmdbId: raw.id,
    imdbId: raw.imdb_id || undefined,
    title: raw.title,
    tagline: raw.tagline || undefined,
    overview: raw.overview || undefined,
    releaseDate,
    releaseYear: parseYearFromDate(releaseDate),
    durationMinutes: raw.runtime && raw.runtime > 0 ? raw.runtime : undefined,
    genres: raw.genres.map((genre) => genre.name),
    countries: raw.production_countries.map((c) => c.name),
    actors: cast.map((member) => member.name),
    ageRating: extractCertification(raw, country),
    posterUrl: buildTmdbImageUrl(raw.poster_path, 'w500'),
    backdropUrl: buildTmdbImageUrl(raw.backdrop_path, 'w780'),
    director,
    writers: writers.length > 0 ? writers : undefined,
    cast,
    ratings:
      tmdbRating !== undefined
        ? [
            {
              source: 'tmdb',
              value: `${tmdbRating}/10`,
              normalisedScore: Math.round(tmdbRating * 10),
            },
          ]
        : [],
    trailers: normaliseTmdbVideos(raw.videos?.results),
    streaming,
  };
}

export async function getTmdbMovieDetails(
  tmdbId: number,
  options: TmdbRequestOptions = {}
): Promise<ServiceResult<MovieDetails>> {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'INVALID_INPUT',
        'A valid positive numeric TMDB ID is required.'
      ),
    };
  }

  const { apiKey, country } = resolveCredentials(options);
  if (!apiKey) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'MISSING_API_KEY',
        'TMDB API key is missing. Add your key in Settings.'
      ),
    };
  }

  const cacheKey = `details:${tmdbId}:${country}`;
  if (!options.bypassCache) {
    const cached = detailsCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'tmdb-cache',
      };
    }
  }

  const { url, headers } = buildTmdbRequest(
    `/movie/${tmdbId}`,
    apiKey,
    {
      append_to_response: 'videos,credits,release_dates,watch/providers',
    },
    options.baseUrl
  );

  const response = await fetchWithResilience<TmdbMovieDetailsResponse>(url, {
    service: 'tmdb',
    headers,
    timeoutMs: options.timeoutMs ?? 10_000,
    maxRetries: options.maxRetries ?? 2,
    rateLimiter: tmdbRateLimiter,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  const details = normaliseTmdbMovieDetails(response.data, country);
  detailsCache.set(cacheKey, details);

  return {
    ok: true,
    data: details,
    cached: false,
    source: 'tmdb',
  };
}

export async function findTmdbMovieByExternalId(
  externalId: string,
  source: 'imdb_id' | 'wikidata_id',
  options: TmdbRequestOptions = {}
): Promise<ServiceResult<MovieSummary | null>> {
  const cleanId = externalId.trim();
  if (!cleanId) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'INVALID_INPUT',
        'External ID must not be empty.'
      ),
    };
  }

  const { apiKey } = resolveCredentials(options);
  if (!apiKey) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'MISSING_API_KEY',
        'TMDB API key is missing. Add your key in Settings.'
      ),
    };
  }

  const cacheKey = `find:${source}:${cleanId.toLowerCase()}`;
  if (!options.bypassCache) {
    const cached = findCache.get(cacheKey);
    if (cached !== undefined) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'tmdb-cache',
      };
    }
  }

  const { url, headers } = buildTmdbRequest(
    `/find/${encodeURIComponent(cleanId)}`,
    apiKey,
    { external_source: source },
    options.baseUrl
  );

  const response = await fetchWithResilience<TmdbFindResponse>(url, {
    service: 'tmdb',
    headers,
    timeoutMs: options.timeoutMs ?? 10_000,
    maxRetries: options.maxRetries ?? 2,
    rateLimiter: tmdbRateLimiter,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  const firstMatch = response.data.movie_results?.[0];
  const summary = firstMatch
    ? {
        ...normaliseTmdbSummary(firstMatch),
        imdbId: source === 'imdb_id' ? cleanId : undefined,
        wikidataId: source === 'wikidata_id' ? cleanId : undefined,
      }
    : null;

  findCache.set(cacheKey, summary);
  return {
    ok: true,
    data: summary,
    cached: false,
    source: 'tmdb',
  };
}

export async function findTmdbMovieByImdbId(
  imdbId: string,
  options: TmdbRequestOptions = {}
): Promise<ServiceResult<MovieSummary | null>> {
  const cleanImdbId = imdbId.trim();
  if (!/^tt\d+$/i.test(cleanImdbId)) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'INVALID_INPUT',
        'IMDb ID must be in the format tt1234567.'
      ),
    };
  }
  return findTmdbMovieByExternalId(cleanImdbId, 'imdb_id', options);
}

export async function searchTmdbMovies(
  query: string,
  year?: number,
  options: TmdbRequestOptions = {}
): Promise<ServiceResult<MovieSummary[]>> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'INVALID_INPUT',
        'Search query must not be empty.'
      ),
    };
  }

  const { apiKey } = resolveCredentials(options);
  if (!apiKey) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'MISSING_API_KEY',
        'TMDB API key is missing. Add your key in Settings.'
      ),
    };
  }

  const cacheKey = `search:${trimmedQuery.toLowerCase()}:${year ?? 'any'}`;
  if (!options.bypassCache) {
    const cached = searchCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'tmdb-cache',
      };
    }
  }

  const { url, headers } = buildTmdbRequest(
    '/search/movie',
    apiKey,
    {
      query: trimmedQuery,
      year: year && Number.isFinite(year) ? Math.floor(year) : undefined,
      include_adult: 'false',
    },
    options.baseUrl
  );

  const response = await fetchWithResilience<TmdbSearchResponse>(url, {
    service: 'tmdb',
    headers,
    timeoutMs: options.timeoutMs ?? 10_000,
    maxRetries: options.maxRetries ?? 2,
    rateLimiter: tmdbRateLimiter,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  const summaries = (response.data.results ?? []).map(normaliseTmdbSummary);
  searchCache.set(cacheKey, summaries);

  return {
    ok: true,
    data: summaries,
    cached: false,
    source: 'tmdb',
  };
}

export async function getTmdbWatchProviders(
  tmdbId: number,
  countryOverride?: CountryCode,
  options: TmdbRequestOptions = {}
): Promise<ServiceResult<StreamingAvailability>> {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'INVALID_INPUT',
        'A valid positive numeric TMDB ID is required.'
      ),
    };
  }

  const { apiKey, country: storeCountry } = resolveCredentials(options);
  const country = countryOverride ?? storeCountry;

  if (!apiKey) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'MISSING_API_KEY',
        'TMDB API key is missing. Add your key in Settings.'
      ),
    };
  }

  const cacheKey = `providers:${tmdbId}:${country}`;
  if (!options.bypassCache) {
    const cached = providersCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'tmdb-cache',
      };
    }
  }

  const { url, headers } = buildTmdbRequest(
    `/movie/${tmdbId}/watch/providers`,
    apiKey,
    {},
    options.baseUrl
  );

  const response = await fetchWithResilience<TmdbWatchProvidersResponse>(url, {
    service: 'tmdb',
    headers,
    timeoutMs: options.timeoutMs ?? 10_000,
    maxRetries: options.maxRetries ?? 2,
    rateLimiter: tmdbRateLimiter,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  const availability = normaliseTmdbWatchProviders(
    `tmdb:${tmdbId}`,
    country,
    response.data.results?.[country]
  );
  providersCache.set(cacheKey, availability);

  return {
    ok: true,
    data: availability,
    cached: false,
    source: 'tmdb',
  };
}

export async function searchTmdbActors(
  query: string,
  limit = 15,
  options: TmdbRequestOptions = {}
): Promise<ServiceResult<Array<{ id: number; name: string }>>> {
  const trimmedQuery = query.trim();
  if (trimmedQuery.length < 2) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'INVALID_INPUT',
        'Actor search term must be at least 2 characters long.'
      ),
    };
  }

  const { apiKey } = resolveCredentials(options);
  if (!apiKey) {
    return {
      ok: false,
      error: createServiceError(
        'tmdb',
        'MISSING_API_KEY',
        'TMDB API key is missing. Add your key in Settings.'
      ),
    };
  }

  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 20);
  const cacheKey = `person:${trimmedQuery.toLowerCase()}:${safeLimit}`;
  if (!options.bypassCache) {
    const cached = personSearchCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'tmdb-cache',
      };
    }
  }

  const { url, headers } = buildTmdbRequest(
    '/search/person',
    apiKey,
    {
      query: trimmedQuery,
      include_adult: 'false',
    },
    options.baseUrl
  );

  const response = await fetchWithResilience<TmdbPersonSearchResponse>(url, {
    service: 'tmdb',
    headers,
    timeoutMs: options.timeoutMs ?? 10_000,
    maxRetries: options.maxRetries ?? 2,
    rateLimiter: tmdbRateLimiter,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  const seen = new Set<string>();
  const actors = (response.data.results ?? [])
    .filter((person) => {
      if (!person.name?.trim()) {
        return false;
      }
      if (
        person.known_for_department &&
        person.known_for_department !== 'Acting'
      ) {
        return false;
      }
      return true;
    })
    .slice(0, safeLimit)
    .reduce<Array<{ id: number; name: string }>>((acc, person) => {
      const cleanName = person.name.trim();
      const key = cleanName.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        acc.push({ id: person.id, name: cleanName });
      }
      return acc;
    }, []);

  personSearchCache.set(cacheKey, actors);

  return {
    ok: true,
    data: actors,
    cached: false,
    source: 'tmdb',
  };
}

export function clearTmdbCache(): void {
  detailsCache.clear();
  searchCache.clear();
  personSearchCache.clear();
  findCache.clear();
  providersCache.clear();
  tmdbRateLimiter.reset();
}
