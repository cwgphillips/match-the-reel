export interface ApiKeys {
  tmdb: string;
  omdb: string;
  justWatch: string;
}

export type ApiProviderKey = keyof ApiKeys;

export type CountryCode = 'GB' | 'US' | 'CA' | 'AU' | 'IE' | 'DE' | 'FR';

export interface CountryOption {
  code: CountryCode;
  name: string;
}

export interface StreamingProviderOption {
  id: string;
  name: string;
}

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface UserPreferences {
  country: CountryCode;
  streamingServices: string[];
  preferWikidataArtwork: boolean;
}

export interface SavedMovie {
  id: string;
  title: string;
  releaseYear?: number;
  posterUrl?: string;
  imdbId?: string;
  tmdbId?: number;
  addedAt: string;
}

export type CachedActorSource = 'wikidata' | 'tmdb' | 'film-result';

export interface CachedActor {
  id: string;
  name: string;
  wikidataId?: string;
  tmdbId?: number;
  source: CachedActorSource;
  lastUsedAt: string;
}

export interface CachedActorInput {
  id?: string;
  name: string;
  wikidataId?: string;
  tmdbId?: number;
  source: CachedActorSource;
}

export interface AppStoreState {
  user: User | null;
  isAuthLoading: boolean;
  apiKeys: ApiKeys;
  preferences: UserPreferences;
  myList: SavedMovie[];
  cachedActors: CachedActor[];
  discoverState: DiscoverState;
}

export interface AppStoreActions {
  setUser: (user: User | null) => void;
  setAuthLoading: (loading: boolean) => void;
  setApiKeys: (keys: ApiKeys) => void;
  updateApiKey: (provider: ApiProviderKey, value: string) => void;
  clearApiKeys: () => void;
  setCountry: (country: CountryCode) => void;
  setStreamingServices: (services: string[]) => void;
  toggleStreamingService: (serviceId: string) => void;
  setPreferWikidataArtwork: (prefer: boolean) => void;
  setMyList: (list: SavedMovie[]) => void;
  addToMyList: (movie: Omit<SavedMovie, 'addedAt'>) => void;
  removeFromMyList: (id: string) => void;
  setPreferences: (preferences: UserPreferences) => void;
  upsertCachedActors: (actors: CachedActorInput[]) => void;
  clearCachedActors: () => void;
  resetPreferences: () => void;
  setDiscoverState: (state: Partial<DiscoverState>) => void;
  resetDiscoverState: () => void;
}

export type AppStore = AppStoreState & AppStoreActions;

export interface NumericRange {
  min?: number;
  max?: number;
}

export type FilmSortField =
  | 'releaseYear'
  | 'title'
  | 'durationMinutes'
  | 'rottenTomatoesScore'
  | 'imdbScore';
export type SortDirection = 'asc' | 'desc';

export interface DiscoveryFilters {
  genres?: string[];
  countries?: string[];
  actors?: string[];
  streamingServices?: string[];
  ageRatings?: string[];
  releaseYear?: NumericRange;
  durationMinutes?: NumericRange;
  rottenTomatoesScore?: NumericRange;
  imdbScore?: NumericRange;
  languages?: string[];
  limit?: number;
  offset?: number;
  sortBy?: FilmSortField;
  sortDirection?: SortDirection;
}

export type RatingSource = 'imdb' | 'rotten_tomatoes' | 'metacritic' | 'tmdb';

export interface MovieRating {
  source: RatingSource;
  value: string;
  normalisedScore?: number;
}

export interface CastMember {
  id: string;
  name: string;
  character?: string;
  profileUrl?: string;
  order?: number;
}

export interface TrailerVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
  embedUrl: string;
}

export type StreamingOfferType = 'flatrate' | 'rent' | 'buy' | 'free' | 'ads';

export interface StreamingOffer {
  providerId: string;
  providerName: string;
  offerType: StreamingOfferType;
  country: CountryCode;
  url?: string;
  logoUrl?: string;
  price?: number;
  currency?: string;
  quality?: string;
}

export type StreamingSourceName = 'watchmode' | 'tmdb-fallback' | 'none';

export interface StreamingAvailability {
  movieId: string;
  country: CountryCode;
  offers: StreamingOffer[];
  fetchedAt: string;
  source: StreamingSourceName;
}

export interface MovieSummary {
  id: string;
  wikidataId?: string;
  imdbId?: string;
  tmdbId?: number;
  title: string;
  releaseYear?: number;
  releaseDate?: string;
  durationMinutes?: number;
  genres: string[];
  countries: string[];
  actors: string[];
  ageRating?: string;
  posterUrl?: string;
  imdbScore?: number;
  rottenTomatoesScore?: number;
  tmdbScore?: number;
}

export interface MovieDetails extends MovieSummary {
  overview?: string;
  tagline?: string;
  backdropUrl?: string;
  director?: string;
  writers?: string[];
  cast?: CastMember[];
  ratings: MovieRating[];
  trailers: TrailerVideo[];
  streaming?: StreamingAvailability;
  awards?: string;
  boxOffice?: string;
}

export type SearchStatus = 'idle' | 'loading' | 'success' | 'empty' | 'error';

export interface DiscoverState {
  filters: DiscoveryFilters | null;
  results: MovieSummary[];
  status: SearchStatus;
  resultSource: string;
  error: ServiceError | null;
}

export type ServiceName = 'wikidata' | 'tmdb' | 'omdb' | 'justwatch';

export type ServiceErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_INPUT'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'NOT_FOUND'
  | 'PARSE_ERROR';

export interface ServiceError {
  code: ServiceErrorCode;
  message: string;
  service: ServiceName;
  status?: number;
  retryable: boolean;
}

export type ServiceResult<T> =
  | {
      ok: true;
      data: T;
      cached: boolean;
      source: string;
    }
  | {
      ok: false;
      error: ServiceError;
      fallbackData?: T;
    };
