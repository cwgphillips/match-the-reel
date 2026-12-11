import { useAppStore } from '../../store/useAppStore';
import type { OmdbMovieResponse } from '../../types/api';
import type {
  MovieDetails,
  MovieRating,
  ServiceErrorCode,
  ServiceResult,
} from '../../types/models';
import {
  RateLimiter,
  TtlCache,
  createServiceError,
  fetchWithResilience,
} from '../httpClient';

export const OMDB_API_BASE_URL = 'https://www.omdbapi.com/';

const CACHE_TTL_MS = 30 * 60 * 1000;
const omdbCache = new TtlCache<Partial<MovieDetails>>(CACHE_TTL_MS, 200);
const omdbRateLimiter = new RateLimiter(100);

export interface OmdbRequestOptions {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  bypassCache?: boolean;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

const sanitiseOmdbField = (value?: string): string | undefined => {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.toUpperCase() !== 'N/A'
    ? trimmed
    : undefined;
};

const splitOmdbList = (value?: string): string[] => {
  const clean = sanitiseOmdbField(value);
  if (!clean) {
    return [];
  }
  return clean
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
};

const parseOmdbRuntime = (value?: string): number | undefined => {
  const clean = sanitiseOmdbField(value);
  if (!clean) {
    return undefined;
  }
  const match = clean.match(/(\d+)/);
  if (!match) {
    return undefined;
  }
  const minutes = Number(match[1]);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : undefined;
};

const parseOmdbYear = (value?: string): number | undefined => {
  const clean = sanitiseOmdbField(value);
  if (!clean) {
    return undefined;
  }
  const match = clean.match(/(\d{4})/);
  if (!match) {
    return undefined;
  }
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : undefined;
};

const parseImdbScore = (value?: string): number | undefined => {
  const clean = sanitiseOmdbField(value);
  if (!clean) {
    return undefined;
  }
  const parsed = Number(clean);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 10
    ? parsed
    : undefined;
};

const parseRottenTomatoesScore = (value?: string): number | undefined => {
  const clean = sanitiseOmdbField(value);
  if (!clean) {
    return undefined;
  }
  const match = clean.match(/^(\d{1,3})%$/);
  if (!match) {
    return undefined;
  }
  const score = Number(match[1]);
  return Number.isFinite(score) && score >= 0 && score <= 100
    ? score
    : undefined;
};

const parseMetacriticScore = (value?: string): number | undefined => {
  const clean = sanitiseOmdbField(value);
  if (!clean) {
    return undefined;
  }
  const match = clean.match(/^(\d{1,3})/);
  if (!match) {
    return undefined;
  }
  const score = Number(match[1]);
  return Number.isFinite(score) && score >= 0 && score <= 100
    ? score
    : undefined;
};

const mapOmdbErrorMessage = (
  message: string
): { code: ServiceErrorCode; retryable: boolean } => {
  const lower = message.toLowerCase();
  if (lower.includes('limit') || lower.includes('too many')) {
    return { code: 'RATE_LIMITED', retryable: true };
  }
  if (lower.includes('not found') || lower.includes('incorrect imdb id')) {
    return { code: 'NOT_FOUND', retryable: false };
  }
  if (lower.includes('invalid api key') || lower.includes('no api key')) {
    return { code: 'HTTP_ERROR', retryable: false };
  }
  return { code: 'HTTP_ERROR', retryable: false };
};

export function normaliseOmdbResponse(
  raw: OmdbMovieResponse
): Partial<MovieDetails> {
  const ratings: MovieRating[] = [];
  const imdbScore = parseImdbScore(raw.imdbRating);
  let rottenTomatoesScore: number | undefined;

  if (imdbScore !== undefined) {
    ratings.push({
      source: 'imdb',
      value: `${imdbScore}/10`,
      normalisedScore: Math.round(imdbScore * 10),
    });
  }

  for (const item of raw.Ratings ?? []) {
    const sourceName = item.Source.toLowerCase();
    const val = sanitiseOmdbField(item.Value);
    if (!val) {
      continue;
    }

    if (sourceName.includes('rotten tomatoes')) {
      rottenTomatoesScore = parseRottenTomatoesScore(val);
      ratings.push({
        source: 'rotten_tomatoes',
        value: val,
        normalisedScore: rottenTomatoesScore,
      });
    } else if (sourceName.includes('metacritic')) {
      ratings.push({
        source: 'metacritic',
        value: val,
        normalisedScore: parseMetacriticScore(val),
      });
    } else if (sourceName.includes('internet movie database') && imdbScore === undefined) {
      const match = val.match(/^(\d+(?:\.\d+)?)\s*\/\s*10$/);
      const parsed = match ? Number(match[1]) : undefined;
      ratings.push({
        source: 'imdb',
        value: val,
        normalisedScore: parsed !== undefined ? Math.round(parsed * 10) : undefined,
      });
    }
  }

  const metacriticFallback = parseMetacriticScore(raw.Metascore);
  if (
    metacriticFallback !== undefined &&
    !ratings.some((rating) => rating.source === 'metacritic')
  ) {
    ratings.push({
      source: 'metacritic',
      value: `${metacriticFallback}/100`,
      normalisedScore: metacriticFallback,
    });
  }

  const imdbId = sanitiseOmdbField(raw.imdbID);
  const title = sanitiseOmdbField(raw.Title);
  const writers = splitOmdbList(raw.Writer);
  const actors = splitOmdbList(raw.Actors);
  const genres = splitOmdbList(raw.Genre);
  const countries = splitOmdbList(raw.Country);

  return {
    ...(imdbId ? { id: imdbId, imdbId } : {}),
    ...(title ? { title } : {}),
    releaseYear: parseOmdbYear(raw.Year),
    releaseDate: sanitiseOmdbField(raw.Released),
    durationMinutes: parseOmdbRuntime(raw.Runtime),
    genres,
    countries,
    actors,
    ageRating: sanitiseOmdbField(raw.Rated),
    posterUrl: sanitiseOmdbField(raw.Poster),
    overview: sanitiseOmdbField(raw.Plot),
    director: sanitiseOmdbField(raw.Director),
    ...(writers.length > 0 ? { writers } : {}),
    awards: sanitiseOmdbField(raw.Awards),
    boxOffice: sanitiseOmdbField(raw.BoxOffice),
    imdbScore,
    rottenTomatoesScore,
    ratings,
  };
}

const resolveApiKey = (options?: OmdbRequestOptions): string =>
  (options?.apiKey ?? useAppStore.getState().apiKeys.omdb).trim();

async function fetchOmdb(
  params: Record<string, string>,
  cacheKey: string,
  options: OmdbRequestOptions
): Promise<ServiceResult<Partial<MovieDetails>>> {
  const apiKey = resolveApiKey(options);
  if (!apiKey) {
    return {
      ok: false,
      error: createServiceError(
        'omdb',
        'MISSING_API_KEY',
        'OMDb API key is missing. Add your key in Settings.'
      ),
    };
  }

  if (!options.bypassCache) {
    const cached = omdbCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'omdb-cache',
      };
    }
  }

  const searchParams = new URLSearchParams({
    ...params,
    apikey: apiKey,
    type: 'movie',
    plot: 'full',
  });
  const baseUrl = options.baseUrl ?? OMDB_API_BASE_URL;
  const separator = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${separator}${searchParams.toString()}`;

  const response = await fetchWithResilience<OmdbMovieResponse>(url, {
    service: 'omdb',
    timeoutMs: options.timeoutMs ?? 10_000,
    maxRetries: options.maxRetries ?? 2,
    rateLimiter: omdbRateLimiter,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  if (response.data.Response === 'False') {
    const rawMessage = response.data.Error?.trim() || 'OMDb returned an error.';
    const mapped = mapOmdbErrorMessage(rawMessage);
    return {
      ok: false,
      error: createServiceError('omdb', mapped.code, rawMessage, {
        retryable: mapped.retryable,
      }),
    };
  }

  const normalised = normaliseOmdbResponse(response.data);
  omdbCache.set(cacheKey, normalised);

  return {
    ok: true,
    data: normalised,
    cached: false,
    source: 'omdb',
  };
}

export async function getOmdbMovieByImdbId(
  imdbId: string,
  options: OmdbRequestOptions = {}
): Promise<ServiceResult<Partial<MovieDetails>>> {
  const cleanId = imdbId.trim();
  if (!/^tt\d+$/i.test(cleanId)) {
    return {
      ok: false,
      error: createServiceError(
        'omdb',
        'INVALID_INPUT',
        'IMDb ID must be in the format tt1234567.'
      ),
    };
  }

  return fetchOmdb({ i: cleanId }, `imdb:${cleanId.toLowerCase()}`, options);
}

export async function getOmdbMovieByTitle(
  title: string,
  year?: number,
  options: OmdbRequestOptions = {}
): Promise<ServiceResult<Partial<MovieDetails>>> {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    return {
      ok: false,
      error: createServiceError(
        'omdb',
        'INVALID_INPUT',
        'Movie title must not be empty.'
      ),
    };
  }

  const params: Record<string, string> = { t: cleanTitle };
  if (year !== undefined && Number.isFinite(year)) {
    params.y = String(Math.floor(year));
  }

  const cacheKey = `title:${cleanTitle.toLowerCase()}:${params.y ?? 'any'}`;
  return fetchOmdb(params, cacheKey, options);
}

export function clearOmdbCache(): void {
  omdbCache.clear();
  omdbRateLimiter.reset();
}