import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearJustWatchCache,
  filterOffersByUserServices,
  getStreamingAvailability,
  normaliseWatchmodeSources,
} from '../../services/rest/justwatch';
import { clearTmdbCache } from '../../services/rest/tmdb';
import { useAppStore } from '../../store/useAppStore';

const makeJsonResponse = (data: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => data,
  }) as unknown as Response;

describe('justwatch service', () => {
  beforeEach(() => {
    clearJustWatchCache();
    clearTmdbCache();
    useAppStore.getState().clearApiKeys();
    useAppStore.getState().resetPreferences();
    vi.restoreAllMocks();
  });

  it('normalises Watchmode sources, filters by region, and deduplicates quality tiers', () => {
    const availability = normaliseWatchmodeSources('Q25188', 'GB', [
      {
        source_id: 203,
        name: 'Netflix',
        type: 'sub',
        region: 'GB',
        web_url: 'https://www.netflix.com/title/70131314',
        format: 'HD',
      },
      {
        source_id: 203,
        name: 'Netflix',
        type: 'sub',
        region: 'GB',
        web_url: 'https://www.netflix.com/title/70131314',
        format: '4K',
      },
      {
        source_id: 349,
        name: 'Amazon Prime Video',
        type: 'rent',
        region: 'GB',
        price: 4.99,
        format: '4K',
      },
      {
        source_id: 349,
        name: 'Amazon Prime Video',
        type: 'rent',
        region: 'GB',
        price: 3.49,
        format: 'HD',
      },
      {
        source_id: 12,
        name: 'Hulu',
        type: 'sub',
        region: 'US',
      },
    ]);

    expect(availability.source).toBe('watchmode');
    expect(availability.offers).toHaveLength(2);
    expect(availability.offers[0]).toMatchObject({
      providerName: 'Netflix',
      offerType: 'flatrate',
      country: 'GB',
    });
    expect(availability.offers[1]).toMatchObject({
      providerName: 'Amazon Prime Video',
      offerType: 'rent',
      price: 3.49,
    });
  });

  it('returns MISSING_API_KEY when both JustWatch and TMDB fallback are unavailable', async () => {
    const fetchMock = vi.fn();
    const result = await getStreamingAvailability(
      { movieId: 'Q25188', imdbId: 'tt1375666' },
      { fetchFn: fetchMock }
    );

    expect(result.ok).toBe(false);
    if ('error' in result) {
      expect(result.error.code).toBe('MISSING_API_KEY');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches Watchmode streaming offers using store API key and country, then caches', async () => {
    useAppStore.getState().updateApiKey('justWatch', 'wm-key');
    useAppStore.getState().setCountry('GB');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse({
          title_results: [{ id: 1380876, name: 'Inception', type: 'movie' }],
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse([
          {
            source_id: 203,
            name: 'Netflix',
            type: 'sub',
            region: 'GB',
            web_url: 'https://www.netflix.com/title/70131314',
          },
          {
            source_id: 387,
            name: 'BBC iPlayer',
            type: 'free',
            region: 'GB',
          },
        ])
      );

    const first = await getStreamingAvailability(
      { movieId: 'Q25188', imdbId: 'tt1375666' },
      { fetchFn: fetchMock }
    );
    const second = await getStreamingAvailability(
      { movieId: 'Q25188', imdbId: 'tt1375666' },
      { fetchFn: fetchMock }
    );

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    if (first.ok && second.ok) {
      expect(first.cached).toBe(false);
      expect(second.cached).toBe(true);
      expect(first.data.offers).toHaveLength(2);
    }
  });

  it('falls back to TMDB watch providers when Watchmode key is missing or Watchmode fails', async () => {
    useAppStore.getState().updateApiKey('tmdb', 'tmdb-key');
    useAppStore.getState().setCountry('GB');

    const fetchMock = vi.fn().mockResolvedValue(
      makeJsonResponse({
        id: 27205,
        results: {
          GB: {
            link: 'https://www.themoviedb.org/movie/27205/watch',
            flatrate: [
              {
                logo_path: '/disney.jpg',
                provider_id: 337,
                provider_name: 'Disney Plus',
                display_priority: 1,
              },
            ],
          },
        },
      })
    );

    const result = await getStreamingAvailability(
      { movieId: 'Q25188', tmdbId: 27205 },
      { fetchFn: fetchMock }
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe('tmdb-fallback');
      expect(result.data.source).toBe('tmdb-fallback');
      expect(result.data.movieId).toBe('Q25188');
      expect(result.data.offers[0].providerName).toBe('Disney Plus');
    }
  });

  it('filters offers against the user streaming preferences in useAppStore', () => {
    useAppStore.getState().setStreamingServices(['netflix', 'bbc_iplayer']);

    const availability = normaliseWatchmodeSources('Q25188', 'GB', [
      { source_id: 203, name: 'Netflix', type: 'sub', region: 'GB' },
      { source_id: 387, name: 'BBC iPlayer', type: 'free', region: 'GB' },
      { source_id: 337, name: 'Disney+', type: 'sub', region: 'GB' },
    ]);

    const filtered = filterOffersByUserServices(availability);
    expect(filtered.map((offer) => offer.providerName)).toEqual([
      'Netflix',
      'BBC iPlayer',
    ]);
  });
});