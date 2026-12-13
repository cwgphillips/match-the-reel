const WIKIDATA_SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';
const query = `
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT ?film ?filmLabel ?image WHERE {
  ?film wdt:P31 wd:Q11424 .
  ?film wdt:P577 ?date .
  FILTER(?date >= "2025-01-01T00:00:00Z"^^xsd:dateTime && ?date <= "2025-12-31T23:59:59Z"^^xsd:dateTime)
  OPTIONAL { ?film wdt:P18 ?image . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT 10
`;
const response = await fetch(`${WIKIDATA_SPARQL_ENDPOINT}?query=${encodeURIComponent(query)}&format=json`, {
  headers: { 'Accept': 'application/sparql-results+json', 'User-Agent': 'Mozilla/5.0' }
});
const data = await response.json();
console.log(JSON.stringify(data.results.bindings.map(b => ({ title: b.filmLabel?.value, image: b.image?.value })), null, 2));
