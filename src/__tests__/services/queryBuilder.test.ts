import { describe, expect, it } from 'vitest';
import {
  buildActorSearchQuery,
  buildFilmDiscoveryQuery,
  escapeSparqlLiteral,
  isValidWikidataId,
  normaliseNumericRange,
} from '../../utils/queryBuilder';

describe('queryBuilder', () => {
  it('validates Wikidata QIDs strictly', () => {
    expect(isValidWikidataId('Q12345')).toBe(true);
    expect(isValidWikidataId(' Q42 ')).toBe(true);
    expect(isValidWikidataId('tt1234567')).toBe(false);
    expect(isValidWikidataId('Q123; DROP')).toBe(false);
    expect(isValidWikidataId('')).toBe(false);
  });

  it('escapes SPARQL string literals safely', () => {
    expect(escapeSparqlLiteral('O"Brien \\ Test\nLine')).toBe(
      'O\\"Brien \\\\ Test\\nLine'
    );
  });

  it('normalises open-ended, bounded, and inverted numeric ranges', () => {
    expect(normaliseNumericRange(undefined)).toBeUndefined();
    expect(normaliseNumericRange({})).toBeUndefined();
    expect(normaliseNumericRange({ min: Number.NaN })).toBeUndefined();
    expect(normaliseNumericRange({ min: 1990 })).toEqual({ min: 1990 });
    expect(normaliseNumericRange({ max: 2024 })).toEqual({ max: 2024 });
    expect(normaliseNumericRange({ min: 2020, max: 2000 })).toEqual({
      min: 2000,
      max: 2020,
    });
  });

  it('builds a subquery-scoped SPARQL discovery query for QID and label filters', () => {
    const query = buildFilmDiscoveryQuery({
      genres: ['Q130232', 'Comedy'],
      countries: ['Q145'],
      actors: ['Q38111'],
      ageRatings: ['15'],
      releaseYear: { min: 1995, max: 2022 },
      durationMinutes: { min: 90 },
      limit: 25,
      offset: 50,
      sortBy: 'releaseYear',
      sortDirection: 'desc',
    });

    expect(query).toContain('?film wdt:P31/wdt:P279* wd:Q11424 .');
    expect(query).toContain('VALUES ?countryFilter { wd:Q145 }');
    expect(query).toContain('VALUES ?actorFilter { wd:Q38111 }');
    expect(query).toContain('?genreFilter IN (wd:Q130232)');
    expect(query).toContain('"comedy"');
    expect(query).toContain('?film (wdt:P2629|wdt:P1657) ?ageRatingFilter .');
    expect(query).toContain('"15"');
    expect(query).toContain('FILTER(YEAR(?releaseDate) >= 1995)');
    expect(query).toContain('FILTER(YEAR(?releaseDate) <= 2022)');
    expect(query).toContain('?film wdt:P2047 ?duration .');
    expect(query).toContain('FILTER(?duration >= 90)');
    expect(query).toContain('LIMIT 25');
    expect(query).toContain('OFFSET 50');
    expect(query).toContain('ORDER BY DESC(?releaseDate)');
  });

  it('supports simplified query mode without heavy optional joins', () => {
    const query = buildFilmDiscoveryQuery(
      { releaseYear: { max: 1980 } },
      { simplified: true }
    );

    expect(query).toContain('FILTER(YEAR(?releaseDate) <= 1980)');
    expect(query).not.toContain('OPTIONAL { ?film wdt:P136 ?genre . }');
    expect(query).not.toContain('?genreLabel');
  });

  it('builds safe actor lookup queries', () => {
    const query = buildActorSearchQuery('Florence "Flo" Pugh', 10);

    expect(query).toContain('wd:Q33999');
    expect(query).toContain('florence \\"flo\\" pugh');
    expect(query).toContain('LIMIT 10');
  });
});