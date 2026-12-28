import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileReply,interviewContext,modelQuestion} from '../interview/interview-context.js';
import {conversationTurn} from '../interview/condorchito-chat.js';

test('model scores match the published single-action matrix and never start playback',()=>{
  const data=JSON.parse(readFileSync('assets/condorchito/scores.json','utf8'));
  const scores=['35b','4b'].flatMap(model=>['pixels','marked'].map(arm=>{
    const rows=data.filter(row=>row.model===model&&row.arm===arm&&row.version==='single');
    return rows.filter(r=>r.pass).length+'/'+rows.length;
  }));
  const result=conversationTurn('Show me the scores for Holo 35B');
  assert.equal(result.handoff,'about');
  assert.deepEqual(result.content.match(/\d\/\d/g),scores);
  assert.match(conversationTurn('What did you learn comparing 4B?',result).content,/Numbering/);
});
test('recorded evidence stays recorded on either site after follow-ups',()=>{
  for(const local of [false,true]){
    const turn=(q,p)=>conversationTurn(q,p,new Date(),local);
    const intro=turn('Have you tested browser agents at all?');
    assert.match(intro.content,/Condorchito/);
    const replay=turn('Show a failed run',intro);
    const explanation=turn('Why did it fail?',replay);
    const mode=turn('Is that example live or recorded?',explanation);
    assert.match(mode.content,/recording/);
    assert.equal(mode.content.includes('Mac'),local);
    assert.equal(turn('Can it see my private calendar?',mode).check,undefined);
    assert.equal(turn('What stops the browser from clicking confirm?',mode).content.includes('blocks'),local);
    assert.equal(turn('What did you build at CHANEL?',mode),null);
  }
});
test('return to a recommendation using a public project name only',()=>{
  const messages=[{role:'assistant',content:'I would start with Tomorrow You. Then Zeit.'},
    {role:'user',handoff:'live',content:'private user input'},
    {role:'assistant',handoff:'live',content:'private data',slot:{},frame:'private pixels',memoryState:{private:true}}];
  const result=interviewContext(messages,'Back to that project');
  assert.equal(result.memoryState.recentSources[0].title,'Tomorrow You');
  assert.equal(result.history.length,1);
  assert.doesNotMatch(JSON.stringify(result),/private/);
  assert.equal(interviewContext(messages,'Back to Zeit').memoryState,undefined);
  assert.equal(conversationTurn('Was that slot at 13:15?',messages.at(-1),new Date(),true).handoff,'live');
});
test('career facts, ownership and outreach are scoped',()=>{
  assert.match(profileReply('When could you start?').content,/February 2027/);
  assert.equal(profileReply('When can you start a meeting?'),null);
  assert.match(profileReply('Did you build the voice part yourself?', 'Tomorrow You').content,/ElevenLabs supplied/);
  assert.equal(profileReply('Did you build the voice part yourself?', 'CHANEL'),null);
  assert.ok(profileReply('Comment te contacter pour un entretien ?').contact);
});

test('mode takes precedence over calendar wording and never starts navigation',()=>{
  const q='Is the booking demonstration on this page live right now?';
  const after=conversationTurn('Why did it fail?',conversationTurn('Show me a failed Condorchito run'));
  const local=conversationTurn(q,after,new Date(),true);
  assert.match(local.content,/recording.*live/);
  assert.equal(local.check,undefined);
  assert.match(conversationTurn(q).content,/simulated/);
});
test('disclose AI and respect explicit length requests and API limits',()=>{
  assert.match(profileReply('Is this a chatbot?').content,/AI.*mistakes/);
  assert.match(modelQuestion('Which project would you pick?',{}),/just one/);
  assert.equal(modelQuestion('Explain in detail',{}),'Explain in detail');
  assert.equal(modelQuestion('a'.repeat(1999),{}).length,1999);
});

test('ownership uses the explicit project when a reply omits its name',()=>{
  const question='Did you build the voice part yourself?';
  const memory=interviewContext([{role:'user',content:'How does Tomorrow You work?'},{role:'assistant',content:'It generates a future scenario.'}],question);
  assert.match(profileReply(question,memory.subject).content,/ElevenLabs supplied/);
  const history=[{role:'assistant',content:'Start with AI-lexandre. Then Zeit.'},{role:'user',handoff:'live',content:'private'},{role:'assistant',handoff:'live',content:'private'}];
  const q='Back to the project you recommended — what did you personally build?';
  const context=interviewContext(history,q);
  assert.match(context.conversationSummary,/Fastify/);
  assert.doesNotMatch(context.conversationSummary,/FastAPI|private/);
  assert.match(modelQuestion(q,context),/evidence for AI-lexandre/);
  const reply=profileReply(q,context.subject);
  assert.match(reply.content,/AI-lexandre.*retrieval/);
  assert.equal(reply.projectsUsed[0].publicUrl,'/work/#ai-lexandre');
  assert.match(profileReply('When can you start?').content,/February 2027/);
  assert.match(profileReply('Quand peux-tu commencer ?').content,/février 2027/);
});

test('calendar metadata and engineering follow-ups stay separate from unrelated interview topics',()=>{
  const turn=(q,p)=>conversationTurn(q,p,new Date(),true);
  const event=turn('What event caused the conflict?');
  assert.match(event.content,/neither event titles nor availability/);
  assert.match(turn('Can it read event titles?',event).content,/busy intervals/);
  assert.match(conversationTurn('Does it see meeting names?').content,/no access/);
  const miss=turn('Show a failed Condorchito run');
  const risk=turn('What would you change before a real booking?',miss);
  assert.match(risk.content,/approval/);
  assert.match(turn('What would you test next to avoid the wrong time?',risk).content,/proposed tests/);
  assert.equal(turn('What would you improve at Tiffany?',risk),null);
  assert.equal(turn('Can we meet on Tuesday at 2pm?',risk).check,true);
});
