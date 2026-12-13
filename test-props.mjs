const url = 'https://query.wikidata.org/sparql?query=' + encodeURIComponent(`
SELECT ?prop ?propLabel WHERE {
  ?prop wdt:P31 wd:Q18616576 .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  FILTER(CONTAINS(LCASE(?propLabel), "poster"))
} LIMIT 10
`) + '&format=json';

const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }});
const data = await res.json();
console.log(JSON.stringify(data.results.bindings, null, 2));
