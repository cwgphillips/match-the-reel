import { discoverFilms } from './src/services/sparql/wikidata.ts';
import { useAppStore } from './src/store/useAppStore.ts';

// We can't import TS files easily in MJS without a loader.
// Let's just use tsx to run it.
