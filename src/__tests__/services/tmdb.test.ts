import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearTmdbCache,
  findTmdbMovieByImdbId,
  getTmdbMovieDetails,
  getTmdbWatchProviders,
  searchTmdbMovies,
} from '../../services/rest/tmdb';
import { useAppStore } from '../../store/useAppStore';
import type { TmdbMovieDetailsResponse } from '../../types/api';

const makeJsonResponse = (data: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => data,
  }) as unknown as Response;

const SAMPLE_TMDB_DETAILS: TmdbMovieDetailsResponse = {
  id: 27205,
  imdb_id: 'tt1375666',
  title: 'Inception',
  tagline: 'Your mind is the scene of the crime.',
  overview: 'A thief who steals corporate secrets through dream-sharing.',
  poster_path: '/poster.jpg',
  backdrop_path: '/backdrop.jpg',
  release_date: '2010-07-16',
  runtime: 148,
  vote_average: 8.36,
  vote_count: 35000,
  genres: [
    { id: 28, name: 'Action' },
    { id: 878, name: 'Science Fiction' },
  ],
  production_countries: [{ iso_3166_1: 'GB', name: 'United Kingdom' }],
  videos: {
    results: [
      {
        id: 'v2',
        iso_639_1: 'en',
        iso_3166_1: 'US',
        key: 'teaserKey',
        name: 'Teaser',
        site: 'YouTube',
        size: 1080,
        type: 'Teaser',
        official: true,
      },
      {
        id: 'v1',
        iso_639_1: 'en',
        iso_3166_1: 'US',
        key: 'officialKey',
        name: 'Official Trailer',
        site: 'YouTube',
        size: 1080,
        type: 'Trailer',
        official: true,
      },
      {
        id: 'v3',
        iso_639_1: 'en',
        iso_3166_1: 'US',
        key: 'vimeoKey',
        name: 'Vimeo Clip',
        site: 'Vimeo',
        size: 1080,
        type: 'Trailer',
        official: true,
      },
    ],
  },
  credits: {
    cast: [
      {
        id: 6193,
        name: 'Leonardo DiCaprio',
        character: 'Cobb',
        profile_path: '/leo.jpg',
        order: 0,
      },
    ],
    crew: [
      {
        id: 525,
        name: 'Christopher Nolan',
        job: 'Director',
        department: 'Directing',
      },
      {
        id: 525,
        name: 'Christopher Nolan',
        job: 'Screenplay',
        department: 'Writing',
      },
    ],
  },
  release_dates: {
    results: [
      {
        iso_3166_1: 'GB',
        release_dates: [{ certification: '12A', release_date: '2010-07-16', type: 3 }],
      },
    ],
  },
  'watch/providers': {
    results: {
      GB: {
        link: 'https://www.themoviedb.org/movie/27205/watch?locale=GB',
        flatrate: [
          {
            logo_path: '/netflix.jpg',
            provider_id: 8,
            provider_name: 'Netflix',
            display_priority: 1,
          },
        ],
      },
    },
  },
};

describe('tmdb service', () => {
  beforeEach(() => {
    clearTmdbCache();
    useAppStore.getState().clearApiKeys();
    useAppStore.getState().setCountry('GB');
    vi.restoreAllMocks();
  });

  it('returns MISSING_API_KEY without issuing a network request when unconfigured', async () => {
    const fetchMock = vi.fn();
    const result = await getTmdbMovieDetails(27205, { fetchFn: fetchMock });

    expect(result.ok).toBe(false);
    if ('error' in result) {
      expect(result.error.code).toBe('MISSING_API_KEY');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads key and region from useAppStore, normalises details, and caches responses', async () => {
    useAppStore.getState().updateApiKey('tmdb', 'tmdb-v3-key');
    useAppStore.getState().setCountry('GB');

    const fetchMock = vi.fn().mockResolvedValue(makeJsonResponse(SAMPLE_TMDB_DETAILS));

    const first = await getTmdbMovieDetails(27205, { fetchFn: fetchMock });
    const second = await getTmdbMovieDetails(27205, { fetchFn: fetchMock });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('api_key=tmdb-v3-key');
    expect(calledUrl).toContain('append_to_response=videos%2Ccredits%2Crelease_dates%2Cwatch%2Fproviders');

    if (first.ok && second.ok) {
      expect(first.cached).toBe(false);
      expect(second.cached).toBe(true);
      expect(first.data.title).toBe('Inception');
      expect(first.data.director).toBe('Christopher Nolan');
      expect(first.data.ageRating).toBe('12A');
      expect(first.data.posterUrl).toBe('https://image.tmdb.org/t/p/w500/poster.jpg');
      expect(first.data.trailers).toHaveLength(2);
      expect(first.data.trailers[0].embedUrl).toBe(
        'https://www.youtube.com/embed/officialKey'
      );
      expect(first.data.streaming?.offers[0].providerName).toBe('Netflix');
    }
  });

  it('uses Bearer authorisation header for TMDB v4 JWT tokens', async () => {
    const jwtToken = `eyJ${'a'.repeat(70)}`;
    useAppStore.getState().updateApiKey('tmdb', jwtToken);

    const fetchMock = vi.fn().mockResolvedValue(
      makeJsonResponse({
        page: 1,
        results: [
          {
            id: 603,
            title: 'The Matrix',
            poster_path: '/matrix.jpg',
            release_date: '1999-03-31',
            vote_average: 8.2,
          },
        ],
        total_pages: 1,
        total_results: 1,
      })
    );

    const result = await searchTmdbMovies('The Matrix', 1999, { fetchFn: fetchMock });
    expect(result.ok).toBe(true);
    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = requestInit.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${jwtToken}`);
    expect(fetchMock.mock.calls[0][0]).not.toContain('api_key=');
  });

  it('finds movies by IMDb ID and fetches regional watch providers', async () => {
    useAppStore.getState().updateApiKey('tmdb', 'tmdb-key');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse({
          movie_results: [
            {
              id: 27205,
              title: 'Inception',
              poster_path: '/poster.jpg',
              release_date: '2010-07-16',
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          id: 27205,
          results: {
            GB: {
              link: 'https://www.themoviedb.org/movie/27205/watch',
              rent: [
                {
                  logo_path: '/apple.jpg',
                  provider_id: 2,
                  provider_name: 'Apple TV',
                  display_priority: 2,
                },
              ],
            },
          },
        })
      );

    const found = await findTmdbMovieByImdbId('tt1375666', { fetchFn: fetchMock });
    expect(found.ok).toBe(true);
    if (found.ok) {
      expect(found.data?.tmdbId).toBe(27205);
      expect(found.data?.imdbId).toBe('tt1375666');
    }

    const providers = await getTmdbWatchProviders(27205, 'GB', { fetchFn: fetchMock });
    expect(providers.ok).toBe(true);
    if (providers.ok) {
      expect(providers.data.offers[0]).toMatchObject({
        providerName: 'Apple TV',
        offerType: 'rent',
        country: 'GB',
      });
    }
  });
});