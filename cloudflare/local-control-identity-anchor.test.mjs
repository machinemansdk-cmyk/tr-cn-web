import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,symlinkSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyIdentityAnchor} from './local-control-identity-anchor.mjs';
const identity={path:'/fixture/control.sqlite',dev:'1',ino:'2'};
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'rc12-anchor-')),old=process.env.RC12_LOCAL_ONLY;
 process.env.RC12_LOCAL_ONLY='true';
 t.after(()=>{rmSync(root,{recursive:true,force:true});if(old===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=old;});
 return join(root,'identity.json');
}
const record=JSON.stringify({version:1,identity});
test('matching persisted anchor is read without modification',t=>{const p=fixture(t);writeFileSync(p,record);assert.equal(verifyIdentityAnchor(p,identity),'MATCH');assert.equal(readFileSync(p,'utf8'),record);});
test('missing anchor is HOLD',t=>{assert.equal(verifyIdentityAnchor(fixture(t),identity),'HOLD');});
test('corrupt or unsupported anchor is HOLD',t=>{const p=fixture(t);for(const value of ['{',JSON.stringify({version:2,identity}),'null','x'.repeat(4097)]){writeFileSync(p,value);assert.equal(verifyIdentityAnchor(p,identity),'HOLD');}});
test('replacement identity is HOLD',t=>{const p=fixture(t);writeFileSync(p,record);for(const key of ['path','dev','ino'])assert.equal(verifyIdentityAnchor(p,{...identity,[key]:'different'}),'HOLD');});
test('symbolic link and directory anchor are HOLD',t=>{const p=fixture(t);writeFileSync(p,record);symlinkSync(p,p+'.link');mkdirSync(p+'.dir');assert.equal(verifyIdentityAnchor(p+'.link',identity),'HOLD');assert.equal(verifyIdentityAnchor(p+'.dir',identity),'HOLD');});
test('disabled local mode is HOLD',t=>{const p=fixture(t);writeFileSync(p,record);process.env.RC12_LOCAL_ONLY='false';assert.equal(verifyIdentityAnchor(p,identity),'HOLD');});
