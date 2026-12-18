const WIKIDATA_SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';

const query = `
SELECT ?film ?filmLabel ?image WHERE {
  ?film wdt:P31 wd:Q11424 .
  OPTIONAL { ?film wdt:P18 ?image . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }
} LIMIT 10
`;

const response = await fetch(`${WIKIDATA_SPARQL_ENDPOINT}?query=${encodeURIComponent(query)}&format=json`, {
  headers: { 
    Accept: 'application/sparql-results+json',
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
  }
});

const text = await response.text();
console.log(text.substring(0, 500));
