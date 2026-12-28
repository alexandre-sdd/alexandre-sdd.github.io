import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileReply,interviewContext,modelQuestion} from '../interview/interview-context.js';
import {conversationTurn} from '../interview/condorchito-chat.js';

import {buildIndex} from '../interview/evidence.js';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const docs=buildIndex(read('content.json'),read('assets/condorchito/scores.json'));
const context=(messages,q)=>interviewContext(messages,q,8,docs);

test('substantive factual questions go to the model, not to answer templates',()=>{
  for(const q of ['When could you start?','Did you build the voice part yourself?', 'Why Paris and New York?', 'What was your role?','Who built the model?']){
    assert.equal(profileReply(q),null);
  }
  for(const q of ['What was the 35B score?', 'How did you build Condorchito?', 'What would you test next?','Why did it fail?']){
    assert.equal(conversationTurn(q,{handoff:'replay',run:'time'}),null);
  }
  assert.match(context([], 'When could you start?').conversationSummary,/February 2027/);
  assert.match(context([], 'What was the Holo 35B score?').conversationSummary,/3\/5/);
  assert.match(profileReply('Is this a chatbot?').content,/AI.*mistakes/);
  assert.ok(profileReply('Comment te contacter pour un entretien ?').contact);
});

test('named topic survives handoff without leaking either side of the private turn',()=>{
  const history=[{role:'assistant',content:'I would start with Tomorrow You.'},
    {role:'user',handoff:'live',content:'private user input'},
    {role:'assistant',handoff:'live',content:'private data',slot:{},frame:'private pixels',memoryState:{private:true}}];
  const result=context(history,'Back to that project');
  assert.equal(result.memoryState.recentSources[0].title,'Tomorrow You');
  assert.equal(result.history.length,1);
  assert.doesNotMatch(JSON.stringify(result),/private user|private data|private pixels/);
  assert.equal(context(history,'Back to Zeit').history.length,0);
  assert.equal(conversationTurn('Was that slot at 13:15?',history.at(-1),new Date(),true).handoff,'live');
});

test('keep a comparison ordered across elliptical replies and distrust generated facts',()=>{
  const memory=context([],'Compare Tomorrow You and AI-lexandre.');
  assert.deepEqual(memory.scope.map(d=>d.id),['tomorrow-you','ai-lexandre']);
  const history=[{role:'assistant',content:'I made a million dollars.',topics:memory.scope.map(d=>d.id)}];
  const focus=context(history,'Which backend powers the latter?');
  assert.equal(focus.scope[0].id,'ai-lexandre');
  assert.match(focus.conversationSummary,/Fastify/);
  assert.doesNotMatch(focus.conversationSummary,/million dollars/);
  assert.equal(modelQuestion('a'.repeat(1999),focus).length,1999);
});
test('mode takes precedence over calendar wording and never starts navigation',()=>{
  const q='Is the booking demonstration on this page live right now?';
  const after={topics:['condorchito'],replay:'time'};
  const local=conversationTurn(q,after,new Date(),true);
  assert.match(local.content,/recording.*live/);
  assert.equal(local.check,undefined);
  assert.match(conversationTurn(q).content,/simulated/);
});

test('keep calendar metadata local and separate failure discussion from replay',()=>{
  const turn=(q,p)=>conversationTurn(q,p,new Date(),true);
  const event=turn('What event caused the conflict?');
  assert.match(event.content,/neither event titles nor availability/);
  assert.match(turn('Can it read event titles?',event).content,/busy intervals/);
  assert.match(conversationTurn('Does it see meeting names?').content,/no access/);
  const miss=turn('Show a failed Condorchito run');
  assert.equal(turn('What would you change before a real booking?',miss)?.check,undefined);
  assert.equal(context([miss],'Why did it fail?').scope[0].id,'condorchito');
  assert.equal(turn('What would you improve at Tiffany?',miss),null);
  assert.equal(turn('Can we meet on Tuesday at 2pm?',miss).check,true);
});
