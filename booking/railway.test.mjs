import {test} from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {railwayRoutes} from './railway.mjs';

const origin='http://127.0.0.1:18745';
const post={method:'POST',url:'/railway/v1/interview/stream',headers:{origin,'x-approve-generation':'once','content-type':'application/json',cookie:'local'},payload:{question:'example'}};
function setup(t,request){
 const app=Fastify();
 t.after(()=>app.close());
 railwayRoutes(app,origin,request,()=>{});
 return app;
}
test('fixed Railway URL, SSE preserved, no browser credentials or query forwarded',async t=>{
 let sent;
 const body='data: {"type":"done"}\n\n';
 const app=setup(t,async(url,options)=>{
  sent={url,options};
  return new Response(body,{headers:{'content-type':'text/event-stream'}});
 });
 const result=await app.inject({...post,url:post.url+'?private=1'});
 assert.equal(result.body,body);
 assert.equal(sent.url,'https://alexandre-sddgithubio-production.up.railway.app/v1/interview/stream');
 assert.deepEqual(sent.options.headers,{'content-type':'application/json'});
 assert.equal(sent.options.redirect,'error');
});
test('foreign POST and calendar routes never reach Railway',async t=>{
 let calls=0;
 const app=setup(t,()=>{calls++});
 assert.equal((await app.inject({...post,headers:{...post.headers,origin:'https://example.org'}})).statusCode,403);
 assert.equal((await app.inject({...post,url:'/railway/availability/slots'})).statusCode,404);
 assert.equal(calls,0);
});
test('relay fails closed without resubmitting',async t=>{
 let calls=0;
 const app=setup(t,()=>{calls++;throw Error('offline')});
 assert.equal((await app.inject(post)).statusCode,502);
 assert.equal(calls,1);
});

test('no forwarding without explicit approval or on a fallback route',async t=>{
 let sent=0;
 const app=setup(t,()=>{sent++});
 assert.equal((await app.inject({...post,headers:{origin,'content-type':'application/json'}})).statusCode,403);
 assert.equal((await app.inject({...post,url:'/railway/v1/interview/respond'})).statusCode,404);
 assert.equal(sent,0);
});

test('context preparation runs after authorization and must succeed before sending',async t=>{
  const app=Fastify();
  t.after(()=>app.close());
  let sent=0,prepared=0;
  railwayRoutes(app,origin,()=>{sent++},()=>{},async()=>{prepared++;throw Error('Rejected private payload')});
  assert.equal((await app.inject({...post,headers:{}})).statusCode,403);
  assert.equal(prepared,0);
  assert.equal((await app.inject(post)).statusCode,400);
  assert.equal(prepared,1);
  assert.equal(sent,0);
});
