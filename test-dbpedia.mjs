const DBPEDIA_SPARQL_ENDPOINT = 'https://dbpedia.org/sparql';

const sparqlQuery = `
  PREFIX dbo: <http://dbpedia.org/ontology/>
  PREFIX owl: <http://www.w3.org/2002/07/owl#>
  
  SELECT ?wikidataId ?thumbnail WHERE {
    VALUES ?wikidataId { <http://www.wikidata.org/entity/Q11649> <http://www.wikidata.org/entity/Q170315> }
    ?dbpediaRes owl:sameAs ?wikidataId .
    ?dbpediaRes dbo:thumbnail ?thumbnail .
  }
`;

const url = `${DBPEDIA_SPARQL_ENDPOINT}?query=${encodeURIComponent(sparqlQuery)}&format=json`;

const response = await fetch(url, { headers: { 'Accept': 'application/sparql-results+json' } });
const data = await response.json();
console.log(JSON.stringify(data.results.bindings, null, 2));
