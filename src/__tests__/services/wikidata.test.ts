import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearWikidataCache,
  discoverFilms,
  extractWikidataId,
  normaliseWikidataBindings,
  searchActors,
} from '../../services/sparql/wikidata';
import type { SparqlJsonResponse, WikidataFilmBinding } from '../../types/api';

const makeJsonResponse = (data: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => data,
  }) as unknown as Response;

describe('wikidata service', () => {
  beforeEach(() => {
    clearWikidataCache();
    vi.restoreAllMocks();
  });

  it('extracts QIDs cleanly from Wikidata entity URIs', () => {
    expect(extractWikidataId('http://www.wikidata.org/entity/Q172241')).toBe('Q172241');
    expect(extractWikidataId('Q42')).toBe('Q42');
    expect(extractWikidataId('invalid')).toBeUndefined();
  });

  it('normalises and deduplicates multi-row Wikidata film bindings', () => {
    const raw: SparqlJsonResponse<WikidataFilmBinding> = {
      head: { vars: ['film', 'filmLabel'] },
      results: {
        bindings: [
          {
            film: { type: 'uri', value: 'http://www.wikidata.org/entity/Q25188' },
            filmLabel: { type: 'literal', value: 'Inception' },
            releaseDate: { type: 'literal', value: '2010-07-16T00:00:00Z' },
            duration: { type: 'literal', value: '148' },
            imdbId: { type: 'literal', value: 'tt1375666' },
            tmdbId: { type: 'literal', value: '27205' },
            genreLabel: { type: 'literal', value: 'Science fiction' },
            countryLabel: { type: 'literal', value: 'United Kingdom' },
            actorLabel: { type: 'literal', value: 'Leonardo DiCaprio' },
            ageRatingLabel: { type: 'literal', value: '12A' },
          },
          {
            film: { type: 'uri', value: 'http://www.wikidata.org/entity/Q25188' },
            filmLabel: { type: 'literal', value: 'Inception' },
            releaseDate: { type: 'literal', value: '2010-07-16T00:00:00Z' },
            genreLabel: { type: 'literal', value: 'Action' },
            countryLabel: { type: 'literal', value: 'United States' },
            actorLabel: { type: 'literal', value: 'Tom Hardy' },
          },
        ],
      },
    };

    const movies = normaliseWikidataBindings(raw);
    expect(movies).toHaveLength(1);
    expect(movies[0]).toEqual({
      id: 'Q25188',
      wikidataId: 'Q25188',
      imdbId: 'tt1375666',
      tmdbId: 27205,
      title: 'Inception',
      releaseYear: 2010,
      releaseDate: '2010-07-16',
      durationMinutes: 148,
      genres: ['Science fiction', 'Action'],
      countries: ['United Kingdom', 'United States'],
      actors: ['Leonardo DiCaprio', 'Tom Hardy'],
      ageRating: '12A',
    });
  });

  it('caches discovery responses across identical filter calls', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      makeJsonResponse({
        head: { vars: ['film'] },
        results: {
          bindings: [
            {
              film: { type: 'uri', value: 'http://www.wikidata.org/entity/Q47703' },
              filmLabel: { type: 'literal', value: 'The Godfather' },
              releaseDate: { type: 'literal', value: '1972-03-24T00:00:00Z' },
            },
          ],
        },
      })
    );

    const first = await discoverFilms(
      { genres: ['Drama'] },
      { fetchFn: fetchMock, maxRetries: 0 }
    );
    const second = await discoverFilms(
      { genres: ['Drama'] },
      { fetchFn: fetchMock, maxRetries: 0 }
    );

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.cached).toBe(false);
      expect(second.cached).toBe(true);
      expect(second.data[0].title).toBe('The Godfather');
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to simplified query when the full query times out', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeJsonResponse({}, 504))
      .mockResolvedValueOnce(
        makeJsonResponse({
          head: { vars: ['film'] },
          results: {
            bindings: [
              {
                film: { type: 'uri', value: 'http://www.wikidata.org/entity/Q172241' },
                filmLabel: { type: 'literal', value: 'Dune' },
                releaseDate: { type: 'literal', value: '2021-10-21T00:00:00Z' },
              },
            ],
          },
        })
      );

    const result = await discoverFilms(
      { releaseYear: { min: 2020 } },
      { fetchFn: fetchMock, maxRetries: 0 }
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe('wikidata-simplified');
      expect(result.data[0].title).toBe('Dune');
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('validates short actor search terms and deduplicates actor results', async () => {
    const shortResult = await searchActors('a');
    expect(shortResult.ok).toBe(false);
    if ('error' in shortResult) {
      expect(shortResult.error.code).toBe('INVALID_INPUT');
    }

    const fetchMock = vi.fn().mockResolvedValue(
      makeJsonResponse({
        head: { vars: ['actor', 'actorLabel'] },
        results: {
          bindings: [
            {
              actor: { type: 'uri', value: 'http://www.wikidata.org/entity/Q38111' },
              actorLabel: { type: 'literal', value: 'Leonardo DiCaprio' },
            },
            {
              actor: { type: 'uri', value: 'http://www.wikidata.org/entity/Q38111' },
              actorLabel: { type: 'literal', value: 'Leonardo DiCaprio' },
            },
          ],
        },
      })
    );

    const result = await searchActors('Leonardo', 10, { fetchFn: fetchMock });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual([
        { id: 'Q38111', name: 'Leonardo DiCaprio' },
      ]);
    }
  });
});