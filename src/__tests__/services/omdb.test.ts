import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearOmdbCache,
  getOmdbMovieByImdbId,
  getOmdbMovieByTitle,
  normaliseOmdbResponse,
} from '../../services/rest/omdb';
import { useAppStore } from '../../store/useAppStore';
import type { OmdbMovieResponse } from '../../types/api';

const makeJsonResponse = (data: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => data,
  }) as unknown as Response;

describe('omdb service', () => {
  beforeEach(() => {
    clearOmdbCache();
    useAppStore.getState().clearApiKeys();
    vi.restoreAllMocks();
  });

  it('normalises OMDb responses, ratings, and strips N/A sentinel fields', () => {
    const raw: OmdbMovieResponse = {
      Response: 'True',
      Title: 'Inception',
      Year: '2010',
      Rated: '12A',
      Released: '16 Jul 2010',
      Runtime: '148 min',
      Genre: 'Action, Adventure, Sci-Fi',
      Director: 'Christopher Nolan',
      Writer: 'Christopher Nolan',
      Actors: 'Leonardo DiCaprio, Joseph Gordon-Levitt',
      Plot: 'A thief who steals corporate secrets.',
      Country: 'United States, United Kingdom',
      Awards: 'N/A',
      Poster: 'https://example.com/poster.jpg',
      Ratings: [
        { Source: 'Internet Movie Database', Value: '8.8/10' },
        { Source: 'Rotten Tomatoes', Value: '87%' },
        { Source: 'Metacritic', Value: '74/100' },
      ],
      Metascore: '74',
      imdbRating: '8.8',
      imdbID: 'tt1375666',
      BoxOffice: 'N/A',
    };

    const normalised = normaliseOmdbResponse(raw);
    expect(normalised).toMatchObject({
      id: 'tt1375666',
      imdbId: 'tt1375666',
      title: 'Inception',
      releaseYear: 2010,
      durationMinutes: 148,
      genres: ['Action', 'Adventure', 'Sci-Fi'],
      countries: ['United States', 'United Kingdom'],
      actors: ['Leonardo DiCaprio', 'Joseph Gordon-Levitt'],
      ageRating: '12A',
      imdbScore: 8.8,
      rottenTomatoesScore: 87,
    });
    expect(normalised.awards).toBeUndefined();
    expect(normalised.boxOffice).toBeUndefined();
    expect(normalised.ratings).toHaveLength(3);
  });

  it('returns MISSING_API_KEY when OMDb key is absent in useAppStore', async () => {
    const fetchMock = vi.fn();
    const result = await getOmdbMovieByImdbId('tt1375666', { fetchFn: fetchMock });

    expect(result.ok).toBe(false);
    if ('error' in result) {
      expect(result.error.code).toBe('MISSING_API_KEY');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps OMDb HTTP 200 error envelopes to typed ServiceError codes', async () => {
    useAppStore.getState().updateApiKey('omdb', 'omdb-key');

    const fetchMock = vi.fn().mockResolvedValue(
      makeJsonResponse({
        Response: 'False',
        Error: 'Movie not found!',
      })
    );

    const result = await getOmdbMovieByTitle('NonExistentFilm12345', 2024, {
      fetchFn: fetchMock,
    });

    expect(result.ok).toBe(false);
    if ('error' in result) {
      expect(result.error.code).toBe('NOT_FOUND');
      expect(result.error.message).toBe('Movie not found!');
    }
  });

  it('caches successful OMDb lookups by IMDb ID', async () => {
    useAppStore.getState().updateApiKey('omdb', 'omdb-key');

    const fetchMock = vi.fn().mockResolvedValue(
      makeJsonResponse({
        Response: 'True',
        Title: 'Dune',
        Year: '2021',
        Runtime: '155 min',
        imdbRating: '8.0',
        imdbID: 'tt1160419',
        Ratings: [{ Source: 'Rotten Tomatoes', Value: '83%' }],
      })
    );

    const first = await getOmdbMovieByImdbId('tt1160419', { fetchFn: fetchMock });
    const second = await getOmdbMovieByImdbId('tt1160419', { fetchFn: fetchMock });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    if (first.ok && second.ok) {
      expect(first.cached).toBe(false);
      expect(second.cached).toBe(true);
      expect(second.data.rottenTomatoesScore).toBe(83);
    }
  });
});