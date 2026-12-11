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
  CountryCode,
  SavedMovie,
  UserPreferences,
} from '../types/models';
import { DEFAULT_COUNTRY } from '../utils/constants';

export const APP_STORAGE_KEY = 'lets-watch-storage';

export const DEFAULT_API_KEYS: ApiKeys = {
  tmdb: '',
  omdb: '',
  justWatch: '',
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  country: DEFAULT_COUNTRY,
  streamingServices: [],
};

export const createInitialState = (): AppStoreState => ({
  apiKeys: { ...DEFAULT_API_KEYS },
  preferences: {
    country: DEFAULT_PREFERENCES.country,
    streamingServices: [...DEFAULT_PREFERENCES.streamingServices],
  },
  myList: [],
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
            (item): item is string => typeof item === 'string' && item.trim().length > 0
          )
        )
      )
    : [],
});

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
      ...createInitialState(),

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
                ? state.preferences.streamingServices.filter((id) => id !== serviceId)
                : [...state.preferences.streamingServices, serviceId],
            },
          };
        }),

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

      resetPreferences: () =>
        set({
          preferences: {
            country: DEFAULT_PREFERENCES.country,
            streamingServices: [...DEFAULT_PREFERENCES.streamingServices],
          },
        }),
    }),
    {
      name: APP_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state): AppStoreState => ({
        apiKeys: state.apiKeys,
        preferences: state.preferences,
        myList: state.myList,
      }),
      migrate: (persistedState: unknown): AppStoreState => {
        if (!persistedState || typeof persistedState !== 'object') {
          return createInitialState();
        }
        const record = persistedState as Partial<AppStoreState>;
        return {
          apiKeys: sanitiseApiKeys(record.apiKeys),
          preferences: sanitisePreferences(record.preferences),
          myList: Array.isArray(record.myList) ? record.myList : [],
        };
      },
    }
  )
);