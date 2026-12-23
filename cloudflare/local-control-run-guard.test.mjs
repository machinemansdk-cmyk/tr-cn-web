import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,existsSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {acquireRunGuard} from './local-control-run-guard.mjs';
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'rc12-guard-')),anchor=join(root,'identity.json'),identity={path:join(root,'db.sqlite'),dev:'1',ino:'2'},old=process.env.RC12_LOCAL_ONLY;
 process.env.RC12_LOCAL_ONLY='true';
 writeFileSync(anchor,JSON.stringify({version:1,identity}));
 t.after(()=>{rmSync(root,{recursive:true,force:true});if(old===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=old;});
 return {anchor,identity};
}
test('valid identity acquires guard exclusively',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor,identity),'ACQUIRED');assert.equal(existsSync(anchor+'.running'),true);assert.equal(acquireRunGuard(anchor,identity),'HOLD');});
test('historical HOLD prevents acquisition',t=>{const {anchor,identity}=fixture(t);writeFileSync(anchor+'.hold','');assert.equal(acquireRunGuard(anchor,identity),'HOLD');assert.equal(existsSync(anchor+'.running'),false);});
test('mismatched identity prevents acquisition',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor,{...identity,ino:'3'}),'HOLD');assert.equal(existsSync(anchor+'.running'),false);});
test('fresh process cannot reclaim unresolved guard',t=>{const {anchor,identity}=fixture(t);const url=new URL('./local-control-run-guard.mjs',import.meta.url).href;const script='import {acquireRunGuard} from '+JSON.stringify(url)+'; console.log(acquireRunGuard(process.argv[1],JSON.parse(process.argv[2])));';const run=()=>execFileSync(process.execPath,['--input-type=module','-e',script,anchor,JSON.stringify(identity)],{encoding:'utf8'}).trim();assert.equal(run(),'ACQUIRED');assert.equal(run(),'HOLD');});
test('partial or symlink guard blocks acquisition',t=>{const {anchor,identity}=fixture(t);writeFileSync(anchor+'.running','');assert.equal(acquireRunGuard(anchor,identity),'HOLD');rmSync(anchor+'.running');symlinkSync(anchor+'.missing',anchor+'.running');assert.equal(acquireRunGuard(anchor,identity),'HOLD');});
test('missing anchor and disabled local mode fail closed',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor+'.missing',identity),'HOLD');process.env.RC12_LOCAL_ONLY='false';assert.equal(acquireRunGuard(anchor,identity),'HOLD');assert.equal(existsSync(anchor+'.running'),false);});
