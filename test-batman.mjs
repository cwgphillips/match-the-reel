const WIKIDATA_SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';

const query = `
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wd: <http://www.wikidata.org/entity/>
SELECT ?film ?image WHERE {
  BIND(wd:Q11649 AS ?film)
  OPTIONAL {
    { ?film wdt:P345 ?imdbId . }
    UNION { ?film wdt:P4947 ?tmdbId . }
    UNION { ?film wdt:P18 ?image . }
  }
}
`;

const response = await fetch(`${WIKIDATA_SPARQL_ENDPOINT}?query=${encodeURIComponent(query)}&format=json`, {
  headers: { 'Accept': 'application/sparql-results+json', 'User-Agent': 'Mozilla/5.0' }
});

const data = await response.json();
console.log(JSON.stringify(data.results.bindings.filter(b => b.image), null, 2));
