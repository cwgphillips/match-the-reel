import type {
  SparqlJsonResponse,
  WikidataActorBinding,
  WikidataFilmBinding,
} from '../../types/api';
import type { DiscoveryFilters, MovieSummary, ServiceResult } from '../../types/models';
import {
  buildActorSearchQuery,
  buildFilmDiscoveryQuery,
} from '../../utils/queryBuilder';
import {
  RateLimiter,
  TtlCache,
  createServiceError,
  fetchWithResilience,
} from '../httpClient';

export const WIKIDATA_SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';

const CACHE_TTL_MS = 10 * 60 * 1000;
const GET_QUERY_MAX_LENGTH = 1500;

const filmCache = new TtlCache<MovieSummary[]>(CACHE_TTL_MS, 100);
const actorCache = new TtlCache<Array<{ id: string; name: string }>>(
  CACHE_TTL_MS,
  100
);
const wikidataRateLimiter = new RateLimiter(250);

export interface WikidataRequestOptions {
  endpoint?: string;
  timeoutMs?: number;
  maxRetries?: number;
  bypassCache?: boolean;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

export const extractWikidataId = (uriOrId?: string): string | undefined => {
  if (!uriOrId) {
    return undefined;
  }
  const match = uriOrId.trim().match(/(Q\d+)$/);
  return match ? match[1] : undefined;
};

const parseReleaseYear = (rawDate?: string): number | undefined => {
  if (!rawDate) {
    return undefined;
  }
  const match = rawDate.match(/^(-?\d{4})/);
  if (!match) {
    return undefined;
  }
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : undefined;
};

const parseNumericValue = (raw?: string): number | undefined => {
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

const serialiseFiltersKey = (filters: DiscoveryFilters): string =>
  JSON.stringify({
    genres: filters.genres ?? [],
    countries: filters.countries ?? [],
    actors: filters.actors ?? [],
    streamingServices: filters.streamingServices ?? [],
    ageRatings: filters.ageRatings ?? [],
    releaseYear: filters.releaseYear ?? null,
    durationMinutes: filters.durationMinutes ?? null,
    rottenTomatoesScore: filters.rottenTomatoesScore ?? null,
    imdbScore: filters.imdbScore ?? null,
    limit: filters.limit ?? null,
    offset: filters.offset ?? null,
    sortBy: filters.sortBy ?? null,
    sortDirection: filters.sortDirection ?? null,
  });

export function normaliseWikidataBindings(
  response: SparqlJsonResponse<WikidataFilmBinding>
): MovieSummary[] {
  const bindings = response?.results?.bindings;
  if (!Array.isArray(bindings)) {
    return [];
  }

  interface MutableMovieRecord {
    id: string;
    wikidataId: string;
    title: string;
    releaseDate?: string;
    releaseYear?: number;
    durationMinutes?: number;
    imdbId?: string;
    tmdbId?: number;
    genres: Set<string>;
    countries: Set<string>;
    actors: Set<string>;
    ageRating?: string;
  }

  const byId = new Map<string, MutableMovieRecord>();

  for (const row of bindings) {
    const wikidataId = extractWikidataId(row.film?.value);
    if (!wikidataId) {
      continue;
    }

    let entry = byId.get(wikidataId);
    if (!entry) {
      const title = row.filmLabel?.value?.trim() || wikidataId;
      const releaseDateRaw = row.releaseDate?.value;
      const releaseDate = releaseDateRaw ? releaseDateRaw.slice(0, 10) : undefined;
      const releaseYear = parseReleaseYear(releaseDateRaw);
      const durationMinutes = parseNumericValue(row.duration?.value);
      const tmdbIdParsed = parseNumericValue(row.tmdbId?.value);

      entry = {
        id: wikidataId,
        wikidataId,
        title,
        releaseDate,
        releaseYear,
        durationMinutes:
          durationMinutes !== undefined ? Math.round(durationMinutes) : undefined,
        imdbId: row.imdbId?.value?.trim() || undefined,
        tmdbId: tmdbIdParsed !== undefined ? Math.trunc(tmdbIdParsed) : undefined,
        genres: new Set<string>(),
        countries: new Set<string>(),
        actors: new Set<string>(),
        ageRating: row.ageRatingLabel?.value?.trim() || undefined,
      };
      byId.set(wikidataId, entry);
    } else {
      if (!entry.imdbId && row.imdbId?.value?.trim()) {
        entry.imdbId = row.imdbId.value.trim();
      }
      if (entry.tmdbId === undefined) {
        const tmdbIdParsed = parseNumericValue(row.tmdbId?.value);
        if (tmdbIdParsed !== undefined) {
          entry.tmdbId = Math.trunc(tmdbIdParsed);
        }
      }
      if (entry.durationMinutes === undefined) {
        const duration = parseNumericValue(row.duration?.value);
        if (duration !== undefined) {
          entry.durationMinutes = Math.round(duration);
        }
      }
      if (!entry.ageRating && row.ageRatingLabel?.value?.trim()) {
        entry.ageRating = row.ageRatingLabel.value.trim();
      }
    }

    const genre = row.genreLabel?.value?.trim();
    if (genre && !/^Q\d+$/.test(genre)) {
      entry.genres.add(genre);
    }

    const country = row.countryLabel?.value?.trim();
    if (country && !/^Q\d+$/.test(country)) {
      entry.countries.add(country);
    }

    const actor = row.actorLabel?.value?.trim();
    if (actor && !/^Q\d+$/.test(actor)) {
      entry.actors.add(actor);
    }
  }

  return Array.from(byId.values()).map((item) => ({
    id: item.id,
    wikidataId: item.wikidataId,
    imdbId: item.imdbId,
    tmdbId: item.tmdbId,
    title: item.title,
    releaseYear: item.releaseYear,
    releaseDate: item.releaseDate,
    durationMinutes: item.durationMinutes,
    genres: Array.from(item.genres),
    countries: Array.from(item.countries),
    actors: Array.from(item.actors),
    ageRating: item.ageRating,
  }));
}

async function executeSparqlQuery<TBinding extends Record<string, { type: 'uri' | 'literal' | 'typed-literal' | 'bnode'; value: string } | undefined>>(
  sparqlQuery: string,
  options: WikidataRequestOptions = {}
) {
  const endpoint = options.endpoint ?? WIKIDATA_SPARQL_ENDPOINT;
  const usePost = sparqlQuery.length > GET_QUERY_MAX_LENGTH;

  const url = usePost
    ? endpoint
    : `${endpoint}?query=${encodeURIComponent(sparqlQuery)}&format=json`;

  const headers: Record<string, string> = {
    Accept: 'application/sparql-results+json',
    ...(usePost
      ? { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }
      : {}),
  };

  const body = usePost
    ? `query=${encodeURIComponent(sparqlQuery)}&format=json`
    : undefined;

  return fetchWithResilience<SparqlJsonResponse<TBinding>>(url, {
    service: 'wikidata',
    method: usePost ? 'POST' : 'GET',
    headers,
    body,
    timeoutMs: options.timeoutMs ?? 20_000,
    maxRetries: options.maxRetries ?? 1,
    rateLimiter: wikidataRateLimiter,
    signal: options.signal,
    fetchFn: options.fetchFn,
  });
}

export async function discoverFilms(
  filters: DiscoveryFilters = {},
  options: WikidataRequestOptions = {}
): Promise<ServiceResult<MovieSummary[]>> {
  const cacheKey = `discover:${serialiseFiltersKey(filters)}`;
  if (!options.bypassCache) {
    const cached = filmCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'wikidata-cache',
      };
    }
  }

  const primaryQuery = buildFilmDiscoveryQuery(filters, { simplified: false });
  const primaryResponse = await executeSparqlQuery<WikidataFilmBinding>(
    primaryQuery,
    options
  );

  if (!('error' in primaryResponse)) {
    const movies = normaliseWikidataBindings(primaryResponse.data);
    filmCache.set(cacheKey, movies);
    return {
      ok: true,
      data: movies,
      cached: false,
      source: 'wikidata',
    };
  }

  // Fallback to simplified query on timeout or gateway timeout to prevent Wikidata 60s cutoffs
  if (primaryResponse.error.code === 'TIMEOUT') {
    const simplifiedQuery = buildFilmDiscoveryQuery(filters, { simplified: true });
    const fallbackResponse = await executeSparqlQuery<WikidataFilmBinding>(
      simplifiedQuery,
      {
        ...options,
        maxRetries: 0,
      }
    );

    if (!('error' in fallbackResponse)) {
      const movies = normaliseWikidataBindings(fallbackResponse.data);
      filmCache.set(cacheKey, movies);
      return {
        ok: true,
        data: movies,
        cached: false,
        source: 'wikidata-simplified',
      };
    }

    return {
      ok: false,
      error: fallbackResponse.error,
    };
  }

  return {
    ok: false,
    error: primaryResponse.error,
  };
}

export async function searchActors(
  searchTerm: string,
  limit = 15,
  options: WikidataRequestOptions = {}
): Promise<ServiceResult<Array<{ id: string; name: string }>>> {
  const trimmed = searchTerm.trim();
  if (trimmed.length < 2) {
    return {
      ok: false,
      error: createServiceError(
        'wikidata',
        'INVALID_INPUT',
        'Actor search term must be at least 2 characters long.'
      ),
    };
  }

  const cacheKey = `actor:${trimmed.toLowerCase()}:${limit}`;
  if (!options.bypassCache) {
    const cached = actorCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        data: cached,
        cached: true,
        source: 'wikidata-cache',
      };
    }
  }

  const query = buildActorSearchQuery(trimmed, limit);
  const response = await executeSparqlQuery<WikidataActorBinding>(query, options);

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  const seen = new Set<string>();
  const actors: Array<{ id: string; name: string }> = [];
  for (const row of response.data.results?.bindings ?? []) {
    const id = extractWikidataId(row.actor?.value);
    const name = row.actorLabel?.value?.trim();
    if (id && name && !seen.has(id)) {
      seen.add(id);
      actors.push({ id, name });
    }
  }

  actorCache.set(cacheKey, actors);
  return {
    ok: true,
    data: actors,
    cached: false,
    source: 'wikidata',
  };
}

export function clearWikidataCache(): void {
  filmCache.clear();
  actorCache.clear();
  wikidataRateLimiter.reset();
}