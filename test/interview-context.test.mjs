import {reviewClaims,deltas} from '../interview/checks.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileReply,interviewContext,modelQuestion,interviewRequest} from '../interview/interview-context.js';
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
  assert.equal(result.history.length,0); // Generated claims are not forwarded.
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

test('questions about a layout do not imply a playback command',()=>{
  const question='What did Condorchito see on the Cards layout?';
  assert.equal(conversationTurn(question),null);
  assert.equal(conversationTurn('Why is a different layout harder?',{topics:['condorchito']}),null);
  assert.match(context([],question).conversationSummary,/zero inference/);
  assert.equal(conversationTurn('Show me a different layout',{topics:['condorchito']}).run,'cards');
});

test('paired history keeps generated claims out of portfolio notes and resets on topic switch',()=>{
  const history=Array.from({length:6},()=>[
    {role:'user',content:'what about the interface?'},
    {role:'assistant',content:'unverified claim',topics:['luma']}
  ]).flat();
  const next=context(history,'Did the bulb respond?');
  assert.equal(next.history.length,8);
  assert.deepEqual(next.history.map(t=>t.role),['user','assistant','user','assistant','user','assistant','user','assistant']);
  assert.doesNotMatch(next.conversationSummary,/unverified claim/);
  assert.match(next.conversationSummary,/Matter subscriptions/);
  const switched=context(history,'Tell me about the NBA project');
  assert.equal(switched.history.length,2);
  assert.equal(switched.scope[0].id,'nba-scheduling');
  assert.doesNotMatch(switched.conversationSummary,/unverified claim/);
  assert.ok(next.conversationSummary.length<=1500);
});

test('comparison attributes come from records and measured changes use like units',()=>{
  const scope=context([],'Compare Tomorrow You and AI-lexandre.').scope;
  assert.match(context([{role:'assistant',content:'Two tools',topics:scope.map(d=>d.id)}],'Which handles speech?').conversationSummary,/voice → Tomorrow You/);
  assert.deepEqual(deltas('from 1,000.2 km to 980.1 km'),['Observed change -20.1 km']);
  assert.deepEqual(deltas('from 13 km to 15 kg'),[]);
  const nba=context([],'How did the NBA distances change?');
  assert.match(nba.conversationSummary,/-675.6 km/);
  assert.equal(reviewClaims('Yes, so it did not increase.',nba.scope).length,1);
  assert.equal(reviewClaims('The gap was 89.2%.',nba.scope).length,1);
  assert.deepEqual(reviewClaims('The gap was 4.91%.',nba.scope),[]);
});

test('comparison narrows retrieval on unique support and still remembers both entries',()=>{
  const pair=context([],'Compare Tomorrow You and AI-lexandre.');
  const q=context([{role:'assistant',content:'two tools',topics:pair.topics}],'Which one supports audio?');
  assert.deepEqual(q.scope.map(d=>d.id),['tomorrow-you']);
  assert.deepEqual(q.topics,pair.topics);
  const next=context([{role:'assistant',content:'one tool',topics:q.topics}],'And the latter?');
  assert.equal(next.scope[0].id,'ai-lexandre');
});

const pair=(q,a,extra={})=>[{role:'user',content:q},{role:'assistant',content:a,...extra}];
test('interview brief and correction survive four exchanges and drop on role replacement',()=>{
  const messages=[...pair('We need a retail planner','claimed 900 hires'),
    ...pair('Actually, part time only','Understood'),
    ...Array.from({length:8},()=>pair('Tell me more','unverified answer')).flat()];
  const next=context(messages,'What about fit?');
  assert.match(next.conversationSummary,/retail planner.*part time only/);
  assert.doesNotMatch(next.conversationSummary,/900 hires|unverified answer/);
  assert.equal(next.history.length,8);
  const change=context(messages,'Different role, what about finance?');
  assert.equal(change.history.length,0);
  assert.doesNotMatch(change.conversationSummary,/retail planner|part time only/);
  assert.equal(interviewContext(messages,'Why?',3,docs).history.length,2);
  assert.equal(interviewContext(messages,'Why?',0,docs).history.length,0);
});
test('private or unfinished answers also exclude their questions',()=>{
  const messages=[...pair('We need an engineer','Okay'),
    ...[{handoff:'live'},{artifact:'demo'},{interrupted:true},{isStreaming:true},{contact:true}]
      .flatMap(extra=>pair('We need secret data','secret reply',extra))];
  const next=context(messages,'So?');
  assert.equal(next.history.length,2);
  assert.doesNotMatch(JSON.stringify(next),/secret/);
});
test('zoom out from a project and enforce request limits even for long answers',()=>{
  const history=Array.from({length:8},()=>pair('We need '+ 'a'.repeat(1500),'b'.repeat(3000),{topics:['luma']})).flat();
  const next=context(history,'What about fit for our role overall?');
  assert.equal(next.scope.length,0);
  assert.ok(next.history.every(t=>t.content.length<=2000));
  assert.ok(next.conversationSummary.length<=1500);
  assert.doesNotMatch(next.conversationSummary,/CUIMC|Expected Dec 2026/);
  assert.match(context(history,'What did you study?').conversationSummary,/Expected Dec 2026/);
});
test('a generic profile field cannot pull a follow-up away from the product',()=>{
  const past=pair('What did you build?', 'LinkedIn Note Copilot');
  const next=context(past,'What if the profile is empty?');
  assert.equal(next.scope[0].id,'linkedin-note-copilot');
  assert.equal(next.history.length,2);
});
test('resolve a list in answer order and reopen search for a role or domain change',()=>{
  const past=pair('Give me examples','Luma, AI-lexandre and Zeit');
  assert.equal(context(past,'That last one?').scope[0].id,'zeit-project');
  assert.equal(context(past,'Could you help our buyers forecast demand in retail?').scope[0].id,'tiffany');
  assert.equal(context(past,'Can you show a non-medical scheduling example?').scope[0].id,'nba-scheduling');
  assert.equal(context(past,'Where did you study?').scope.length,0);
});
test('callbacks bring the actual job description and refinement back in order',()=>{
  const past=[
    ...pair('We need a platform engineer','Unknown fit.'),
    ...pair('We also need support tooling','Second opening.'),
    ...Array.from({length:6},(_,i)=>pair('Example '+i,'Response '+i)).flat()];
  const next=context(past,'Compare the first opening to the second.');
  assert.deepEqual(next.history.filter(t=>t.role==='user').map(t=>t.content),
    ['We need a platform engineer','We also need support tooling','Example 4','Example 5']);
  assert.equal(next.scope.length,0);
  assert.equal(context(past,'Different role, what did I say?').history.length,0);
});
test('source changes follow employer evidence rather than the most recent generated suggestion',()=>{
  const past=pair('Curious about healthcare','CUIMC');
  assert.equal(context(past,'Any stakeholder interviews?').scope[0].id,'nantes');
  assert.equal(context(past,'And corporate finance?').scope[0].id,'chanel-europe-analytics-pipeline');
  assert.equal(context(past,'Anything I could use at home?').scope[0].id,'luma');
});
test('recall separates interviewer requirements and negations from prior suggestions',()=>{
  const past=[...pair('We cannot sponsor.','Sponsorship is offered.'),
    ...pair('Our team needs designers.','I would fit.'),
    ...pair('We no longer use spreadsheets.','You use spreadsheets.')];
  const next=context(past,'What did I originally say about our team?');
  assert.match(next.conversationSummary,/cannot sponsor.*needs designers.*no longer use spreadsheets/);
  assert.doesNotMatch(next.conversationSummary,/is offered|I would fit|You use spreadsheets/);
  assert.ok(next.conversationSummary.length<=1500);
});
test('a stated job steers the default, not a manual choice or generated title',()=>{
  const past=[...pair('We need an operations researcher','My AI engineer work'),
    ...Array.from({length:6},()=>pair('Could you clarify?','Hiring a data scientist')).flat()];
  const next=context(past,'How does this apply to my original role?');
  assert.equal(interviewRequest('Why?',next).roleId,'optimization-analytics');
  assert.equal(interviewRequest('Why?',next,'ai-engineer',true).roleId,'ai-engineer');
  assert.equal(interviewRequest('Why?',next,'research-engineer').roleId,'research-engineer');
  assert.equal(context(past,'Different role, we need an ML engineer').roleHint,'ml-engineer');
  assert.equal(context(pair('What is this?','We need a data scientist'),'Why?').roleHint,undefined);
});
test('a job comparison never silently selects one of the openings',()=>{
  const past=pair('We have a graduate analyst job and a lead position.','The lead position.');
  const next=context(past,'What about my two openings?');
  const body=interviewRequest(modelQuestion('What about my two openings?',next),next);
  assert.equal(next.roleHint,undefined);
  assert.match(body.conversationSummary,/graduate analyst job and a lead position/);
  assert.match(body.question,/including negatives/);
  assert.equal(body.history.length,2);
});
