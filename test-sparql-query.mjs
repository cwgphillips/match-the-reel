import { buildFilmDiscoveryQuery } from './src/utils/queryBuilder.ts';

const query = buildFilmDiscoveryQuery({}, { simplified: false });
console.log(query);
