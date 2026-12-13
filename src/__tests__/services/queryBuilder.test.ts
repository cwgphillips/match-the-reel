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

    expect(query).toContain('?film wdt:P31 wd:Q11424 .');
    expect(query).toContain('VALUES ?countryFilter { wd:Q145 }');
    expect(query).toContain('VALUES ?actorFilter { wd:Q38111 }');
    expect(query).toContain('?genreFilter IN (wd:Q130232)');
    expect(query).toContain('"comedy"');
    expect(query).toContain('?film (wdt:P2629|wdt:P1657) ?ageRatingFilter .');
    expect(query).toContain('"15"');
    expect(query).toContain('?rawDate >= "1995-01-01T00:00:00Z"^^xsd:dateTime');
    expect(query).toContain('?rawDate <= "2022-12-31T23:59:59Z"^^xsd:dateTime');
    expect(query).toContain('?film wdt:P2047 ?rawDuration .');
    expect(query).toContain('FILTER(?rawDuration >= 90)');
    expect(query).toContain('GROUP BY ?film');
    expect(query).toContain('LIMIT 25');
    expect(query).toContain('OFFSET 50');
    expect(query).toContain('ORDER BY DESC(?releaseDate)');
  });

  it('supports simplified query mode without heavy optional joins or unindexed inner sorts', () => {
    const query = buildFilmDiscoveryQuery(
      { releaseYear: { max: 1980 } },
      { simplified: true }
    );

    expect(query).toContain('?rawDate <= "1980-12-31T23:59:59Z"^^xsd:dateTime');
    expect(query).toContain('GROUP BY ?film');
    expect(query).not.toContain('UNION { ?film wdt:P136 ?genre . }');
    expect(query).not.toContain('?genreLabel');
  });

  it('builds EntitySearch-backed actor lookup queries', () => {
    const query = buildActorSearchQuery('Florence "Flo" Pugh', 10);

    expect(query).toContain('wikibase:api "EntitySearch"');
    expect(query).toContain('wd:Q33999');
    expect(query).toContain('Florence \\"Flo\\" Pugh');
    expect(query).toContain('mwapi:limit "20"');
    expect(query).toContain('LIMIT 10');
  });

  it('optimises filter order: restrictive filters (actors, date) should appear before type (P31)', () => {
    const query = buildFilmDiscoveryQuery({
      actors: ['Q38111'],
      releaseYear: { min: 2010, max: 2027 },
      languages: ['Q1860'],
    });

    const lines = query.split('\n').map((l) => l.trim());
    const actorIdx = lines.findIndex((l) => l.includes('VALUES ?actorFilter { wd:Q38111 }'));
    const dateIdx = lines.findIndex((l) => l.includes('?film wdt:P577 ?rawDate .'));
    const typeIdx = lines.findIndex((l) => l.includes('?film wdt:P31 wd:Q11424 .'));
    const langIdx = lines.findIndex((l) => l.includes('languageFilter'));

    expect(actorIdx).toBeLessThan(typeIdx);
    expect(dateIdx).toBeLessThan(typeIdx);
    expect(typeIdx).toBeLessThan(langIdx);
  });
});
