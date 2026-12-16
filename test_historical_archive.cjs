const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const Archive = require('./historical_archive.js');

test('archive identity, integrity and method isolation', async t => {
  const files = new Map();
  const date = '2000-01-03';
  const config = {A:'/a', B:'/b', versionA:'example'};
  const reader = new Archive(config, 'A');
  const row = {timestamp:date+'T15:00Z', option_open:1, option_low:1, option_high:1,
    option_close:1, extrinsic:1, ex_z:null};
  const hash = s => createHash('sha256').update(s).digest('hex');
  function fixture(method, series=[row]) {
    const body = JSON.stringify({schema:1, mode:'historical-reconstruction', metadata:{method, offset:0},
      result:{session_date:date, option_symbol:'EXAMPLE', series}});
    const file = hash(body)+'.json';
    files.set('/a/snapshots/'+file,body);
    const ref = {file,sha256:hash(body),kind:'object',symbol:'EXAMPLE',rows:series.length};
    const manifest = JSON.stringify({date,schema:2,offsets:{0:ref}});
    const name = date+'-'+hash(manifest)+'.json';
    files.set('/a/manifests/'+name,manifest);
    files.set('/a/index.json',JSON.stringify({schema:2,mode:'historical',
      sessions:[{date,offsets:[0],manifest:{file:name,sha256:hash(manifest)}}]}));
    return '/a/snapshots/'+file;
  }
  global.location = new URL('https://example.invalid/');
  t.after(()=>delete global.location);
  t.mock.method(global,'fetch',async url=>new Response(files.get(url.pathname)));
  const path = fixture(config.versionA);
  const [entry] = await reader.index();
  assert.deepEqual((await reader.load(entry,0)).series,[row]);
  await assert.rejects(reader.load(entry,1),/unavailable/);
  files.set(path,'{}');
  await assert.rejects(reader.load(entry,0),/integrity/);
  fixture(undefined);
  await assert.rejects(reader.load((await reader.index())[0],0),/Method mismatch/);
  const other = new Archive({...config,B:'/a'},'B');
  assert.deepEqual((await other.load((await other.index())[0],0)).series,[row]);
  fixture(config.versionA,[row,row]);
  await assert.rejects(reader.load((await reader.index())[0],0),/observation/);
  await assert.rejects(other.load((await other.index())[0],0),/Method mismatch/);
  await assert.rejects(reader.read('https://other.invalid/',1),/origin/);
});
