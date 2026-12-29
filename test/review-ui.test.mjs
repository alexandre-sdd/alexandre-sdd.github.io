import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidenceFor} from '../interview/urls.js';
import {runLive} from '../interview/live-review.js';

test('one project link retains all distinct supporting passages',()=>{
  const publicUrl='/work/#impact';
  const items=evidenceFor({projectsUsed:[{publicUrl,title:'Impact'}],
    citations:['Method','Limit','Method'].map(excerpt=>({publicUrl,excerpt}))},'https://example.invalid');
  assert.equal(items.length,1);
  assert.equal(items[0].excerpt,'Method … Limit');
});

test('exiting the local review aborts pending requests without painting a removed card',async t=>{
  const controller=new AbortController();
  const fetch=t.mock.method(globalThis,'fetch',async (_url,{signal})=>{
    controller.abort();
    signal.throwIfAborted();
  });
  const paint=t.mock.fn();
  await runLive({slot:{days:[],monday:'2030-01-07'},paint},controller.signal);
  await runLive({paint},controller.signal);
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(paint.mock.callCount(),0);
});
