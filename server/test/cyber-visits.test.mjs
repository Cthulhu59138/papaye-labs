import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,ORIGIN} from './helpers.mjs';
import {handlePortal} from '../portal.mjs';

test('cyber visits are aggregate only and cannot be read anonymously',async t=>{
  const x=fixture(t),path='/api/cyber/visits',owner=await x.login();
  assert.equal((await x.call(path)).status,401);
  assert.deepEqual(await (await x.call(path,owner)).json(),{total:0,nfc:0});
  assert.equal((await x.call(path,{method:'POST',from:'https://other.example'})).status,403);
  assert.equal((await x.call(path,{method:'POST',data:{example:'must not be recorded'}})).status,400);
  assert.equal((await x.call(path+'?campaign=ignored',{method:'POST'})).status,400);
  assert.equal((await x.call(path,{method:'POST',cookie:owner.cookie})).status,400);
  const optedOut=new Request(ORIGIN+path,{method:'POST',headers:{Origin:ORIGIN,'Sec-GPC':'1'}});
  assert.equal((await handlePortal(optedOut,x.env)).status,204);
  const opened=await x.call(path,{method:'POST'});
  assert.equal(opened.status,204);assert.equal(await opened.text(),'');
  assert.equal(opened.headers.get('set-cookie'),null);
  const nfc=await Promise.all([x.call(path+'/nfc',{method:'POST'}),x.call(path+'/nfc',{method:'POST'})]);
  assert.deepEqual(nfc.map(r=>r.status),[204,204]);
  assert.deepEqual(await (await x.call(path,owner)).json(),{total:3,nfc:2});
  assert.deepEqual(x.sql.prepare('PRAGMA table_info(cyber_visit_totals)').all().map(row=>row.name),['id','total','nfc']);
  assert.equal(x.sql.prepare('SELECT count(*) n FROM cyber_visit_totals').get().n,1);
});
