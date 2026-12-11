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

export interface UserPreferences {
  country: CountryCode;
  streamingServices: string[];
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

export interface AppStoreState {
  apiKeys: ApiKeys;
  preferences: UserPreferences;
  myList: SavedMovie[];
}

export interface AppStoreActions {
  setApiKeys: (keys: ApiKeys) => void;
  updateApiKey: (provider: ApiProviderKey, value: string) => void;
  clearApiKeys: () => void;
  setCountry: (country: CountryCode) => void;
  setStreamingServices: (services: string[]) => void;
  toggleStreamingService: (serviceId: string) => void;
  addToMyList: (movie: Omit<SavedMovie, 'addedAt'>) => void;
  removeFromMyList: (id: string) => void;
  resetPreferences: () => void;
}

export type AppStore = AppStoreState & AppStoreActions;