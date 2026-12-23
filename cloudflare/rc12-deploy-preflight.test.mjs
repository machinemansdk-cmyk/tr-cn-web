import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCandidate} from './rc12-deploy-preflight.mjs';
const id='11111111-1111-4111-8111-111111111111';
const prodId='22222222-2222-4222-8222-222222222222';
const production={name:'tr-cn-web',d1_databases:[{database_id:prodId}]};
const fixture=()=>({name:'tr-cn-rc12-isolated',workers_dev:false,preview_urls:false,vars:{RESEARCH_ENABLED:'false'},d1_databases:[{binding:'DB',database_name:'tr-cn-rc12-isolated',database_id:id}]});
test('synthetic isolated configuration passes',()=>assert.equal(checkCandidate(fixture(),production,id).state,'PREFLIGHT_PASS'));
for(const [name,mutate,verified] of [
 ['placeholder',c=>c.d1_databases[0].database_id='00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001'],
 ['production database',c=>c.d1_databases[0].database_id=prodId,prodId],
 ['production worker',c=>c.name=production.name,id],
 ['unverified database',c=>{},undefined],
 ['wrong database identity',c=>{},prodId],
 ['research enabled',c=>c.vars.RESEARCH_ENABLED='true',id],
 ['public worker',c=>c.workers_dev=true,id],
 ['preview enabled',c=>c.preview_urls=true,id],
 ['public route',c=>c.routes=['example.invalid/*'],id],
 ['extra database',c=>c.d1_databases.push({database_id:prodId}),id],
 ['missing database',c=>delete c.d1_databases,id],
 ['wrong binding',c=>c.d1_databases[0].binding='OTHER',id],
]) test(name+' holds',()=>{const c=fixture();mutate(c);assert.equal(checkCandidate(c,production,verified).state,'HOLD');});
