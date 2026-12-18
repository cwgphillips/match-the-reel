import type { CountryCode } from './models';

// ============================================================================
// Wikidata SPARQL Endpoint Types
// ============================================================================

export interface SparqlBindingValue {
  type: 'uri' | 'literal' | 'typed-literal' | 'bnode';
  value: string;
  datatype?: string;
  'xml:lang'?: string;
}

export interface SparqlJsonResponse<TBinding extends Record<string, SparqlBindingValue | undefined>> {
  head: {
    vars: string[];
  };
  results: {
    bindings: TBinding[];
  };
}

export type WikidataFilmBinding = {
  film?: SparqlBindingValue;
  filmLabel?: SparqlBindingValue;
  releaseDate?: SparqlBindingValue;
  duration?: SparqlBindingValue;
  imdbId?: SparqlBindingValue;
  tmdbId?: SparqlBindingValue;
  image?: SparqlBindingValue;
  wikipediaTitle?: SparqlBindingValue;
  nativeTitle?: SparqlBindingValue;
  genreLabel?: SparqlBindingValue;
  countryLabel?: SparqlBindingValue;
  actorLabel?: SparqlBindingValue;
  ageRatingLabel?: SparqlBindingValue;
  imdbScoreRaw?: SparqlBindingValue;
  rtScoreRaw?: SparqlBindingValue;
};

export type WikidataActorBinding = {
  actor?: SparqlBindingValue;
  actorLabel?: SparqlBindingValue;
};

// ============================================================================
// TMDB v3 API Types
// ============================================================================

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbProductionCountry {
  iso_3166_1: string;
  name: string;
}

export interface TmdbVideoItem {
  id: string;
  iso_639_1: string;
  iso_3166_1: string;
  key: string;
  name: string;
  site: string;
  size: number;
  type: string;
  official: boolean;
  published_at?: string;
}

export interface TmdbCastItem {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
  order: number;
}

export interface TmdbCrewItem {
  id: number;
  name: string;
  job: string;
  department: string;
}

export interface TmdbReleaseDateEntry {
  certification: string;
  release_date: string;
  type: number;
}

export interface TmdbCountryReleaseDates {
  iso_3166_1: string;
  release_dates: TmdbReleaseDateEntry[];
}

export interface TmdbWatchProviderEntry {
  logo_path: string | null;
  provider_id: number;
  provider_name: string;
  display_priority: number;
}

export interface TmdbCountryWatchProviders {
  link?: string;
  flatrate?: TmdbWatchProviderEntry[];
  rent?: TmdbWatchProviderEntry[];
  buy?: TmdbWatchProviderEntry[];
  free?: TmdbWatchProviderEntry[];
  ads?: TmdbWatchProviderEntry[];
}

export interface TmdbWatchProvidersResponse {
  id: number;
  results: Record<string, TmdbCountryWatchProviders | undefined>;
}

export interface TmdbMovieSummaryItem {
  id: number;
  title: string;
  original_title?: string;
  overview?: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
}

export interface TmdbSearchResponse {
  page: number;
  results: TmdbMovieSummaryItem[];
  total_pages: number;
  total_results: number;
}

export interface TmdbPersonItem {
  id: number;
  name: string;
  known_for_department?: string;
  profile_path: string | null;
  popularity?: number;
}

export interface TmdbPersonSearchResponse {
  page: number;
  results: TmdbPersonItem[];
  total_pages: number;
  total_results: number;
}

export interface TmdbFindResponse {
  movie_results: TmdbMovieSummaryItem[];
}

export interface TmdbMovieDetailsResponse {
  id: number;
  imdb_id: string | null;
  title: string;
  tagline: string | null;
  overview: string | null;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string;
  runtime: number | null;
  vote_average: number;
  vote_count: number;
  genres: TmdbGenre[];
  production_countries: TmdbProductionCountry[];
  videos?: {
    results: TmdbVideoItem[];
  };
  credits?: {
    cast: TmdbCastItem[];
    crew: TmdbCrewItem[];
  };
  release_dates?: {
    results: TmdbCountryReleaseDates[];
  };
  'watch/providers'?: {
    results: Record<string, TmdbCountryWatchProviders | undefined>;
  };
}

export interface TmdbErrorResponse {
  status_code?: number;
  status_message?: string;
  success?: boolean;
}

// ============================================================================
// OMDb API Types
// ============================================================================

export interface OmdbRatingItem {
  Source: string;
  Value: string;
}

export interface OmdbMovieResponse {
  Response: 'True' | 'False';
  Error?: string;
  Title?: string;
  Year?: string;
  Rated?: string;
  Released?: string;
  Runtime?: string;
  Genre?: string;
  Director?: string;
  Writer?: string;
  Actors?: string;
  Plot?: string;
  Country?: string;
  Awards?: string;
  Poster?: string;
  Ratings?: OmdbRatingItem[];
  Metascore?: string;
  imdbRating?: string;
  imdbVotes?: string;
  imdbID?: string;
  Type?: string;
  BoxOffice?: string;
}

// ============================================================================
// JustWatch / Watchmode Streaming Availability Types
// ============================================================================

export interface JustWatchRequestParams {
  movieId: string;
  imdbId?: string;
  tmdbId?: number;
  title?: string;
  country?: CountryCode;
}

export interface WatchmodeTitleSearchResult {
  id: number;
  name: string;
  type: string;
  year?: number;
  imdb_id?: string | null;
  tmdb_id?: number | null;
}

export interface WatchmodeSearchResponse {
  title_results: WatchmodeTitleSearchResult[];
}

export interface WatchmodeTitleSource {
  source_id: number;
  name: string;
  type: 'sub' | 'rent' | 'buy' | 'free' | 'tve' | string;
  region: string;
  ios_url?: string;
  android_url?: string;
  web_url?: string;
  format?: string;
  price?: number | null;
  seasons?: number;
  episodes?: number;
}

export interface WatchmodeErrorResponse {
  statusCode?: number;
  statusMessage?: string;
  error?: string;
}