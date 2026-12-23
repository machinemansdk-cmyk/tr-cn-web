import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,symlinkSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {readLocalControl,readLocalControlSnapshot} from './local-readonly-control.mjs';
function fixture(t){const root=mkdtempSync(join(tmpdir(),'rc12-control-'));const old=process.env.RC12_LOCAL_ONLY;process.env.RC12_LOCAL_ONLY='true';t.after(()=>{rmSync(root,{recursive:true,force:true});if(old===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=old;});return root;}
function seed(root,name,value){const db=new DatabaseSync(join(root,name));try{db.exec('CREATE TABLE runtime_control(id INTEGER PRIMARY KEY,stopped INTEGER)');db.prepare('INSERT INTO runtime_control VALUES(1,?)').run(value);}finally{db.close();}}
test('RUN and STOP are read without changing durable state',t=>{const root=fixture(t);seed(root,'a.sqlite',0);assert.equal(readLocalControl(root),'RUN');const db=new DatabaseSync(join(root,'a.sqlite'));try{assert.equal(db.prepare('SELECT stopped FROM runtime_control').get().stopped,0);db.exec('UPDATE runtime_control SET stopped=1');}finally{db.close();}assert.equal(readLocalControl(root),'STOP');});
test('missing database is HOLD',t=>{const root=fixture(t);assert.equal(readLocalControl(root),'HOLD');assert.equal(readLocalControl(join(root,'missing')),'HOLD');});
test('ambiguous databases are HOLD',t=>{const root=fixture(t);seed(root,'a.sqlite',0);seed(root,'b.sqlite',1);assert.equal(readLocalControl(root),'HOLD');});
test('symbolic link is HOLD',t=>{const root=fixture(t);seed(root,'a.sqlite',0);symlinkSync(join(root,'a.sqlite'),join(root,'alias.sqlite'));assert.equal(readLocalControl(root),'HOLD');});
test('corrupt database is HOLD',t=>{const root=fixture(t);writeFileSync(join(root,'a.sqlite'),'not a database');assert.equal(readLocalControl(root),'HOLD');});
test('invalid control value is HOLD',t=>{const root=fixture(t);seed(root,'a.sqlite',2);assert.equal(readLocalControl(root),'HOLD');});
test('disabled local mode is HOLD',t=>{const root=fixture(t);seed(root,'a.sqlite',0);process.env.RC12_LOCAL_ONLY='false';assert.equal(readLocalControl(root),'HOLD');});

test('restored original database retains identity',t=>{const root=fixture(t);seed(root,'a.sqlite',0);const first=readLocalControlSnapshot(root);assert.equal(first.state,'RUN');assert.ok(first.identity);renameSync(join(root,'a.sqlite'),join(root,'a.hidden'));assert.deepEqual(readLocalControlSnapshot(root),{state:'HOLD',identity:null});renameSync(join(root,'a.hidden'),join(root,'a.sqlite'));assert.deepEqual(readLocalControlSnapshot(root),first);});
test('replacement database at same path has different identity',t=>{const root=fixture(t);seed(root,'a.sqlite',0);const first=readLocalControlSnapshot(root);assert.equal(first.state,'RUN');renameSync(join(root,'a.sqlite'),join(root,'a.hidden'));seed(root,'a.sqlite',0);const second=readLocalControlSnapshot(root);assert.equal(second.state,'RUN');assert.equal(second.identity.path,first.identity.path);assert.notDeepEqual(second.identity,first.identity);});
test('STOP changes state without changing database identity',t=>{const root=fixture(t);seed(root,'a.sqlite',0);const first=readLocalControlSnapshot(root);assert.equal(first.state,'RUN');const db=new DatabaseSync(join(root,'a.sqlite'));try{db.exec('UPDATE runtime_control SET stopped=1');}finally{db.close();}assert.deepEqual(readLocalControlSnapshot(root),{state:'STOP',identity:first.identity});});
