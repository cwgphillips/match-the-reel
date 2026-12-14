import type {
  DiscoveryFilters,
  FilmSortField,
  NumericRange,
  SortDirection,
} from '../types/models';

const WIKIDATA_QID_REGEX = /^Q\d+$/;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export interface SparqlQueryOptions {
  simplified?: boolean;
}

export const isValidWikidataId = (value: string): boolean =>
  WIKIDATA_QID_REGEX.test(value.trim());

export const escapeSparqlLiteral = (value: string): string =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');

export const normaliseNumericRange = (
  range?: NumericRange
): NumericRange | undefined => {
  if (!range) {
    return undefined;
  }

  const hasMin = typeof range.min === 'number' && Number.isFinite(range.min);
  const hasMax = typeof range.max === 'number' && Number.isFinite(range.max);

  if (!hasMin && !hasMax) {
    return undefined;
  }

  if (hasMin && hasMax) {
    const min = range.min as number;
    const max = range.max as number;
    return min <= max ? { min, max } : { min: max, max: min };
  }

  return hasMin ? { min: range.min } : { max: range.max };
};

const sanitiseStringList = (values?: string[]): string[] =>
  Array.isArray(values)
    ? Array.from(
        new Set(
          values
            .map((item) => item.trim())
            .filter((item) => item.length > 0)
        )
      )
    : [];

const buildEntityOrLabelClause = (
  variableName: string,
  predicate: string,
  values: string[],
  filterIndex: number
): string[] => {
  if (values.length === 0) {
    return [];
  }

  const qids = values.filter(isValidWikidataId);
  const labels = values.filter((val) => !isValidWikidataId(val));
  const lines: string[] = [];

  if (qids.length > 0 && labels.length === 0) {
    const entityValues = qids.map((id) => `wd:${id}`).join(' ');
    lines.push(`VALUES ?${variableName} { ${entityValues} }`);
    lines.push(`?film ${predicate} ?${variableName} .`);
    return lines;
  }

  if (qids.length === 0 && labels.length > 0) {
    const labelVar = `${variableName}FilterLabel${filterIndex}`;
    const quoted = labels
      .map((label) => `"${escapeSparqlLiteral(label.toLowerCase())}"`)
      .join(', ');
    lines.push(`?film ${predicate} ?${variableName} .`);
    lines.push(
      `?${variableName} rdfs:label ?${labelVar} . FILTER(LANG(?${labelVar}) = "en" && LCASE(STR(?${labelVar})) IN (${quoted}))`
    );
    return lines;
  }

  const labelVar = `${variableName}FilterLabel${filterIndex}`;
  const qidCond = qids.map((id) => `wd:${id}`).join(', ');
  const quoted = labels
    .map((label) => `"${escapeSparqlLiteral(label.toLowerCase())}"`)
    .join(', ');
  lines.push(`?film ${predicate} ?${variableName} .`);
  lines.push(`OPTIONAL { ?${variableName} rdfs:label ?${labelVar} . FILTER(LANG(?${labelVar}) = "en") }`);
  lines.push(
    `FILTER(?${variableName} IN (${qidCond}) || (BOUND(?${labelVar}) && LCASE(STR(?${labelVar})) IN (${quoted})))`
  );
  return lines;
};

const buildAgeRatingClause = (values: string[]): string[] => {
  if (values.length === 0) {
    return [];
  }

  const qids = values.filter(isValidWikidataId);
  const labels = values.filter((val) => !isValidWikidataId(val));
  const lines: string[] = ['?film (wdt:P2629|wdt:P1657) ?ageRatingFilter .'];

  if (qids.length > 0 && labels.length === 0) {
    lines.push(`FILTER(?ageRatingFilter IN (${qids.map((id) => `wd:${id}`).join(', ')}))`);
    return lines;
  }

  const quoted = labels
    .map((label) => `"${escapeSparqlLiteral(label.toLowerCase())}"`)
    .join(', ');
  lines.push(
    'OPTIONAL { ?ageRatingFilter rdfs:label ?ageRatingFilterLabel . FILTER(LANG(?ageRatingFilterLabel) = "en") }'
  );

  if (qids.length > 0) {
    lines.push(
      `FILTER(?ageRatingFilter IN (${qids.map((id) => `wd:${id}`).join(', ')}) || (BOUND(?ageRatingFilterLabel) && LCASE(STR(?ageRatingFilterLabel)) IN (${quoted})))`
    );
  } else {
    lines.push(
      `FILTER(BOUND(?ageRatingFilterLabel) && LCASE(STR(?ageRatingFilterLabel)) IN (${quoted}))`
    );
  }

  return lines;
};

const resolveOrderByClause = (
  sortBy: FilmSortField = 'releaseYear',
  sortDirection: SortDirection = 'desc',
  simplified = false
): string => {
  const dir = sortDirection === 'asc' ? 'ASC' : 'DESC';

  if (sortBy === 'title' && !simplified) {
    return `ORDER BY ${dir}(LCASE(STR(?filmLabel)))`;
  }
  if (sortBy === 'durationMinutes') {
    return `ORDER BY ${dir}(?duration)`;
  }
  return `ORDER BY ${dir}(?releaseDate)`;
};

const formatYearStartLiteral = (year: number): string => {
  const padded = String(Math.floor(year)).padStart(4, '0');
  return `"${padded}-01-01T00:00:00Z"^^xsd:dateTime`;
};

const formatYearEndLiteral = (year: number): string => {
  const padded = String(Math.floor(year)).padStart(4, '0');
  return `"${padded}-12-31T23:59:59Z"^^xsd:dateTime`;
};

export function buildFilmDiscoveryQuery(
  filters: DiscoveryFilters = {},
  options: SparqlQueryOptions = {}
): string {
  const simplified = options.simplified ?? false;
  const limit = Math.min(
    Math.max(1, Math.floor(filters.limit ?? DEFAULT_LIMIT)),
    MAX_LIMIT
  );
  const offset = Math.max(0, Math.floor(filters.offset ?? 0));

  const genres = sanitiseStringList(filters.genres);
  const countries = sanitiseStringList(filters.countries);
  const actors = sanitiseStringList(filters.actors);
  const ageRatings = sanitiseStringList(filters.ageRatings);
  const languages = sanitiseStringList(filters.languages);

  const releaseYearRange = normaliseNumericRange(filters.releaseYear);
  const durationRange = normaliseNumericRange(filters.durationMinutes);

  const hasReleaseYearSpan = Boolean(
    releaseYearRange &&
      releaseYearRange.min !== undefined &&
      releaseYearRange.max !== undefined &&
      releaseYearRange.max - releaseYearRange.min <= 15
  );

  const hasSelectiveFilter =
    actors.length > 0 ||
    ageRatings.length > 0 ||
    languages.length > 0 ||
    durationRange !== undefined ||
    hasReleaseYearSpan ||
    (genres.length > 0 && (countries.length > 0 || releaseYearRange !== undefined)) ||
    (countries.length > 0 && releaseYearRange !== undefined);

  const useInnerOrderBy = !simplified
    ? hasSelectiveFilter || genres.length > 0 || countries.length > 0 || releaseYearRange !== undefined
    : hasSelectiveFilter;

  const includeInnerDuration =
    durationRange !== undefined ||
    (useInnerOrderBy && filters.sortBy === 'durationMinutes');

  const hasScoreFilter =
    filters.imdbScore?.min !== undefined ||
    filters.imdbScore?.max !== undefined ||
    filters.rottenTomatoesScore?.min !== undefined ||
    filters.rottenTomatoesScore?.max !== undefined;

  const hasScoreSort =
    filters.sortBy === 'imdbScore' || filters.sortBy === 'rottenTomatoesScore';

  // Increase the candidate pool if we need to filter or sort by scores locally later
  const sparqlLimit =
    hasScoreFilter || hasScoreSort ? Math.max(limit, 50) : limit;

  const innerWhere: string[] = [];

  // 1. Actors (highly restrictive)
  const actorClauses = buildEntityOrLabelClause('actorFilter', 'wdt:P161', actors, 3);
  innerWhere.push(...actorClauses);

  // 2. Release date (restrictive)
  innerWhere.push('?film wdt:P577 ?rawDate .');
  if (releaseYearRange) {
    const conditions: string[] = [];
    if (releaseYearRange.min !== undefined) {
      conditions.push(`?rawDate >= ${formatYearStartLiteral(releaseYearRange.min)}`);
    }
    if (releaseYearRange.max !== undefined) {
      conditions.push(`?rawDate <= ${formatYearEndLiteral(releaseYearRange.max)}`);
    }
    if (conditions.length > 0) {
      innerWhere.push(`FILTER(${conditions.join(' && ')})`);
    }
  }

  // 3. Type (placed after restrictive actor/date filters to reduce candidate set first)
  innerWhere.push('?film wdt:P31 wd:Q11424 .');

  // 4. Other metadata filters
  innerWhere.push(...buildEntityOrLabelClause('genreFilter', 'wdt:P136', genres, 1));
  innerWhere.push(...buildEntityOrLabelClause('countryFilter', 'wdt:P495', countries, 2));
  innerWhere.push(...buildAgeRatingClause(ageRatings));
  innerWhere.push(
    ...buildEntityOrLabelClause(
      'languageFilter',
      '(wdt:P364|wdt:P407)',
      languages,
      4
    )
  );

  if (durationRange) {
    innerWhere.push('?film wdt:P2047 ?rawDuration .');
    if (durationRange.min !== undefined) {
      innerWhere.push(`FILTER(?rawDuration >= ${Number(durationRange.min)})`);
    }
    if (durationRange.max !== undefined) {
      innerWhere.push(`FILTER(?rawDuration <= ${Number(durationRange.max)})`);
    }
  } else if (includeInnerDuration) {
    innerWhere.push('OPTIONAL { ?film wdt:P2047 ?rawDuration . }');
  }

  const innerSelectVars = [
    '?film',
    '(MIN(?rawDate) AS ?releaseDate)',
    ...(includeInnerDuration ? ['(SAMPLE(?rawDuration) AS ?duration)'] : []),
  ];

  const innerOrderDir = filters.sortDirection === 'asc' ? 'ASC' : 'DESC';
  const innerOrderBy = !useInnerOrderBy
    ? undefined
    : filters.sortBy === 'durationMinutes'
      ? `ORDER BY ${innerOrderDir}(?duration)`
      : `ORDER BY ${innerOrderDir}(?releaseDate)`;

  // Use UNION inside a single OPTIONAL so multi-valued metadata does not create a Cartesian product
  const outerUnionBranches = simplified
    ? [
        '{ ?film wdt:P345 ?imdbId . }',
        'UNION { ?film wdt:P4947 ?tmdbId . }',
        'UNION { ?film wdt:P18 ?image . }',
        'UNION { ?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?wikipediaTitle . }',
        'UNION { ?film wdt:P1476 ?nativeTitle . }',
        ...(includeInnerDuration ? [] : ['UNION { ?film wdt:P2047 ?duration . }']),
        'UNION { ?film p:P444 ?imdbStatement . ?imdbStatement ps:P444 ?imdbScoreRaw . ?imdbStatement pq:P447 wd:Q37312 . }',
        'UNION { ?film p:P444 ?rtStatement . ?rtStatement ps:P444 ?rtScoreRaw . ?rtStatement pq:P447 wd:Q105584 . }',
      ]
    : [
        '{ ?film wdt:P345 ?imdbId . }',
        'UNION { ?film wdt:P4947 ?tmdbId . }',
        'UNION { ?film wdt:P18 ?image . }',
        'UNION { ?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?wikipediaTitle . }',
        'UNION { ?film wdt:P1476 ?nativeTitle . }',
        ...(includeInnerDuration ? [] : ['UNION { ?film wdt:P2047 ?duration . }']),
        'UNION { ?film wdt:P136 ?genre . }',
        'UNION { ?film wdt:P495 ?country . }',
        'UNION { ?film wdt:P161 ?actor . }',
        'UNION { ?film (wdt:P2629|wdt:P1657) ?ageRating . }',
        'UNION { ?film p:P444 ?imdbStatement . ?imdbStatement ps:P444 ?imdbScoreRaw . ?imdbStatement pq:P447 wd:Q37312 . }',
        'UNION { ?film p:P444 ?rtStatement . ?rtStatement ps:P444 ?rtScoreRaw . ?rtStatement pq:P447 wd:Q105584 . }',
      ];

  const selectColumns = simplified
    ? '?film ?filmLabel ?releaseDate ?duration ?imdbId ?tmdbId ?image ?wikipediaTitle ?nativeTitle ?imdbScoreRaw ?rtScoreRaw'
    : '?film ?filmLabel ?releaseDate ?duration ?imdbId ?tmdbId ?image ?wikipediaTitle ?nativeTitle ?genreLabel ?countryLabel ?actorLabel ?ageRatingLabel ?imdbScoreRaw ?rtScoreRaw';

  const outerOrderBy = resolveOrderByClause(
    filters.sortBy,
    filters.sortDirection,
    simplified
  );

  return [
    'PREFIX wd: <http://www.wikidata.org/entity/>',
    'PREFIX wdt: <http://www.wikidata.org/prop/direct/>',
    'PREFIX p: <http://www.wikidata.org/prop/>',
    'PREFIX ps: <http://www.wikidata.org/prop/statement/>',
    'PREFIX pq: <http://www.wikidata.org/prop/qualifier/>',
    'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>',
    'PREFIX wikibase: <http://wikiba.se/ontology#>',
    'PREFIX bd: <http://www.bigdata.com/rdf#>',
    'PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>',
    'PREFIX schema: <http://schema.org/>',
    '',
    `SELECT ${selectColumns} WHERE {`,
    '  {',
    `    SELECT ${innerSelectVars.join(' ')} WHERE {`,
    ...innerWhere.map((line) => `      ${line}`),
    '    }',
    '    GROUP BY ?film',
    ...(innerOrderBy ? [`    ${innerOrderBy}`] : []),
    `    LIMIT ${sparqlLimit}`,
    ...(offset > 0 ? [`    OFFSET ${offset}`] : []),
    '  }',
    '  OPTIONAL {',
    ...outerUnionBranches.map((line) => `    ${line}`),
    '  }',
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en,mul". }',
    '}',
    outerOrderBy,
  ].join('\n');
}

export function buildActorSearchQuery(searchTerm: string, limit = 10): string {
  const cleanTerm = searchTerm.trim();
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 25);
  const candidateLimit = Math.min(safeLimit * 2, 30);
  const escaped = escapeSparqlLiteral(cleanTerm);

  return [
    'PREFIX wd: <http://www.wikidata.org/entity/>',
    'PREFIX wdt: <http://www.wikidata.org/prop/direct/>',
    'PREFIX wikibase: <http://wikiba.se/ontology#>',
    'PREFIX bd: <http://www.bigdata.com/rdf#>',
    'PREFIX mwapi: <https://www.mediawiki.org/ontology#API/>',
    '',
    'SELECT DISTINCT ?actor ?actorLabel WHERE {',
    '  SERVICE wikibase:mwapi {',
    '    bd:serviceParam wikibase:api "EntitySearch" ;',
    '                    wikibase:endpoint "www.wikidata.org" ;',
    `                    mwapi:search "${escaped}" ;`,
    '                    mwapi:language "en" ;',
    `                    mwapi:limit "${candidateLimit}" .`,
    '    ?actor wikibase:apiOutputItem mwapi:item .',
    '  }',
    '  ?actor wdt:P31 wd:Q5 ;',
    '         wdt:P106/wdt:P279* wd:Q33999 .',
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }',
    '}',
    `LIMIT ${safeLimit}`,
  ].join('\n');
}
