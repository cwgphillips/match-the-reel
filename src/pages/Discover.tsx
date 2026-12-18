import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Film,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import MultiSelect, {
  type MultiSelectOption,
} from '../components/common/MultiSelect';
import Slider from '../components/common/Slider';
import MovieCard from '../components/movie/MovieCard';
import { getOmdbMovieByImdbId } from '../services/rest/omdb';
import { searchTmdbActors, getTmdbMovieDetails, findTmdbMovieByExternalId } from '../services/rest/tmdb';
import { discoverFilms, searchActors, sortMovieSummaries } from '../services/sparql/wikidata';
import { useAppStore } from '../store/useAppStore';
import type {
  CachedActorInput,
  DiscoveryFilters,
  FilmSortField,
  MovieSummary,
  NumericRange,
  SearchStatus,
  ServiceError,
  SortDirection,
} from '../types/models';
import {
  AGE_RATING_OPTIONS,
  FILM_COUNTRY_OPTIONS,
  FILM_GENRE_OPTIONS,
  FILM_LANGUAGE_OPTIONS,
  STREAMING_PROVIDERS,
} from '../utils/constants';

const CURRENT_YEAR = new Date().getFullYear();
const MIN_RELEASE_YEAR = 1900;
const MAX_RELEASE_YEAR = CURRENT_YEAR + 1;

const createDefaultFilters = (
  preferredStreamingServices: readonly string[] = []
): DiscoveryFilters => ({
  genres: [],
  countries: [],
  actors: [],
  languages: ['Q1860'],
  streamingServices: [...preferredStreamingServices],
  ageRatings: [],
  releaseYear: {},
  durationMinutes: {},
  rottenTomatoesScore: {},
  imdbScore: {},
  sortBy: 'releaseYear',
  sortDirection: 'desc',
  limit: 20,
});

export default function Discover() {
  const preferredStreaming = useAppStore(
    (state) => state.preferences.streamingServices
  );
  const tmdbApiKey = useAppStore((state) => state.apiKeys.tmdb);
  const omdbApiKey = useAppStore((state) => state.apiKeys.omdb);
  const myList = useAppStore((state) => state.myList);
  const cachedActors = useAppStore((state) => state.cachedActors);
  const addToMyList = useAppStore((state) => state.addToMyList);
  const removeFromMyList = useAppStore((state) => state.removeFromMyList);
  const upsertCachedActors = useAppStore((state) => state.upsertCachedActors);
  const {
    filters: storedFilters,
    status,
    results,
    error: searchError,
    resultSource,
  } = useAppStore((state) => state.discoverState);
  const setDiscoverState = useAppStore((state) => state.setDiscoverState);

  const filters = useMemo(
    () => storedFilters ?? createDefaultFilters(preferredStreaming),
    [storedFilters, preferredStreaming]
  );

  const setFilters = (updater: React.SetStateAction<DiscoveryFilters>) => {
    const nextFilters =
      typeof updater === 'function' ? updater(filters) : updater;
    setDiscoverState({ filters: nextFilters });
  };

  const setStatus = (status: SearchStatus) => setDiscoverState({ status });
  const setResults = (results: MovieSummary[]) => setDiscoverState({ results });
  const setSearchError = (error: ServiceError | null) =>
    setDiscoverState({ error });
  const setResultSource = (resultSource: string) =>
    setDiscoverState({ resultSource });

  const [actorSearchTerm, setActorSearchTerm] = useState('');
  const [isSearchingActors, setIsSearchingActors] = useState(false);
  const [actorSearchError, setActorSearchError] = useState<string | null>(null);
  const [actorSearchNotice, setActorSearchNotice] = useState<string | null>(null);

  const filmAbortRef = useRef<AbortController | null>(null);
  const actorAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // If the component was unmounted during a search, reset status to idle on remount
    if (status === 'loading') {
      setStatus('idle');
    }

    return () => {
      filmAbortRef.current?.abort();
      actorAbortRef.current?.abort();
    };
  }, []);

  const streamingOptions = useMemo<MultiSelectOption[]>(
    () =>
      STREAMING_PROVIDERS.map((provider) => ({
        value: provider.id,
        label: provider.name,
      })),
    []
  );

  const actorOptions = useMemo<MultiSelectOption[]>(() => {
    const map = new Map<string, MultiSelectOption>();

    for (const actor of cachedActors) {
      const value = actor.wikidataId ?? actor.name;
      if (!map.has(value)) {
        const hint =
          actor.source === 'wikidata'
            ? 'Wikidata'
            : actor.source === 'tmdb'
              ? 'TMDB'
              : 'History';
        map.set(value, {
          value,
          label: actor.name,
          hint,
        });
      }
    }

    for (const selected of filters.actors ?? []) {
      if (!map.has(selected)) {
        map.set(selected, {
          value: selected,
          label: selected,
          hint: 'Selected',
        });
      }
    }

    return Array.from(map.values());
  }, [cachedActors, filters.actors]);

  const savedIds = useMemo(
    () => new Set(myList.map((movie) => movie.id)),
    [myList]
  );

  const runFilmDiscovery = async (activeFilters: DiscoveryFilters) => {
    filmAbortRef.current?.abort();
    const controller = new AbortController();
    filmAbortRef.current = controller;

    setStatus('loading');
    setSearchError(null);

    try {
      const response = await discoverFilms(activeFilters, {
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        return;
      }

      if ('error' in response) {
        setSearchError(response.error);
        setResults([]);
        setStatus('error');
        return;
      }

      let movies = response.data;

      // 3. Enrich with posters and scores if keys available
      const hasTmdb = tmdbApiKey.trim().length > 0;
      const hasOmdb = omdbApiKey.trim().length > 0;

      if (hasTmdb || hasOmdb) {
        const enrichmentPromises = movies.map(async (movie) => {
          let enriched = { ...movie };

          // A. Enrich via TMDB (poster and TMDB score)
          if (hasTmdb) {
            try {
              let tmdbId = movie.tmdbId;
              if (!tmdbId && movie.imdbId) {
                const findResult = await findTmdbMovieByExternalId(movie.imdbId, 'imdb_id', {
                  apiKey: tmdbApiKey,
                });
                if (findResult.ok && findResult.data?.tmdbId) {
                  tmdbId = findResult.data.tmdbId;
                }
              } else if (!tmdbId && movie.wikidataId) {
                const findResult = await findTmdbMovieByExternalId(movie.wikidataId, 'wikidata_id', {
                  apiKey: tmdbApiKey,
                });
                if (findResult.ok && findResult.data?.tmdbId) {
                  tmdbId = findResult.data.tmdbId;
                }
              }

              if (tmdbId) {
                const detailsResult = await getTmdbMovieDetails(tmdbId, {
                  apiKey: tmdbApiKey,
                });
                if (detailsResult.ok) {
                  const tmdbRating = detailsResult.data.ratings?.find(
                    (r) => r.source === 'tmdb'
                  );
                  enriched = {
                    ...enriched,
                    tmdbId,
                    imdbId: enriched.imdbId || detailsResult.data.imdbId,
                    posterUrl: enriched.posterUrl || detailsResult.data.posterUrl,
                    tmdbScore:
                      tmdbRating?.normalisedScore !== undefined
                        ? tmdbRating.normalisedScore / 10
                        : undefined,
                  };
                }
              }
            } catch (e) {
              console.error(`Failed to enrich via TMDB for ${movie.title}:`, e);
            }
          }

          // B. Enrich via OMDb (IMDb and Rotten Tomatoes scores)
          if (hasOmdb && enriched.imdbId) {
            try {
              const omdbResult = await getOmdbMovieByImdbId(enriched.imdbId, {
                apiKey: omdbApiKey,
              });
              if (omdbResult.ok) {
                enriched = {
                  ...enriched,
                  imdbScore: omdbResult.data.imdbScore ?? enriched.imdbScore,
                  rottenTomatoesScore:
                    omdbResult.data.rottenTomatoesScore ?? enriched.rottenTomatoesScore,
                };
              }
            } catch (e) {
              console.error(`Failed to enrich via OMDb for ${movie.title}:`, e);
            }
          }

          return enriched;
        });

        movies = await Promise.all(enrichmentPromises);
      }

      // 4. Apply hybrid filters (exclude only if score is known and outside range)
      let filtered = movies;
      if (filters.imdbScore?.min !== undefined || filters.imdbScore?.max !== undefined) {
        filtered = filtered.filter((m) => {
          if (m.imdbScore === undefined) return true;
          if (filters.imdbScore?.min !== undefined && m.imdbScore < filters.imdbScore.min)
            return false;
          if (filters.imdbScore?.max !== undefined && m.imdbScore > filters.imdbScore.max)
            return false;
          return true;
        });
      }
      if (
        filters.rottenTomatoesScore?.min !== undefined ||
        filters.rottenTomatoesScore?.max !== undefined
      ) {
        filtered = filtered.filter((m) => {
          if (m.rottenTomatoesScore === undefined) return true;
          if (
            filters.rottenTomatoesScore?.min !== undefined &&
            m.rottenTomatoesScore < filters.rottenTomatoesScore.min
          )
            return false;
          if (
            filters.rottenTomatoesScore?.max !== undefined &&
            m.rottenTomatoesScore > filters.rottenTomatoesScore.max
          )
            return false;
          return true;
        });
      }

      // 5. Apply final sort and limit
      const finalResults = sortMovieSummaries(filtered, filters).slice(0, filters.limit ?? 20);

      setResults(finalResults);
      setResultSource(response.source);

      // Persist all discovered actors into the local actor cache
      const discoveredActors: CachedActorInput[] = [];
      for (const movie of movies) {
        for (const actorName of movie.actors) {
          const cleanName = actorName.trim();
          if (cleanName) {
            discoveredActors.push({
              name: cleanName,
              source: 'film-result',
            });
          }
        }
      }
      if (discoveredActors.length > 0) {
        upsertCachedActors(discoveredActors);
      }

      setStatus(movies.length > 0 ? 'success' : 'empty');
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setSearchError({
        code: 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred whilst querying Wikidata.',
        service: 'wikidata',
        retryable: true,
      });
      setResults([]);
      setStatus('error');
    }
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runFilmDiscovery(filters);
  };

  const handleActorExternalSearch = async (rawTerm: string) => {
    const term = rawTerm.trim();
    if (term.length < 2) {
      setActorSearchError('Enter at least 2 characters to search for an actor.');
      return;
    }

    actorAbortRef.current?.abort();
    const controller = new AbortController();
    actorAbortRef.current = controller;

    setIsSearchingActors(true);
    setActorSearchError(null);
    setActorSearchNotice(null);

    try {
      const wikidataResult = await searchActors(term, 10, {
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        return;
      }

      if (!('error' in wikidataResult) && wikidataResult.data.length > 0) {
        upsertCachedActors(
          wikidataResult.data.map((actor) => ({
            id: actor.id,
            wikidataId: actor.id,
            name: actor.name,
            source: 'wikidata',
          }))
        );
        setActorSearchNotice(
          `Added ${wikidataResult.data.length} Wikidata ${
            wikidataResult.data.length === 1 ? 'match' : 'matches'
          } to local actor history.`
        );
        return;
      }

      const hasTmdbKey = tmdbApiKey.trim().length > 0;
      if (hasTmdbKey) {
        const tmdbResult = await searchTmdbActors(term, 10, {
          apiKey: tmdbApiKey,
          signal: controller.signal,
        });

        if (controller.signal.aborted) {
          return;
        }

        if (!('error' in tmdbResult) && tmdbResult.data.length > 0) {
          upsertCachedActors(
            tmdbResult.data.map((actor) => ({
              id: `tmdb:${actor.id}`,
              tmdbId: actor.id,
              name: actor.name,
              source: 'tmdb',
            }))
          );
          setActorSearchNotice(
            `Added ${tmdbResult.data.length} TMDB ${
              tmdbResult.data.length === 1 ? 'match' : 'matches'
            } to local actor history.`
          );
          return;
        }

        if ('error' in tmdbResult && 'error' in wikidataResult) {
          setActorSearchError(
            `${wikidataResult.error.message} TMDB fallback also failed: ${tmdbResult.error.message}`
          );
          return;
        }
      }

      if ('error' in wikidataResult) {
        setActorSearchError(wikidataResult.error.message);
        return;
      }

      setActorSearchNotice(`No actors found matching "${term}".`);
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setActorSearchError(
        error instanceof Error
          ? error.message
          : 'Failed to search external actor sources.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsSearchingActors(false);
      }
    }
  };

  const handleResetFilters = () => {
    setFilters(createDefaultFilters(preferredStreaming));
    setActorSearchTerm('');
    setActorSearchError(null);
    setActorSearchNotice(null);
  };

  const handleToggleSaveMovie = (movie: MovieSummary) => {
    if (savedIds.has(movie.id)) {
      removeFromMyList(movie.id);
      return;
    }

    addToMyList({
      id: movie.id,
      title: movie.title,
      releaseYear: movie.releaseYear,
      posterUrl: movie.posterUrl,
      imdbId: movie.imdbId,
      tmdbId: movie.tmdbId,
    });
  };

  const updateNumericFilter = (
    key:
      | 'releaseYear'
      | 'durationMinutes'
      | 'rottenTomatoesScore'
      | 'imdbScore',
    range: NumericRange
  ) => {
    setFilters((prev) => ({
      ...prev,
      [key]: range,
    }));
  };

  const hasPendingScoreOrStreamingFilters =
    (filters.streamingServices?.length ?? 0) > 0 ||
    filters.rottenTomatoesScore?.min !== undefined ||
    filters.rottenTomatoesScore?.max !== undefined ||
    filters.imdbScore?.min !== undefined ||
    filters.imdbScore?.max !== undefined;

  return (
    <section className="max-w-7xl mx-auto py-6 space-y-6">
      <header className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Discover</h1>
            <p className="mt-1 text-sm text-slate-600">
              Combine semantic filters and bounded ranges, then select{' '}
              <span className="font-semibold text-slate-800">Search</span> to
              query Wikidata. No external requests run until you search.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg bg-indigo-50 border border-indigo-100 px-3 py-1.5 text-xs font-medium text-indigo-800 self-start">
            <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <span>{cachedActors.length} actors cached locally</span>
          </div>
        </div>
      </header>

      <form
        onSubmit={handleSearchSubmit}
        aria-label="Film discovery filters"
        className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-6"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              className="h-4 w-4 text-indigo-600"
              aria-hidden="true"
            />
            <h2 className="text-lg font-semibold text-slate-900">
              Filter Criteria
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset filters</span>
          </button>
        </div>

        {/* Multi-select filters */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <MultiSelect
            id="discover-genres"
            label="Genres"
            options={FILM_GENRE_OPTIONS}
            selectedValues={filters.genres ?? []}
            onChange={(genres) => setFilters((prev) => ({ ...prev, genres }))}
            placeholder="Any genre"
            searchPlaceholder="Filter genres..."
          />

          <MultiSelect
            id="discover-countries"
            label="Country of first release"
            options={FILM_COUNTRY_OPTIONS}
            selectedValues={filters.countries ?? []}
            onChange={(countries) =>
              setFilters((prev) => ({ ...prev, countries }))
            }
            placeholder="Any country"
            searchPlaceholder="Filter countries..."
          />

          <MultiSelect
            id="discover-actors"
            label="Key actors"
            options={actorOptions}
            selectedValues={filters.actors ?? []}
            onChange={(actors) => setFilters((prev) => ({ ...prev, actors }))}
            placeholder="Type or select actors..."
            searchPlaceholder="Type actor name (proposes from history)..."
            emptyMessage={
              cachedActors.length === 0
                ? 'No cached actors yet. Type a name and click "Search Actors".'
                : 'No cached matches. Click "Search Actors" to query external sources.'
            }
            searchTerm={actorSearchTerm}
            onSearchTermChange={(term) => {
              setActorSearchTerm(term);
              setActorSearchError(null);
              setActorSearchNotice(null);
            }}
            onExternalSearch={handleActorExternalSearch}
            externalSearchLabel="Search Actors"
            isExternalSearching={isSearchingActors}
            externalSearchError={actorSearchError}
            externalSearchHint={
              actorSearchNotice ??
              (tmdbApiKey.trim()
                ? 'Wikidata + TMDB fallback'
                : 'Wikidata lookup')
            }
          />

          <MultiSelect
            id="discover-streaming"
            label="Places available to stream"
            options={streamingOptions}
            selectedValues={filters.streamingServices ?? []}
            onChange={(streamingServices) =>
              setFilters((prev) => ({ ...prev, streamingServices }))
            }
            placeholder="Any streaming service"
            searchPlaceholder="Filter streaming services..."
          />

          <MultiSelect
            id="discover-age-ratings"
            label="Age rating"
            options={AGE_RATING_OPTIONS}
            selectedValues={filters.ageRatings ?? []}
            onChange={(ageRatings) =>
              setFilters((prev) => ({ ...prev, ageRatings }))
            }
            placeholder="Any age rating"
            searchPlaceholder="Filter age ratings..."
          />

          <MultiSelect
            id="discover-languages"
            label="Language"
            options={FILM_LANGUAGE_OPTIONS}
            selectedValues={filters.languages ?? []}
            onChange={(languages) =>
              setFilters((prev) => ({ ...prev, languages }))
            }
            placeholder="Any language"
            searchPlaceholder="Filter languages..."
          />

          <div className="space-y-1.5">
            <label
              htmlFor="discover-sort-by"
              className="block text-sm font-medium text-slate-700"
            >
              Sort & result limit
            </label>
            <div className="grid grid-cols-3 gap-2">
              <select
                id="discover-sort-by"
                aria-label="Sort by"
                value={filters.sortBy ?? 'releaseYear'}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    sortBy: event.target.value as FilmSortField,
                  }))
                }
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="releaseYear">Release year</option>
                <option value="title">Title</option>
                <option value="durationMinutes">Duration</option>
                <option value="rottenTomatoesScore">Rotten Tomatoes Score</option>
                <option value="imdbScore">IMDb Score</option>
              </select>

              <select
                id="discover-sort-direction"
                aria-label="Sort direction"
                value={filters.sortDirection ?? 'desc'}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    sortDirection: event.target.value as SortDirection,
                  }))
                }
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </select>

              <select
                id="discover-limit"
                aria-label="Max results"
                value={filters.limit ?? 20}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    limit: Number(event.target.value),
                  }))
                }
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value={10}>Top 10</option>
                <option value={20}>Top 20</option>
                <option value={50}>Top 50</option>
                <option value={100}>Top 100</option>
              </select>
            </div>
          </div>
        </div>

        {/* Bounded numeric range sliders */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Slider
            id="discover-release-year"
            label="Release year"
            minBound={MIN_RELEASE_YEAR}
            maxBound={MAX_RELEASE_YEAR}
            step={1}
            value={filters.releaseYear ?? {}}
            onChange={(range) => updateNumericFilter('releaseYear', range)}
          />

          <Slider
            id="discover-duration"
            label="Film duration"
            minBound={10}
            maxBound={300}
            step={5}
            unit="min"
            value={filters.durationMinutes ?? {}}
            onChange={(range) => updateNumericFilter('durationMinutes', range)}
          />

          <Slider
            id="discover-rotten-tomatoes"
            label="Rotten Tomatoes score"
            minBound={0}
            maxBound={100}
            step={1}
            unit="%"
            value={filters.rottenTomatoesScore ?? {}}
            onChange={(range) =>
              updateNumericFilter('rottenTomatoesScore', range)
            }
          />

          <Slider
            id="discover-imdb-score"
            label="IMDb score"
            minBound={0}
            maxBound={10}
            step={0.1}
            value={filters.imdbScore ?? {}}
            onChange={(range) => updateNumericFilter('imdbScore', range)}
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            {hasPendingScoreOrStreamingFilters
              ? 'Note: Score and streaming availability filters are retained in your search profile and enriched via REST APIs on movie details.'
              : 'Tip: Leave any slider bound empty for an open-ended range.'}
          </p>

          <button
            type="button"
            onClick={() => void runFilmDiscovery(filters)}
            disabled={status === 'loading'}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:bg-indigo-400 disabled:cursor-not-allowed"
          >
            {status === 'loading' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Search</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Results area */}
      {status === 'idle' && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Film
            className="mx-auto h-10 w-10 text-slate-400"
            aria-hidden="true"
          />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Ready to discover films
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Choose any combination of genres, countries, actors, or ranges above,
            then click <span className="font-medium">Search</span>.
          </p>
        </div>
      )}

      {status === 'loading' && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-indigo-700">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Querying Wikidata for matching films...</span>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-80 animate-pulse rounded-xl border border-slate-200 bg-slate-100"
              />
            ))}
          </div>
        </div>
      )}

      {status === 'error' && searchError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-6 space-y-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="h-5 w-5 shrink-0 text-rose-600 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-rose-900">
                Unable to complete discovery search
              </h3>
              <p className="text-sm text-rose-800">{searchError.message}</p>
            </div>
          </div>
          {searchError.retryable && (
            <button
              type="button"
              onClick={() => void runFilmDiscovery(filters)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {status === 'empty' && (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <Film
            className="mx-auto h-10 w-10 text-slate-400"
            aria-hidden="true"
          />
          <h3 className="text-base font-semibold text-slate-900">
            No matching films found
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Try widening your release year or duration range, or removing one of
            your selected filters.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset filters</span>
          </button>
        </div>
      )}

      {status === 'success' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">
              {results.length} {results.length === 1 ? 'film' : 'films'} found
            </h2>
            {resultSource && (
              <span className="text-xs text-slate-500">
                Source: {resultSource}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {results.map((movie) => (
              <MovieCard
                key={movie.id}
                movie={movie}
                isSaved={savedIds.has(movie.id)}
                onToggleSave={handleToggleSaveMovie}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}