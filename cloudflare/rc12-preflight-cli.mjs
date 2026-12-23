import fs from 'node:fs';
import {checkCandidate} from './rc12-deploy-preflight.mjs';
// Node 22 entrypoint; deliberately read-only. JSON inputs must be resolved
// configurations, not raw TOML or unverified remote resource claims.
try {
  const [candidatePath, productionPath] = process.argv.slice(2);
  if (!candidatePath || !productionPath) throw Error('Missing resolved configuration');
  const candidate = JSON.parse(fs.readFileSync(candidatePath,'utf8'));
  const production = JSON.parse(fs.readFileSync(productionPath,'utf8'));
  if (!production.name || !Array.isArray(production.d1_databases) || !production.d1_databases.length) throw Error('Missing production baseline');
  const result = checkCandidate(candidate,production,process.env.RC12_VERIFIED_DATABASE_ID);
  console.log(JSON.stringify(result));
  if (result.state !== 'PREFLIGHT_PASS') process.exitCode=1;
} catch {
  console.log(JSON.stringify({state:'HOLD',reason:'Invalid or missing preflight input'}));
  process.exitCode=1;
}
