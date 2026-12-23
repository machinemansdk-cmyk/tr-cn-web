import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,readFileSync,writeFileSync,symlinkSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {initializeFreshIdentityAnchor} from './local-control-identity-init.mjs';
import {verifyIdentityAnchor} from './local-control-identity-anchor.mjs';
import {readLocalControlSnapshot} from './local-readonly-control.mjs';
function fixture(t,stopped=1){
 const root=mkdtempSync(join(tmpdir(),'rc12-init-')),persist=join(root,'db'),anchorPath=join(root,'identity.json'),old=process.env.RC12_LOCAL_ONLY;
 mkdirSync(persist);process.env.RC12_LOCAL_ONLY='true';
 const db=new DatabaseSync(join(persist,'control.sqlite'));
 try{db.exec('CREATE TABLE runtime_control(id INTEGER PRIMARY KEY,stopped INTEGER)');db.prepare('INSERT INTO runtime_control VALUES(1,?)').run(stopped);}finally{db.close();}
 t.after(()=>{rmSync(root,{recursive:true,force:true});if(old===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=old;});
 return {persist,anchorPath,freshFixture:true};
}
test('fresh stopped fixture creates matching independent anchor',t=>{const o=fixture(t);assert.equal(initializeFreshIdentityAnchor(o),'CREATED');assert.equal(verifyIdentityAnchor(o.anchorPath,readLocalControlSnapshot(o.persist).identity),'MATCH');});
test('repeated initialization never overwrites existing anchor',t=>{const o=fixture(t);assert.equal(initializeFreshIdentityAnchor(o),'CREATED');const before=readFileSync(o.anchorPath,'utf8');assert.equal(initializeFreshIdentityAnchor(o),'HOLD');assert.equal(readFileSync(o.anchorPath,'utf8'),before);});
test('RUN database cannot initialize anchor',t=>{const o=fixture(t,0);assert.equal(initializeFreshIdentityAnchor(o),'HOLD');assert.equal(existsSync(o.anchorPath),false);});
test('initialization requires explicit fresh fixture mode',t=>{const o=fixture(t);assert.equal(initializeFreshIdentityAnchor({...o,freshFixture:false}),'HOLD');assert.equal(existsSync(o.anchorPath),false);});
test('anchor inside database directory is rejected',t=>{const o=fixture(t),p=join(o.persist,'identity.json');assert.equal(initializeFreshIdentityAnchor({...o,anchorPath:p}),'HOLD');assert.equal(existsSync(p),false);});
test('existing corrupt anchor and symlink are never overwritten',t=>{const o=fixture(t);writeFileSync(o.anchorPath,'corrupt');assert.equal(initializeFreshIdentityAnchor(o),'HOLD');symlinkSync(o.anchorPath,o.anchorPath+'.link');assert.equal(initializeFreshIdentityAnchor({...o,anchorPath:o.anchorPath+'.link'}),'HOLD');assert.equal(readFileSync(o.anchorPath,'utf8'),'corrupt');});
