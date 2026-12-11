import type {
  DiscoveryFilters,
  FilmSortField,
  NumericRange,
  SortDirection,
} from '../types/models';

const WIKIDATA_QID_REGEX = /^Q\d+$/;
const DEFAULT_LIMIT = 40;
const MAX_LIMIT = 200;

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

  const releaseYearRange = normaliseNumericRange(filters.releaseYear);
  const durationRange = normaliseNumericRange(filters.durationMinutes);

  const innerWhere: string[] = [
    '?film wdt:P31/wdt:P279* wd:Q11424 .',
    '?film wdt:P577 ?releaseDate .',
  ];

  // Ensure films can be linked to external metadata/streaming APIs when enriching
  if (!simplified) {
    innerWhere.push('OPTIONAL { ?film wdt:P345 ?imdbId . }');
    innerWhere.push('OPTIONAL { ?film wdt:P4947 ?tmdbId . }');
  }

  innerWhere.push(...buildEntityOrLabelClause('genreFilter', 'wdt:P136', genres, 1));
  innerWhere.push(...buildEntityOrLabelClause('countryFilter', 'wdt:P495', countries, 2));
  innerWhere.push(...buildEntityOrLabelClause('actorFilter', 'wdt:P161', actors, 3));
  innerWhere.push(...buildAgeRatingClause(ageRatings));

  if (releaseYearRange) {
    if (releaseYearRange.min !== undefined) {
      const minYear = Math.floor(releaseYearRange.min);
      innerWhere.push(`FILTER(YEAR(?releaseDate) >= ${minYear})`);
    }
    if (releaseYearRange.max !== undefined) {
      const maxYear = Math.floor(releaseYearRange.max);
      innerWhere.push(`FILTER(YEAR(?releaseDate) <= ${maxYear})`);
    }
  }

  if (durationRange) {
    innerWhere.push('?film wdt:P2047 ?duration .');
    if (durationRange.min !== undefined) {
      innerWhere.push(`FILTER(?duration >= ${Number(durationRange.min)})`);
    }
    if (durationRange.max !== undefined) {
      innerWhere.push(`FILTER(?duration <= ${Number(durationRange.max)})`);
    }
  } else if (filters.sortBy === 'durationMinutes') {
    innerWhere.push('OPTIONAL { ?film wdt:P2047 ?duration . }');
  }

  const innerSelectVars = [
    '?film',
    '(MIN(?releaseDate) AS ?releaseDate)',
    ...(durationRange || filters.sortBy === 'durationMinutes'
      ? ['(SAMPLE(?duration) AS ?duration)']
      : []),
    ...(!simplified
      ? ['(SAMPLE(?imdbId) AS ?imdbId)', '(SAMPLE(?tmdbId) AS ?tmdbId)']
      : []),
  ];

  const innerOrderBy =
    filters.sortBy === 'durationMinutes'
      ? `ORDER BY ${filters.sortDirection === 'asc' ? 'ASC' : 'DESC'}(?duration)`
      : `ORDER BY ${filters.sortDirection === 'asc' ? 'ASC' : 'DESC'}(?releaseDate)`;

  const outerOptionalLines = simplified
    ? [
        'OPTIONAL { ?film wdt:P345 ?imdbId . }',
        'OPTIONAL { ?film wdt:P4947 ?tmdbId . }',
        'OPTIONAL { ?film wdt:P2047 ?duration . }',
      ]
    : [
        ...(durationRange || filters.sortBy === 'durationMinutes'
          ? []
          : ['OPTIONAL { ?film wdt:P2047 ?duration . }']),
        'OPTIONAL { ?film wdt:P136 ?genre . }',
        'OPTIONAL { ?film wdt:P495 ?country . }',
        'OPTIONAL { ?film wdt:P161 ?actor . }',
        'OPTIONAL { ?film (wdt:P2629|wdt:P1657) ?ageRating . }',
      ];

  const selectColumns = simplified
    ? '?film ?filmLabel ?releaseDate ?duration ?imdbId ?tmdbId'
    : '?film ?filmLabel ?releaseDate ?duration ?imdbId ?tmdbId ?genreLabel ?countryLabel ?actorLabel ?ageRatingLabel';

  const outerOrderBy = resolveOrderByClause(
    filters.sortBy,
    filters.sortDirection,
    simplified
  );

  return [
    'PREFIX wd: <http://www.wikidata.org/entity/>',
    'PREFIX wdt: <http://www.wikidata.org/prop/direct/>',
    'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>',
    'PREFIX wikibase: <http://wikiba.se/ontology#>',
    'PREFIX bd: <http://www.bigdata.com/rdf#>',
    '',
    `SELECT DISTINCT ${selectColumns} WHERE {`,
    '  {',
    `    SELECT ${innerSelectVars.join(' ')} WHERE {`,
    ...innerWhere.map((line) => `      ${line}`),
    '    }',
    '    GROUP BY ?film',
    `    ${innerOrderBy}`,
    `    LIMIT ${limit}`,
    ...(offset > 0 ? [`    OFFSET ${offset}`] : []),
    '  }',
    ...outerOptionalLines.map((line) => `  ${line}`),
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }',
    '}',
    outerOrderBy,
  ].join('\n');
}

export function buildActorSearchQuery(searchTerm: string, limit = 15): string {
  const cleanTerm = searchTerm.trim();
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 50);
  const escaped = escapeSparqlLiteral(cleanTerm.toLowerCase());

  return [
    'PREFIX wd: <http://www.wikidata.org/entity/>',
    'PREFIX wdt: <http://www.wikidata.org/prop/direct/>',
    'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>',
    '',
    'SELECT DISTINCT ?actor ?actorLabel WHERE {',
    '  ?actor wdt:P31 wd:Q5 ;',
    '         wdt:P106/wdt:P279* wd:Q33999 ;',
    '         rdfs:label ?actorLabel .',
    '  FILTER(LANG(?actorLabel) = "en")',
    `  FILTER(CONTAINS(LCASE(STR(?actorLabel)), "${escaped}"))`,
    '}',
    `LIMIT ${safeLimit}`,
  ].join('\n');
}