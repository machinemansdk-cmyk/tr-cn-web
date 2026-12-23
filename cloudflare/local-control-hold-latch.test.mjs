import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,symlinkSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {readPersistentHold,persistIdentityHold} from './local-control-hold-latch.mjs';
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'rc12-latch-')),old=process.env.RC12_LOCAL_ONLY;
 process.env.RC12_LOCAL_ONLY='true';
 t.after(()=>{rmSync(root,{recursive:true,force:true});if(old===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=old;});
 return join(root,'identity.json');
}
test('absent marker in existing parent is CLEAR',t=>{assert.equal(readPersistentHold(fixture(t)),'CLEAR');});
test('persistent HOLD survives fresh process',t=>{const p=fixture(t);assert.equal(persistIdentityHold(p),'HOLD_PERSISTED');const url=new URL('./local-control-hold-latch.mjs',import.meta.url).href;const output=execFileSync(process.execPath,['--input-type=module','-e','import {readPersistentHold} from '+JSON.stringify(url)+'; console.log(readPersistentHold(process.argv[1]));',p],{encoding:'utf8',env:{...process.env,RC12_LOCAL_ONLY:'true'}});assert.equal(output.trim(),'HOLD');});
test('repeated HOLD write does not overwrite marker',t=>{const p=fixture(t);assert.equal(persistIdentityHold(p),'HOLD_PERSISTED');const before=readFileSync(p+'.hold','utf8');assert.equal(persistIdentityHold(p),'HOLD_UNCONFIRMED');assert.equal(readFileSync(p+'.hold','utf8'),before);assert.equal(readPersistentHold(p),'HOLD');});
test('empty or malformed marker blocks execution',t=>{const p=fixture(t);for(const value of ['', 'corrupt']){writeFileSync(p+'.hold',value);assert.equal(readPersistentHold(p),'HOLD');}});
test('symbolic link and directory markers block execution',t=>{const p=fixture(t);symlinkSync(p+'.missing',p+'.hold');assert.equal(readPersistentHold(p),'HOLD');assert.equal(persistIdentityHold(p),'HOLD_UNCONFIRMED');rmSync(p+'.hold');mkdirSync(p+'.hold');assert.equal(readPersistentHold(p),'HOLD');});
test('missing parent and disabled local mode fail closed',t=>{const p=fixture(t),missing=join(p,'missing');assert.equal(readPersistentHold(missing),'HOLD');assert.equal(persistIdentityHold(missing),'HOLD_UNCONFIRMED');process.env.RC12_LOCAL_ONLY='false';assert.equal(readPersistentHold(p),'HOLD');assert.equal(persistIdentityHold(p),'HOLD_UNCONFIRMED');});
