import { beforeEach, describe, expect, it } from 'vitest';
import {
  APP_STORAGE_KEY,
  createInitialState,
  useAppStore,
} from '../../store/useAppStore';

describe('useAppStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.setState(createInitialState());
  });

  it('initialises with default GB country, empty API keys, and empty lists', () => {
    const state = useAppStore.getState();

    expect(state.apiKeys).toEqual({
      tmdb: '',
      omdb: '',
      justWatch: '',
    });
    expect(state.preferences).toEqual({
      country: 'GB',
      streamingServices: [],
      preferWikidataArtwork: true,
    });
    expect(state.myList).toEqual([]);
    expect(state.cachedActors).toEqual([]);
  });

  it('trims and persists API keys to localStorage', () => {
    useAppStore.getState().setApiKeys({
      tmdb: '  tmdb-secret-123  ',
      omdb: ' omdb-key ',
      justWatch: '  jw-token ',
    });

    const state = useAppStore.getState();
    expect(state.apiKeys).toEqual({
      tmdb: 'tmdb-secret-123',
      omdb: 'omdb-key',
      justWatch: 'jw-token',
    });

    const rawPersisted = window.localStorage.getItem(APP_STORAGE_KEY);
    expect(rawPersisted).not.toBeNull();
    const parsed = JSON.parse(rawPersisted as string);
    expect(parsed.state.apiKeys).toEqual({
      tmdb: 'tmdb-secret-123',
      omdb: 'omdb-key',
      justWatch: 'jw-token',
    });
  });

  it('updates individual API keys and clears them cleanly', () => {
    useAppStore.getState().updateApiKey('tmdb', '  abc123  ');
    expect(useAppStore.getState().apiKeys.tmdb).toBe('abc123');

    useAppStore.getState().clearApiKeys();
    expect(useAppStore.getState().apiKeys).toEqual({
      tmdb: '',
      omdb: '',
      justWatch: '',
    });
  });

  it('updates country and deduplicates streaming services', () => {
    useAppStore.getState().setCountry('US');
    useAppStore
      .getState()
      .setStreamingServices(['netflix', 'bbc_iplayer', 'netflix']);

    expect(useAppStore.getState().preferences).toEqual({
      country: 'US',
      streamingServices: ['netflix', 'bbc_iplayer'],
      preferWikidataArtwork: true,
    });

    useAppStore.getState().toggleStreamingService('bbc_iplayer');
    useAppStore.getState().toggleStreamingService('mubi');

    expect(useAppStore.getState().preferences.streamingServices).toEqual([
      'netflix',
      'mubi',
    ]);

    useAppStore.getState().resetPreferences();
    expect(useAppStore.getState().preferences).toEqual({
      country: 'GB',
      streamingServices: [],
      preferWikidataArtwork: true,
    });
  });

  it('adds and removes movies from My List without duplicates', () => {
    useAppStore.getState().addToMyList({
      id: 'Q123',
      title: 'Brief Encounter',
      releaseYear: 1945,
    });
    useAppStore.getState().addToMyList({
      id: 'Q123',
      title: 'Brief Encounter',
      releaseYear: 1945,
    });

    expect(useAppStore.getState().myList).toHaveLength(1);
    expect(useAppStore.getState().myList[0]?.title).toBe('Brief Encounter');

    useAppStore.getState().removeFromMyList('Q123');
    expect(useAppStore.getState().myList).toHaveLength(0);
  });

  it('rehydrates state cleanly from persisted localStorage', async () => {
    window.localStorage.setItem(
      APP_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        state: {
          apiKeys: {
            tmdb: 'rehydrated-tmdb',
            omdb: 'rehydrated-omdb',
            justWatch: '',
          },
          preferences: {
            country: 'IE',
            streamingServices: ['netflix', 'mubi'],
          },
          myList: [],
        },
      })
    );

    await useAppStore.persist.rehydrate();

    const state = useAppStore.getState();
    expect(state.apiKeys.tmdb).toBe('rehydrated-tmdb');
    expect(state.preferences.country).toBe('IE');
    expect(state.preferences.streamingServices).toEqual(['netflix', 'mubi']);
    expect(state.cachedActors).toEqual([]);
  });

  it('caches actors, deduplicates by wikidataId or name, and upgrades history entries', () => {
    useAppStore.getState().upsertCachedActors([
      { name: 'Celia Johnson', source: 'film-result' },
      { name: 'Trevor Howard', source: 'film-result' },
    ]);

    expect(useAppStore.getState().cachedActors).toHaveLength(2);

    // Upgrade Celia Johnson with Wikidata Q-ID and verify deduplication
    useAppStore.getState().upsertCachedActors([
      {
        id: 'Q234567',
        wikidataId: 'Q234567',
        name: 'celia  johnson',
        source: 'wikidata',
      },
    ]);

    const actors = useAppStore.getState().cachedActors;
    expect(actors).toHaveLength(2);
    expect(actors[0]?.wikidataId).toBe('Q234567');
    expect(actors[0]?.source).toBe('wikidata');

    useAppStore.getState().clearCachedActors();
    expect(useAppStore.getState().cachedActors).toEqual([]);
  });
});
