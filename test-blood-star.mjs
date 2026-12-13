const WIKIDATA_SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';

const query = `
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?film ?filmLabel ?image WHERE {
  ?film wdt:P31 wd:Q11424 .
  ?film rdfs:label "Blood Star"@en .
  OPTIONAL { ?film wdt:P18 ?image . }
} LIMIT 10
`;

const response = await fetch(`${WIKIDATA_SPARQL_ENDPOINT}?query=${encodeURIComponent(query)}&format=json`, {
  headers: { 
    Accept: 'application/sparql-results+json',
    'User-Agent': 'Mozilla/5.0'
  }
});

const data = await response.json();
console.log(JSON.stringify(data.results.bindings, null, 2));
