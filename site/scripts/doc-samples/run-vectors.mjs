import { formatSummary, runAllVectors } from '@payvol/conformance';
import { loadVectorFile, runBundledVectors } from '@payvol/conformance/node';

// Everything, both profiles.
console.log(formatSummary(runBundledVectors()));

// One case, as another implementation would read it.
const [first] = loadVectorFile('uri-decode.json');
console.log(first.id, '/', first.category, '/', first.description);

// One file, as a browser would run it after fetching the JSON.
console.log(
  formatSummary(runAllVectors(loadVectorFile('uri-decode.json')))
    .split('\n')
    .pop(),
);
