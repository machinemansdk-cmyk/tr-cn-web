import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,existsSync,symlinkSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {acquireRunGuard,verifyOwnedRunGuard,checkRunGuardRelease,checkRunGuardOutcome} from './local-control-run-guard.mjs';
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

test('owned guard matches after failed duplicate acquisition',t=>{const {anchor,identity}=fixture(t);assert.equal(verifyOwnedRunGuard(anchor),'HOLD');assert.equal(acquireRunGuard(anchor,identity),'ACQUIRED');assert.equal(verifyOwnedRunGuard(anchor),'MATCH');assert.equal(acquireRunGuard(anchor,identity),'HOLD');assert.equal(verifyOwnedRunGuard(anchor),'MATCH');});
test('replacement guard and symlink fail ownership check',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor,identity),'ACQUIRED');renameSync(anchor+'.running',anchor+'.original');assert.equal(verifyOwnedRunGuard(anchor),'HOLD');writeFileSync(anchor+'.running','replacement');assert.equal(verifyOwnedRunGuard(anchor),'HOLD');rmSync(anchor+'.running');symlinkSync(anchor+'.original',anchor+'.running');assert.equal(verifyOwnedRunGuard(anchor),'HOLD');});
test('fresh process and disabled mode cannot verify ownership',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor,identity),'ACQUIRED');const url=new URL('./local-control-run-guard.mjs',import.meta.url).href;const script='import {verifyOwnedRunGuard} from '+JSON.stringify(url)+'; console.log(verifyOwnedRunGuard(process.argv[1]));';assert.equal(execFileSync(process.execPath,['--input-type=module','-e',script,anchor],{encoding:'utf8'}).trim(),'HOLD');process.env.RC12_LOCAL_ONLY='false';assert.equal(verifyOwnedRunGuard(anchor),'HOLD');});

test('release preliminary checks match without removing guard',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor,identity),'ACQUIRED');assert.equal(checkRunGuardRelease(anchor,identity),'CHECKS_MATCH');assert.equal(existsSync(anchor+'.running'),true);});
test('persistent HOLD blocks preliminary release checks',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor,identity),'ACQUIRED');writeFileSync(anchor+'.hold','');assert.equal(checkRunGuardRelease(anchor,identity),'HOLD');assert.equal(existsSync(anchor+'.running'),true);});
test('identity mismatch and missing guard block preliminary release checks',t=>{const {anchor,identity}=fixture(t);assert.equal(acquireRunGuard(anchor,identity),'ACQUIRED');assert.equal(checkRunGuardRelease(anchor,{...identity,ino:'3'}),'HOLD');assert.equal(existsSync(anchor+'.running'),true);renameSync(anchor+'.running',anchor+'.original');assert.equal(checkRunGuardRelease(anchor,identity),'HOLD');assert.equal(existsSync(anchor+'.original'),true);});

test('guard outcome accepts positive completion and zero idle',()=>{assert.equal(checkRunGuardOutcome({state:'COMPLETE',completed:1}),'RESULT_MATCH');assert.equal(checkRunGuardOutcome({state:'IDLE',completed:0}),'RESULT_MATCH');});
test('guard outcome rejects STOP HOLD and contradictory results',()=>{for(const result of [{state:'STOP',completed:0},{state:'HOLD',completed:1},{state:'COMPLETE',completed:0},{state:'IDLE',completed:1},{state:'UNKNOWN',completed:0}])assert.equal(checkRunGuardOutcome(result),'HOLD');});
test('guard outcome rejects malformed counts and exceptions',()=>{for(const result of [null,undefined,{},...[-1,1.5,Infinity,NaN,'1',Number.MAX_SAFE_INTEGER+1].map(completed=>({state:'COMPLETE',completed})),{get completed(){throw new Error('unreadable');}}])assert.equal(checkRunGuardOutcome(result),'HOLD');});
