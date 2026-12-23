import fs from 'node:fs';
import {checkCandidate} from './rc12-deploy-preflight.mjs';
// Node 22 entrypoint; deliberately read-only. JSON inputs must be resolved
// configurations, not unverified remote resource claims.
async function readConfig(path) {
  const raw=fs.readFileSync(path,'utf8');
  if (path.endsWith('.json')) return JSON.parse(raw);
  if (path.endsWith('.toml')) {
    const {parse}=await import('@iarna/toml');
    return parse(raw);
  }
  throw Error('Unsupported configuration format');
}
try {
  const [candidatePath, productionPath] = process.argv.slice(2);
  if (!candidatePath || !productionPath) throw Error('Missing resolved configuration');
  const candidate = await readConfig(candidatePath);
  const production = await readConfig(productionPath);
  if (!production.name || !Array.isArray(production.d1_databases) || !production.d1_databases.length) throw Error('Missing production baseline');
  const result = checkCandidate(candidate,production,process.env.RC12_VERIFIED_DATABASE_ID);
  console.log(JSON.stringify(result));
  if (result.state !== 'PREFLIGHT_PASS') process.exitCode=1;
} catch {
  console.log(JSON.stringify({state:'HOLD',reason:'Invalid or missing preflight input'}));
  process.exitCode=1;
}
