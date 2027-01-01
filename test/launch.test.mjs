import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=path=>fs.readFileSync(path,'utf8');

test('no public entry point can load the V3.1 client',()=>{
  for(const page of ['index.html','interview/index.html'])assert.match(read(page),/src="\/interview\/launch\.js\?v=3\.6\.3"/);
  const imports=text=>[...text.matchAll(/import\(?\s*'([^']+)'/g)].map(m=>m[1]);
  assert.deepEqual(imports(read('interview/launch.js')),['./v36/app.js?v=3.6.3']);
  // The previous launch.js asked for this path when the API was not 3.5.
  assert.deepEqual(imports(read('interview/v31/app.js')),['../v36/app.js?v=3.6.3']);
  assert.doesNotMatch(read("interview/launch.js"),/v1\/config|\.version/);
  // One query for every file of the client, so a cached copy of one release
  // never runs beside another.
  for(const file of ['app.js','interview-context.js'])for(const path of imports(read('interview/v36/'+file)).concat([...read('interview/v36/'+file).matchAll(/from '(\.\/[^']+)'/g)].map(m=>m[1])))
    if(path.startsWith('./'))assert.match(path,/\?v=3\.6\.3$/,file+' '+path);
});

test('older page entry points forward to the active launcher',()=>{
  for (const prefix of ['', 'v35/', 'v352/']) {
    const source = read('interview/'+prefix+'app.js');
    assert.equal(source.trim().split('\n').at(-1), "import '"+(prefix?'../':'./')+"launch.js?v=3.6.3';");
  }
});

test('the loaded client uses the portfolio generator output',async()=>{
  const {projectResources,availability}=await import('../interview/v36/project-resources.js');
  const content=JSON.parse(read('content.json'));
  const all=[...content.projects,...content.caseStudies];
  assert.equal(availability,content.availability);
  assert.deepEqual(projectResources.map(p=>p.id),all.map(p=>p.id));
  for (const [i,project] of all.entries()) {
    const resource=projectResources[i];
    assert.equal(resource.role,project.learning?.role);
    assert.equal(resource.result,project.result);
    for(const url of [resource.report?.url,resource.report?.preview]){
      if(url?.startsWith('/'))assert.ok(fs.existsSync('.'+url),url);
    }
  }
});

test('the public client accepts only the configured protocol and a matching final answer',async()=>{
  const {validateService,validateStream,protocol,IncompatibleService}=await import('../interview/v36/connection.js');
  const role={id:'auto'};
  const config={protocol,roles:[role],defaultRoleId:'auto'};
  validateService({mode:'mock'},config);
  assert.throws(()=>validateService({mode:'mock'},{...config,protocol:undefined}),IncompatibleService);
  assert.throws(()=>validateStream(true,'mock',role.id),IncompatibleService);
  const meta={type:'meta',protocol,mode:'mock',role};
  for (const answer of ['same','changed']) {
    const accept=validateStream(false,'mock',role.id);
    accept(meta);
    accept({type:'token',text:'same'});
    const finish=()=>accept({type:'done',payload:{...meta,answer}});
    if(answer==='same') finish();
    else assert.throws(finish,IncompatibleService);
  }
  assert.throws(()=>validateStream(false,'mock',role.id)({...meta,role:{id:'other'}}),IncompatibleService);
});
