import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {journeyRoutes} from '../booking/journey-api.mjs';
import {choose} from '../booking/preflight.mjs';
import {permittedDemoRequest,url} from '../booking/calendar.mjs';
import {weeksAhead} from '../interview/schedule.js';
import {conversationTurn} from '../interview/condorchito-chat.js';

const origin='http://127.0.0.1:18777';
const monday=weeksAhead()[0];
const request={monday,days:['Monday'],from:'10:15',to:'10:15',exact:true};
const headers={origin,'x-mini-bob':'local','content-type':'application/json'};

test('private review rejects cross-site calls and exposes no approval or unguarded run',async t=>{
  const app=Fastify();
  t.after(()=>app.close());
  let calls=0;
  const count=async()=>{calls++;return []};
  journeyRoutes(app,origin,{read:count,check:count,run:count});
  const post=(path,payload,h=headers)=>app.inject({method:'POST',url:path,payload,headers:h});
  assert.equal((await post('/journey/week',{monday},{...headers,origin:'https://example.invalid'})).statusCode,403);
  assert.equal((await post('/journey/private',request,{origin})).statusCode,403);
  assert.equal((await post('/journey/private',{...request,confirm:true})).statusCode,400);
  for(const path of ['/availability/approve','/journey/start','/railway/v1/interview/stream']){
    assert.equal((await post(path,{})).statusCode,404);
  }
  assert.equal(calls,0);
});
test('only local calendar reads are permitted in the automated browser',()=>{
  assert.equal(permittedDemoRequest('GET',url+'/'),true);
  assert.equal(permittedDemoRequest('POST',url+'/index.php/booking/get_available_hours'),true);
  assert.equal(permittedDemoRequest('POST',url+'/index.php/booking/register'),false);
  assert.equal(permittedDemoRequest('POST',url+'/index.php/booking/confirm'),false);
  assert.equal(permittedDemoRequest('GET','https://example.invalid/'),false);
});
test('a conflict never substitutes another time outside the window',()=>{
  const free=Date.parse(monday+'T10:30:00Z')/1000;
  const plan=choose(request,[free]);
  assert.ok(!plan.candidate);
  assert.equal(plan.alternatives[0].time,'10:30');
  assert.equal(choose(request,[free-900]).candidate.from,'10:15');
});
test('private requests use EventKit and preserve follow-up constraints without offering confirmation',()=>{
  const turn=(text,prior)=>conversationTurn(text,prior,new Date(),true);
  const a=turn('Can we meet on Tuesday at 2pm?');
  assert.equal(a.handoff,'live');
  assert.equal(a.check,true);
  assert.equal(a.proposal,undefined);
  const b=turn('What about Thursday instead?',a);
  assert.deepEqual(b.slot.days,['Thursday']);
  assert.equal(b.slot.from,'14:00');
  assert.equal(turn('Confirm it',b).check,undefined);
  assert.equal(turn('Show me the booking replay').handoff,'replay');
  assert.equal(turn('What was your role at CHANEL?',b).handoff,'live');
  assert.equal(conversationTurn('Can we meet on Tuesday at 2pm?').handoff,'private');
});
test('discussion verbs and role criteria never trigger a calendar read',()=>{
  const turn=text=>conversationTurn(text,null,new Date(),true);
  for(const text of ['Can we chat in French?', 'Could we set up a quick prototype?', 'Could we talk through how you measured the cost reduction?',
    'Can we meet our compliance goals using your approach?', 'Can we meet a September release deadline?',
    'Can we chat about the team?', 'Can we speak to your technical depth?']){
    assert.equal(turn(text),null,text);
  }
  for(const text of ['I can meet tomorrow.', 'Could we meet?', 'Can you find a time?']){
    assert.equal(turn(text).handoff,'live',text);
    assert.equal(turn(text).check,undefined,text);
  }
  assert.equal(turn('Can we meet this deadline by Friday?')?.check,undefined);
  assert.equal(turn('Check my calendars').check,true);
});
