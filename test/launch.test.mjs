import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=path=>fs.readFileSync(path,'utf8');

test('no public entry point can load the V3.1 client',()=>{
  for(const page of ['index.html','interview/index.html'])assert.match(read(page),/src="\/interview\/launch\.js\?v=3\.6\.2"/);
  const imports=text=>[...text.matchAll(/import\(?\s*'([^']+)'/g)].map(m=>m[1]);
  assert.deepEqual(imports(read('interview/launch.js')),['./v36/app.js?v=3.6.2']);
  // The previous launch.js asked for this path when the API was not 3.5.
  assert.deepEqual(imports(read('interview/v31/app.js')),['../v36/app.js?v=3.6.2']);
  assert.doesNotMatch(read("interview/launch.js"),/v1\/config|\.version/);
  // One query for every file of the client, so a cached copy of one release
  // never runs beside another.
  for(const file of ['app.js','interview-context.js'])for(const path of imports(read('interview/v36/'+file)).concat([...read('interview/v36/'+file).matchAll(/from '(\.\/[^']+)'/g)].map(m=>m[1])))
    if(path.startsWith('./'))assert.match(path,/\?v=3\.6\.2$/,file+' '+path);
});
