import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cli=fileURLToPath(new URL('./rc12-preflight-cli.mjs',import.meta.url));
const id='11111111-1111-4111-8111-111111111111';
const prod={name:'tr-cn-web',d1_databases:[{database_id:'22222222-2222-4222-8222-222222222222'}]};
const candidate={name:'tr-cn-rc12-isolated',workers_dev:false,preview_urls:false,vars:{RESEARCH_ENABLED:'false'},d1_databases:[{binding:'DB',database_name:'tr-cn-rc12-isolated',database_id:id}]};
for(const [name,mode,expected] of [['valid synthetic input','valid',0],['missing verified ID','unverified',1],['malformed JSON','malformed',1],['missing files','missing',1],['missing production baseline','baseline',1],['research enabled','enabled',1]]) {
 test(name,t=>{
 const dir=mkdtempSync(join(tmpdir(),'rc12-cli-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const c=join(dir,'candidate.json'),p=join(dir,'production.json');
 const env={...process.env,RC12_VERIFIED_DATABASE_ID:id};if(mode==='unverified')delete env.RC12_VERIFIED_DATABASE_ID;
 writeFileSync(c,mode==='malformed'?'!':JSON.stringify(mode==='enabled'?{...candidate,vars:{RESEARCH_ENABLED:'true'}}:candidate));
 writeFileSync(p,JSON.stringify(mode==='baseline'?{}:prod));
 const r=spawnSync(process.execPath,[cli,...(mode==='missing'?[]:[c,p])],{env,encoding:'utf8'});
 assert.equal(r.status,expected,r.stderr);assert.equal(JSON.parse(r.stdout).state,expected===0?'PREFLIGHT_PASS':'HOLD');
 });
}

test('actual repository TOML candidate rejects placeholder database',()=>{
 const candidatePath=fileURLToPath(new URL('./wrangler.cloud-candidate.toml',import.meta.url));
 const productionPath=fileURLToPath(new URL('./wrangler.toml',import.meta.url));
 const r=spawnSync(process.execPath,[cli,candidatePath,productionPath],{env:{...process.env,RC12_VERIFIED_DATABASE_ID:'00000000-0000-4000-8000-000000000001'},encoding:'utf8'});
 assert.equal(r.status,1,r.stderr);
 const result=JSON.parse(r.stdout);
 assert.equal(result.state,'HOLD');
 assert.equal(result.checks.isolatedDatabase,false);
 assert.equal(result.checks.isolatedWorker,true);
 assert.equal(result.checks.privateCandidate,true);
 assert.equal(result.checks.researchDisabled,true);
});
