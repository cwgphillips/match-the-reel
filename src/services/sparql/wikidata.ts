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
import { useAppStore } from '../../store/useAppStore';
import { getDbpediaThumbnails } from './dbpedia';
import {
  RateLimiter,
  TtlCache,
  createServiceError,
  fetchWithResilience,
} from '../httpClient';
import { isValidWikidataId } from '../../utils/queryBuilder';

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

/**
 * Safely upgrades HTTP Wikimedia image URLs to HTTPS and routes
 * through en.wikipedia.org to allow fair-use posters to resolve.
 */
export const secureWikimediaImageUrl = (rawUrl?: string): string | undefined => {
  if (!rawUrl) {
    return undefined;
  }
  return rawUrl
    .trim()
    .replace(/^http:\/\//i, 'https://')
    .replace('commons.wikimedia.org', 'en.wikipedia.org');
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

const parseImdbScoreWikidata = (raw?: string): number | undefined => {
  if (!raw) return undefined;
  // Handle formats like "8.6/10", "6,6/10", "8.6"
  const match = raw.replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  if (!match) return undefined;
  let score = Number(match[1]);
  if (score > 10 && score <= 100) score = score / 10;
  return Number.isFinite(score) && score > 0 ? score : undefined;
};

const parseRtScoreWikidata = (raw?: string): number | undefined => {
  if (!raw) return undefined;
  // Handle formats like "95%", "6.2", "9/10"
  if (raw.includes('%')) {
    const match = raw.match(/(\d+)/);
    return match ? Number(match[1]) : undefined;
  }
  const match = raw.replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  if (!match) return undefined;
  let score = Number(match[1]);
  // If editors put average rating (out of 10) instead of Tomatometer, normalise it
  if (score <= 10) score = score * 10;
  return Number.isFinite(score) && score > 0 && score <= 100 ? score : undefined;
};

const serialiseFiltersKey = (filters: DiscoveryFilters): string =>
  JSON.stringify({
    genres: filters.genres ?? [],
    countries: filters.countries ?? [],
    actors: filters.actors ?? [],
    languages: filters.languages ?? [],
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
    posterUrl?: string;
    wikipediaTitle?: string;
    genres: Set<string>;
    countries: Set<string>;
    actors: Set<string>;
    ageRating?: string;
    imdbScore?: number;
    rottenTomatoesScore?: number;
  }

  const byId = new Map<string, MutableMovieRecord>();

  for (const row of bindings) {
    const wikidataId = extractWikidataId(row.film?.value);
    if (!wikidataId) {
      continue;
    }

    let entry = byId.get(wikidataId);
    if (!entry) {
      let title = row.filmLabel?.value?.trim() || wikidataId;

      // Fallback if label is missing or just a Q-ID
      if (!title || /^Q\d+$/.test(title)) {
        title =
          row.nativeTitle?.value?.trim() ||
          row.wikipediaTitle?.value?.trim() ||
          wikidataId;
      }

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
          durationMinutes !== undefined
            ? Math.round(durationMinutes)
            : undefined,
        imdbId: row.imdbId?.value?.trim() || undefined,
        tmdbId:
          tmdbIdParsed !== undefined ? Math.trunc(tmdbIdParsed) : undefined,
        posterUrl: secureWikimediaImageUrl(row.image?.value),
        wikipediaTitle: row.wikipediaTitle?.value || undefined,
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
      if (!entry.posterUrl && row.image?.value) {
        entry.posterUrl = secureWikimediaImageUrl(row.image.value);
      }
      if (!entry.wikipediaTitle && row.wikipediaTitle?.value) {
        entry.wikipediaTitle = row.wikipediaTitle.value;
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
      const nextDateRaw = row.releaseDate?.value;
      if (nextDateRaw) {
        const nextDate = nextDateRaw.slice(0, 10);
        if (!entry.releaseDate || nextDate < entry.releaseDate) {
          entry.releaseDate = nextDate;
          entry.releaseYear = parseReleaseYear(nextDateRaw);
        }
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

    if (row.imdbScoreRaw?.value) {
      const parsed = parseImdbScoreWikidata(row.imdbScoreRaw.value);
      if (parsed !== undefined) {
        entry.imdbScore = Math.max(entry.imdbScore || 0, parsed);
      }
    }
    if (row.rtScoreRaw?.value) {
      const parsed = parseRtScoreWikidata(row.rtScoreRaw.value);
      if (parsed !== undefined) {
        entry.rottenTomatoesScore = Math.max(entry.rottenTomatoesScore || 0, parsed);
      }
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
    posterUrl: item.posterUrl,
    wikipediaTitle: item.wikipediaTitle,
    genres: Array.from(item.genres),
    countries: Array.from(item.countries),
    actors: Array.from(item.actors),
    ageRating: item.ageRating,
    imdbScore: item.imdbScore,
    rottenTomatoesScore: item.rottenTomatoesScore,
  }));
}

export const sortMovieSummaries = (
  movies: MovieSummary[],
  filters: DiscoveryFilters
): MovieSummary[] => {
  const sortBy = filters.sortBy ?? 'releaseYear';
  const dir = filters.sortDirection === 'asc' ? 1 : -1;

  return [...movies].sort((a, b) => {
    if (sortBy === 'title') {
      return a.title.localeCompare(b.title) * dir;
    }

    if (sortBy === 'durationMinutes') {
      const durA = a.durationMinutes;
      const durB = b.durationMinutes;
      if (durA === undefined && durB === undefined) {
        return a.title.localeCompare(b.title);
      }
      if (durA === undefined) {
        return 1;
      }
      if (durB === undefined) {
        return -1;
      }
      if (durA !== durB) {
        return (durA - durB) * dir;
      }
      return a.title.localeCompare(b.title);
    }

    if (sortBy === 'rottenTomatoesScore') {
      const scoreA = a.rottenTomatoesScore;
      const scoreB = b.rottenTomatoesScore;
      if (scoreA === undefined && scoreB === undefined) {
        return a.title.localeCompare(b.title);
      }
      if (scoreA === undefined) {
        return 1;
      }
      if (scoreB === undefined) {
        return -1;
      }
      if (scoreA !== scoreB) {
        return (scoreA - scoreB) * dir;
      }
      return a.title.localeCompare(b.title);
    }

    if (sortBy === 'imdbScore') {
      const scoreA = a.imdbScore;
      const scoreB = b.imdbScore;
      if (scoreA === undefined && scoreB === undefined) {
        return a.title.localeCompare(b.title);
      }
      if (scoreA === undefined) {
        return 1;
      }
      if (scoreB === undefined) {
        return -1;
      }
      if (scoreA !== scoreB) {
        return (scoreA - scoreB) * dir;
      }
      return a.title.localeCompare(b.title);
    }

    const dateA = a.releaseDate ?? (a.releaseYear !== undefined ? `${a.releaseYear}-01-01` : undefined);
    const dateB = b.releaseDate ?? (b.releaseYear !== undefined ? `${b.releaseYear}-01-01` : undefined);
    if (!dateA && !dateB) {
      return a.title.localeCompare(b.title);
    }
    if (!dateA) {
      return 1;
    }
    if (!dateB) {
      return -1;
    }
    if (dateA !== dateB) {
      return dateA.localeCompare(dateB) * dir;
    }
    return a.title.localeCompare(b.title);
  });
};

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

async function resolveLabelsToQids(
  labels: string[],
  type: 'actor' | 'genre' | 'country' | 'language',
  options: WikidataRequestOptions = {}
): Promise<string[]> {
  const qids: string[] = [];
  const toResolve: string[] = [];

  for (const label of labels) {
    if (isValidWikidataId(label)) {
      qids.push(label);
    } else {
      toResolve.push(label);
    }
  }

  if (toResolve.length === 0) {
    return qids;
  }

  // Use searchActors for actor resolution if available
  if (type === 'actor') {
    for (const term of toResolve) {
      const result = await searchActors(term, 1, options);
      if (result.ok && result.data.length > 0) {
        qids.push(result.data[0].id);
      } else {
        // Fallback to original string if not found, though main query might still fail
        qids.push(term);
      }
    }
    return qids;
  }

  // For other types, we'd need a similar search or just pass through for now
  // For now, we prioritize actors as they are the most common source of timeouts
  return [...qids, ...toResolve];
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

  // Pre-resolve actor labels to QIDs to avoid slow string matching in main query
  const resolvedActors = filters.actors?.length
    ? await resolveLabelsToQids(filters.actors, 'actor', options)
    : filters.actors;

  const activeFilters = {
    ...filters,
    actors: resolvedActors,
  };

  const primaryQuery = buildFilmDiscoveryQuery(activeFilters, {
    simplified: false,
  });
  const primaryResponse = await executeSparqlQuery<WikidataFilmBinding>(
    primaryQuery,
    {
      ...options,
      maxRetries: options.maxRetries ?? 0,
    }
  );

  if (!('error' in primaryResponse)) {
    let movies = sortMovieSummaries(
      normaliseWikidataBindings(primaryResponse.data),
      filters
    );

    // Fetch DBpedia thumbnails if movies are found and preference is DISABLED (prefer Wikidata)
    const preferWikidata = useAppStore.getState().preferences.preferWikidataArtwork;
    if (movies.length > 0 && !preferWikidata) {
      const qids = movies.map((m) => m.wikidataId).filter((id): id is string => !!id);
      const dbpediaThumbs = await getDbpediaThumbnails(qids, { signal: options.signal });
      
      movies = movies.map((movie) => {
        const dbpediaThumb = movie.wikidataId ? dbpediaThumbs.get(movie.wikidataId) : undefined;
        if (dbpediaThumb) {
          return {
            ...movie,
            posterUrl: dbpediaThumb,
          };
        }
        return movie;
      });
    }

    filmCache.set(cacheKey, movies);
    return {
      ok: true,
      data: movies,
      cached: false,
      source: 'wikidata',
    };
  }

  const shouldFallback =
    primaryResponse.error.code === 'TIMEOUT' ||
    (primaryResponse.error.status !== undefined && primaryResponse.error.status >= 500);

  // Fallback to simplified query on timeout or HTTP 5xx (Wikidata Blazegraph reports timeouts as HTTP 500)
  if (shouldFallback) {
    const simplifiedQuery = buildFilmDiscoveryQuery(activeFilters, {
      simplified: true,
    });
    const fallbackResponse = await executeSparqlQuery<WikidataFilmBinding>(
      simplifiedQuery,
      {
        ...options,
        maxRetries: 0,
      }
    );

    if (!('error' in fallbackResponse)) {
      let movies = sortMovieSummaries(
        normaliseWikidataBindings(fallbackResponse.data),
        filters
      );

      // Fetch DBpedia thumbnails for fallback results if preference is DISABLED (prefer Wikidata)
      const preferWikidata = useAppStore.getState().preferences.preferWikidataArtwork;
      if (movies.length > 0 && !preferWikidata) {
        const qids = movies.map((m) => m.wikidataId).filter((id): id is string => !!id);
        const dbpediaThumbs = await getDbpediaThumbnails(qids, { signal: options.signal });
        
        movies = movies.map((movie) => {
          const dbpediaThumb = movie.wikidataId ? dbpediaThumbs.get(movie.wikidataId) : undefined;
          if (dbpediaThumb) {
            return {
              ...movie,
              posterUrl: dbpediaThumb,
            };
          }
          return movie;
        });
      }

      filmCache.set(cacheKey, movies);
      return {
        ok: true,
        data: movies,
        cached: false,
        source: 'wikidata-simplified',
      };
    }

    const fallbackIsTimeoutOr500 =
      fallbackResponse.error.code === 'TIMEOUT' ||
      (fallbackResponse.error.status !== undefined && fallbackResponse.error.status >= 500);

    return {
      ok: false,
      error: fallbackIsTimeoutOr500
        ? {
            ...fallbackResponse.error,
            message:
              'Wikidata took too long to respond (HTTP 500/timeout). Try adding a genre, country, or narrower release year range, or lowering max results.',
          }
        : fallbackResponse.error,
    };
  }

  return {
    ok: false,
    error: primaryResponse.error,
  };
}

export async function searchActors(
  searchTerm: string,
  limit = 10,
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
  const response = await executeSparqlQuery<WikidataActorBinding>(query, {
    timeoutMs: 12_000,
    maxRetries: 0,
    ...options,
  });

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

async function fetchWikidataMovieDetailsOnly(
  wikidataId: string,
  options: WikidataRequestOptions = {}
): Promise<ServiceResult<{ posterUrl?: string; overview?: string }>> {
  if (!wikidataId || !/^Q\d+$/.test(wikidataId)) {
    return {
      ok: false,
      error: createServiceError(
        'wikidata',
        'INVALID_INPUT',
        'A valid Wikidata Q-identifier is required.'
      ),
    };
  }

  const query = `
    PREFIX wd: <http://www.wikidata.org/entity/>
    PREFIX wdt: <http://www.wikidata.org/prop/direct/>
    PREFIX schema: <http://schema.org/>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT ?image ?description WHERE {
      BIND(wd:${wikidataId} AS ?film)
      OPTIONAL { ?film wdt:P18 ?image . }
      OPTIONAL {
        ?film schema:description ?description .
        FILTER(LANG(?description) = "en")
      }
    }
    LIMIT 1
  `;

  const response = await executeSparqlQuery<any>(query, options);

  if ('error' in response) {
    return {
      ok: false,
      error: response.error,
    };
  }

  const binding = response.data?.results?.bindings?.[0];
  return {
    ok: true,
    data: {
      posterUrl: secureWikimediaImageUrl(binding?.image?.value),
      overview: binding?.description?.value || undefined,
    },
    cached: false,
    source: 'wikidata',
  };
}

export async function getWikidataMovieDetails(
  wikidataId: string,
  options: WikidataRequestOptions = {}
): Promise<ServiceResult<{ posterUrl?: string; overview?: string }>> {
  const preferWikidata = useAppStore.getState().preferences.preferWikidataArtwork;
  if (!preferWikidata) {
    const dbpediaThumbs = await getDbpediaThumbnails([wikidataId], {
      signal: options.signal,
    });
    if (dbpediaThumbs.has(wikidataId)) {
      const thumb = dbpediaThumbs.get(wikidataId);
      const wikidataResult = await fetchWikidataMovieDetailsOnly(
        wikidataId,
        options
      );
      if (wikidataResult.ok) {
        return {
          ...wikidataResult,
          data: {
            ...wikidataResult.data,
            posterUrl: thumb,
          },
        };
      }
    }
  }

  return fetchWikidataMovieDetailsOnly(wikidataId, options);
}

export function clearWikidataCache(): void {
  filmCache.clear();
  actorCache.clear();
  wikidataRateLimiter.reset();
}
