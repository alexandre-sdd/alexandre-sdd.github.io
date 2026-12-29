import test from 'node:test';
import assert from 'node:assert/strict';
import {connectionTarget, IncompatibleService, validateService, validateStream} from '../interview/connection.js';

const local = new URL('http://127.0.0.1:8000/');
const published = new URL('https://portfolio.example/');
const config = {apiBaseUrl:'https://chat.example', localApiBaseUrl:'http://127.0.0.1:8787'};
const privateConfig = {privateReview:true, apiBaseUrl:'/railway', legacyRailway:true};
const remote = {defaultRoleId:'ai-engineer', roles:[{id:'ai-engineer'}]};
const native = {protocol:'semantic-v2', defaultRoleId:'auto', roles:[{id:'auto'}, ...remote.roles]};

test('static loopback, local QA and public apps select distinct native services', () => {
  const override = 'http://localhost:9000';
  const regular = connectionTarget(config, local);
  const qa = connectionTarget(config, local, override);
  assert.equal(regular.apiBaseUrl, config.localApiBaseUrl);
  assert.equal(qa.apiBaseUrl, override);
  assert.notEqual(qa.scope, regular.scope);
  assert.equal(connectionTarget(config, local, 'http://localhost:9000@other.example').apiBaseUrl, config.localApiBaseUrl);
  assert.equal(connectionTarget({apiBaseUrl:config.apiBaseUrl}, local).apiBaseUrl, local.origin);
  assert.equal(connectionTarget(config, published, override).apiBaseUrl, config.apiBaseUrl);
  assert.equal(connectionTarget(privateConfig, published).legacy, false);
});

test('private preview requires explicit legacy selection and ignores QA overrides', () => {
  const preview = connectionTarget({...privateConfig,legacyRailway:false}, local, config.localApiBaseUrl);
  const legacy = connectionTarget(privateConfig, local, config.localApiBaseUrl);
  assert.equal(preview.apiBaseUrl, local.origin);
  assert.equal(legacy.apiBaseUrl, '/railway');
  assert.equal(legacy.legacy, true);
  assert.notEqual(legacy.scope, preview.scope);
  assert.equal(connectionTarget({...privateConfig,privateReview:false}, local).legacy, false);
});

test('healthy legacy orchestration and incomplete contracts cannot activate native chat', () => {
  const health = {mode:'openai'};
  validateService(health, native, false);
  validateService(health, remote, true);
  for (const bad of [remote, null, {...native,protocol:undefined}, {...native,defaultRoleId:'ai-engineer'},
    {...native,roles:remote.roles}, {...native,roles:null}]) {
    assert.throws(() => validateService(health, bad, false), IncompatibleService);
  }
  assert.throws(() => validateService({}, native, false), IncompatibleService);
  assert.throws(() => validateService(health, native, true), IncompatibleService);
});

test('streams must match the service, mode and requested role before rendering and at completion', () => {
  const identity = {protocol:'semantic-v2', mode:'mock', role:{id:'auto'}};
  const stream = () => validateStream(false, 'mock', 'auto');
  const meta = {type:'meta', ...identity};
  const token = {type:'token', text:'sample'};
  const done = {type:'done', payload:identity};
  const validate = stream();
  for (const event of [meta, token, done]) validate(event);
  for (const event of [meta, token, done]) assert.throws(() => validate(event), IncompatibleService);
  for (const event of [token, done]) assert.throws(() => stream()(event), IncompatibleService);
  for (const change of [{protocol:undefined}, {role:{id:'ai-engineer'}}, {mode:'openai'}]) {
    assert.throws(() => stream()({...meta,...change}), IncompatibleService);
    const checked = stream();
    checked(meta);
    assert.throws(() => checked({type:'done',payload:{...identity,...change}}), IncompatibleService);
  }
  const manual = validateStream(false, 'mock', 'ai-engineer');
  manual({...meta,role:{id:'ai-engineer'}});
  manual({type:'done',payload:{...identity,role:{id:'ai-engineer'}}});
});
