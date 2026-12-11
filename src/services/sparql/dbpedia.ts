import { RateLimiter, fetchWithResilience } from '../httpClient';
import type { ServiceResult } from '../../types/models';
import type { SparqlJsonResponse } from '../../types/api';

export const DBPEDIA_SPARQL_ENDPOINT = 'https://dbpedia.org/sparql';
const dbpediaRateLimiter = new RateLimiter(500);

import type { SparqlBindingValue } from '../../types/api';

export type DbpediaThumbnailBinding = {
  wikidataId?: SparqlBindingValue;
  thumbnail?: SparqlBindingValue;
};

/**
 * Fetches thumbnails from DBpedia for a list of Wikidata IDs.
 * Uses owl:sameAs to link Wikidata entities to DBpedia resources.
 */
export async function getDbpediaThumbnails(
  wikidataIds: string[],
  options: { signal?: AbortSignal } = {}
): Promise<Map<string, string>> {
  if (wikidataIds.length === 0) {
    return new Map();
  }

  const values = wikidataIds.map((id) => `<http://www.wikidata.org/entity/${id}>`).join(' ');
  
  const sparqlQuery = `
    PREFIX dbo: <http://dbpedia.org/ontology/>
    PREFIX owl: <http://www.w3.org/2002/07/owl#>
    
    SELECT ?wikidataId ?thumbnail WHERE {
      VALUES ?wikidataId { ${values} }
      ?dbpediaRes owl:sameAs ?wikidataId .
      ?dbpediaRes dbo:thumbnail ?thumbnail .
    }
  `;

  const url = `${DBPEDIA_SPARQL_ENDPOINT}?query=${encodeURIComponent(
    sparqlQuery
  )}&format=json`;

  const response = await fetchWithResilience<SparqlJsonResponse<DbpediaThumbnailBinding>>(
    url,
    {
      service: 'wikidata', // Using wikidata bucket for now or could add dbpedia
      method: 'GET',
      headers: { Accept: 'application/sparql-results+json' },
      timeoutMs: 10_000,
      rateLimiter: dbpediaRateLimiter,
      signal: options.signal,
    }
  );

  const resultMap = new Map<string, string>();
  if ('error' in response) {
    return resultMap;
  }

  for (const binding of response.data.results.bindings) {
    const wikidataUrl = binding.wikidataId?.value;
    const rawThumbnail = binding.thumbnail?.value;
    if (wikidataUrl && rawThumbnail) {
      const qid = wikidataUrl.split('/').pop();
      if (qid) {
        // DBpedia returns http://commons.wikimedia.org/... URLs by default.
        // Fair-use movie posters are hosted on en.wikipedia.org, not Commons (which 404s for non-free content).
        // en.wikipedia.org correctly resolves both local Wikipedia fair-use posters and redirects to Commons for public domain images.
        const secureThumbnail = rawThumbnail
          .replace(/^http:\/\//i, 'https://')
          .replace('commons.wikimedia.org', 'en.wikipedia.org');
        resultMap.set(qid, secureThumbnail);
      }
    }
  }

  return resultMap;
}
