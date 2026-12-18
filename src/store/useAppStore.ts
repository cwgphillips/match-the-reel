import { create } from 'zustand';
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from 'zustand/middleware';
import type {
  ApiKeys,
  ApiProviderKey,
  AppStore,
  AppStoreState,
  CachedActor,
  CachedActorInput,
  CountryCode,
  SavedMovie,
  UserPreferences,
} from '../types/models';
import { DEFAULT_COUNTRY } from '../utils/constants';

export const APP_STORAGE_KEY = 'match-the-reel-storage';
export const MAX_CACHED_ACTORS = 250;

export const DEFAULT_API_KEYS: ApiKeys = {
  tmdb: '',
  omdb: '',
  justWatch: '',
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  country: DEFAULT_COUNTRY,
  streamingServices: [],
  preferWikidataArtwork: true,
};

export const createInitialState = (): AppStoreState => ({
  user: null,
  isAuthLoading: true,
  apiKeys: { ...DEFAULT_API_KEYS },
  preferences: {
    country: DEFAULT_PREFERENCES.country,
    streamingServices: [...DEFAULT_PREFERENCES.streamingServices],
    preferWikidataArtwork: DEFAULT_PREFERENCES.preferWikidataArtwork,
  },
  myList: [],
  cachedActors: [],
  discoverState: {
    filters: null,
    results: [],
    status: 'idle',
    resultSource: '',
    error: null,
  },
});

const memoryFallbackStorage = new Map<string, string>();

const safeLocalStorage: StateStorage = {
  getItem: (name: string): string | null => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(name);
      }
    } catch {
      // Fallback to in-memory storage if browser storage is blocked
    }
    return memoryFallbackStorage.get(name) ?? null;
  },
  setItem: (name: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(name, value);
        return;
      }
    } catch {
      // Fallback to in-memory storage if browser storage is blocked or full
    }
    memoryFallbackStorage.set(name, value);
  },
  removeItem: (name: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(name);
        return;
      }
    } catch {
      // Fallback to in-memory storage
    }
    memoryFallbackStorage.delete(name);
  },
};

const sanitiseApiKeys = (keys: Partial<ApiKeys> | undefined): ApiKeys => ({
  tmdb: typeof keys?.tmdb === 'string' ? keys.tmdb.trim() : '',
  omdb: typeof keys?.omdb === 'string' ? keys.omdb.trim() : '',
  justWatch: typeof keys?.justWatch === 'string' ? keys.justWatch.trim() : '',
});

const sanitisePreferences = (
  preferences: Partial<UserPreferences> | undefined
): UserPreferences => ({
  country: preferences?.country ?? DEFAULT_COUNTRY,
  streamingServices: Array.isArray(preferences?.streamingServices)
    ? Array.from(
        new Set(
          preferences.streamingServices.filter(
            (item): item is string =>
              typeof item === 'string' && item.trim().length > 0
          )
        )
      )
    : [],
  preferWikidataArtwork:
    typeof preferences?.preferWikidataArtwork === 'boolean'
      ? preferences.preferWikidataArtwork
      : DEFAULT_PREFERENCES.preferWikidataArtwork,
});

const normaliseActorName = (name: string): string =>
  name.trim().replace(/\s+/g, ' ').toLowerCase();

const mergeCachedActors = (
  existing: CachedActor[],
  incoming: CachedActorInput[]
): CachedActor[] => {
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return existing;
  }

  const now = new Date().toISOString();
  const next = existing.map((item) => ({ ...item }));

  for (const raw of incoming) {
    const cleanName = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ') : '';
    if (!cleanName) {
      continue;
    }

    const cleanWikidataId = raw.wikidataId?.trim() || undefined;
    const cleanTmdbId =
      typeof raw.tmdbId === 'number' && Number.isInteger(raw.tmdbId) && raw.tmdbId > 0
        ? raw.tmdbId
        : undefined;
    const normName = normaliseActorName(cleanName);

    const existingIndex = next.findIndex((item) => {
      if (cleanWikidataId && item.wikidataId === cleanWikidataId) {
        return true;
      }
      if (cleanTmdbId !== undefined && item.tmdbId === cleanTmdbId) {
        return true;
      }
      return normaliseActorName(item.name) === normName;
    });

    if (existingIndex >= 0) {
      const current = next[existingIndex];
      const wikidataId = cleanWikidataId ?? current.wikidataId;
      const tmdbId = cleanTmdbId ?? current.tmdbId;
      const resolvedId = wikidataId ?? raw.id?.trim() ?? current.id;
      const resolvedSource =
        current.source === 'wikidata' || raw.source === 'wikidata'
          ? 'wikidata'
          : current.source === 'tmdb' || raw.source === 'tmdb'
            ? 'tmdb'
            : raw.source;

      const updated: CachedActor = {
        id: resolvedId,
        name: cleanName,
        wikidataId,
        tmdbId,
        source: resolvedSource,
        lastUsedAt: now,
      };
      next.splice(existingIndex, 1);
      next.unshift(updated);
    } else {
      const resolvedId =
        cleanWikidataId ??
        raw.id?.trim() ??
        (cleanTmdbId !== undefined ? `tmdb:${cleanTmdbId}` : `name:${normName}`);
      next.unshift({
        id: resolvedId,
        name: cleanName,
        wikidataId: cleanWikidataId,
        tmdbId: cleanTmdbId,
        source: raw.source,
        lastUsedAt: now,
      });
    }
  }

  return next.slice(0, MAX_CACHED_ACTORS);
};

const sanitiseCachedActors = (actors: unknown): CachedActor[] => {
  if (!Array.isArray(actors)) {
    return [];
  }
  return actors
    .filter((item): item is CachedActor => {
      if (!item || typeof item !== 'object') {
        return false;
      }
      const record = item as Partial<CachedActor>;
      return (
        typeof record.id === 'string' &&
        record.id.trim().length > 0 &&
        typeof record.name === 'string' &&
        record.name.trim().length > 0
      );
    })
    .slice(0, MAX_CACHED_ACTORS);
};

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
      ...createInitialState(),

      setUser: (user) => set({ user }),

      setAuthLoading: (loading) => set({ isAuthLoading: loading }),

      setApiKeys: (keys: ApiKeys) =>
        set({
          apiKeys: sanitiseApiKeys(keys),
        }),

      updateApiKey: (provider: ApiProviderKey, value: string) =>
        set((state) => ({
          apiKeys: {
            ...state.apiKeys,
            [provider]: value.trim(),
          },
        })),

      clearApiKeys: () =>
        set({
          apiKeys: { ...DEFAULT_API_KEYS },
        }),

      setCountry: (country: CountryCode) =>
        set((state) => ({
          preferences: {
            ...state.preferences,
            country,
          },
        })),

      setStreamingServices: (services: string[]) =>
        set((state) => ({
          preferences: {
            ...state.preferences,
            streamingServices: Array.from(new Set(services)),
          },
        })),

      toggleStreamingService: (serviceId: string) =>
        set((state) => {
          const exists = state.preferences.streamingServices.includes(serviceId);
          return {
            preferences: {
              ...state.preferences,
              streamingServices: exists
                ? state.preferences.streamingServices.filter(
                    (id) => id !== serviceId
                  )
                : [...state.preferences.streamingServices, serviceId],
            },
          };
        }),

      setPreferWikidataArtwork: (prefer: boolean) =>
        set((state) => ({
          preferences: {
            ...state.preferences,
            preferWikidataArtwork: prefer,
          },
        })),

      setMyList: (list) => set({ myList: list }),

      addToMyList: (movie: Omit<SavedMovie, 'addedAt'>) =>
        set((state) => {
          if (state.myList.some((item) => item.id === movie.id)) {
            return state;
          }
          const savedMovie: SavedMovie = {
            ...movie,
            addedAt: new Date().toISOString(),
          };
          return {
            myList: [savedMovie, ...state.myList],
          };
        }),

      removeFromMyList: (id: string) =>
        set((state) => ({
          myList: state.myList.filter((item) => item.id !== id),
        })),

      setPreferences: (preferences) => set({ preferences }),

      upsertCachedActors: (actors: CachedActorInput[]) =>
        set((state) => ({
          cachedActors: mergeCachedActors(state.cachedActors, actors),
        })),

      clearCachedActors: () =>
        set({
          cachedActors: [],
        }),

      resetPreferences: () =>
        set({
          preferences: {
            country: DEFAULT_PREFERENCES.country,
            streamingServices: [...DEFAULT_PREFERENCES.streamingServices],
            preferWikidataArtwork: DEFAULT_PREFERENCES.preferWikidataArtwork,
          },
        }),

      setDiscoverState: (updates) =>
        set((state) => ({
          discoverState: { ...state.discoverState, ...updates },
        })),

      resetDiscoverState: () =>
        set((state) => ({
          discoverState: {
            filters: null,
            results: [],
            status: 'idle',
            resultSource: '',
            error: null,
          },
        })),
    }),
    {
      name: APP_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state): Partial<AppStoreState> => ({
        apiKeys: state.apiKeys,
        preferences: state.preferences,
        myList: state.myList,
        cachedActors: state.cachedActors,
        // user, isAuthLoading, and discoverState are intentionally omitted from persistence
      }),
      migrate: (persistedState: unknown): AppStoreState => {
        const initialState = createInitialState();
        if (!persistedState || typeof persistedState !== 'object') {
          return initialState;
        }
        const record = persistedState as Partial<AppStoreState>;
        return {
          user: initialState.user,
          isAuthLoading: initialState.isAuthLoading,
          apiKeys: sanitiseApiKeys(record.apiKeys),
          preferences: sanitisePreferences(record.preferences),
          myList: Array.isArray(record.myList) ? record.myList : [],
          cachedActors: sanitiseCachedActors(record.cachedActors),
          discoverState: initialState.discoverState,
        };
      },
    }
  )
);
