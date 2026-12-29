import test from 'node:test';
import assert from 'node:assert/strict';
import {bobCommand,addressedToBob,preferences,schedulingIntent} from '../interview/mini-bob.js';
import {requestedArtifact} from '../interview/recruiter-replies.js';
import {readFileSync,existsSync} from 'node:fs';

test('Bob commands preserve existing portfolio tools and leave analytical questions alone',()=>{
  assert.equal(requestedArtifact(addressedToBob('Mini-Bob, show me your projects')),'projects');
  assert.equal(requestedArtifact(addressedToBob('Bob, show me your resume')),'resume');
  assert.equal(schedulingIntent('How does Zeit schedule an interview?'),null);
  assert.equal(schedulingIntent('Explain the appointment model'),null);
  assert.equal(schedulingIntent('Bob, show me the booking demo'),'replay');
  assert.equal(schedulingIntent('Mini Bob, trouve-moi un entretien lundi'),'live');
  assert.equal(schedulingIntent('Could you schedule a meeting?'),'live');
});
test('UTC preferences across years and ISO dates stay within demo weeks',()=>{
  const weeks=['2026-12-28','2027-01-04'];
  assert.deepEqual(preferences('Friday or Tuesday, week of 2026-12-28 from 9:15 to 12:30',weeks),{
    monday:weeks[0],days:['Tuesday','Friday'],from:'09:15',to:'12:30'
  });
  assert.deepEqual(preferences('2027-01-01 at 12:00',weeks),{monday:weeks[0],days:['Friday'],from:'12:00',to:'12:00'});
  assert.equal(preferences('2027-02-01 at 33:22',weeks).monday,undefined);
  assert.deepEqual(preferences('vendredi et lundi',weeks).days,['Monday','Friday']);
});
test('every public replay has its actual screenshot and ordered steps',()=>{
  const root='booking/results/journey/';
  const rows=JSON.parse(readFileSync(root+'tests.json'));
  assert.ok(rows.length);
  for(const row of rows){
    assert.match(row.id,/^[a-f0-9-]{36}$/);
    assert.ok(row.steps.length);
    row.steps.forEach((s,i)=>{
      assert.equal(s.n,i);
      assert.ok(existsSync(root+row.id+'/'+i+'.png'));
    });
  }
});

test('only an explicit call opens the agent',()=>{
  for(const text of ['Could you schedule a meeting?', 'Is Mini-Bob available?', 'How do you schedule an interview?', 'Tell me about Bob'])assert.equal(bobCommand(text),null);
  for(const text of ['Call Mini-Bob','@Mini-Bob','Appelle Mini Bob','Bob!'])assert.equal(bobCommand(text),'open');
  assert.equal(bobCommand('Ask Mini-Bob to book an interview'),'live');
  assert.equal(bobCommand('@Mini-Bob, show me the booking demo'),'replay');
});

test('full name and simulator requests route locally without hijacking normal questions',()=>{
  assert.equal(bobCommand('Call Condorchito'),'open');
  assert.equal(bobCommand('Condorchito, check my calendars'),'live');
  assert.equal(bobCommand('@Condorchito, schedule an interview on Tuesday'),'live');
  assert.equal(bobCommand('mini bob, open the simulator'),'demo');
  assert.equal(bobCommand('Condorchito, simulator'),'demo');
  assert.equal(bobCommand('Who is Condorchito?'),null);
  assert.equal(bobCommand('CondorchitoPlus, simulator'),null);
});

import {conversationTurn} from '../interview/condorchito-chat.js';
const turn=(text,prior)=>conversationTurn(text,prior,new Date('2026-12-28T08:00:00Z'));

test('public meeting requests are private and cannot run a simulation or live check',()=>{
  let prior;
  for(const text of ['Could we meet next week?', 'Tuesday', '2 pm', 'What about Thursday instead?', 'Yes', 'Show my résumé']){
    prior=turn(text,prior);
    assert.equal(prior.handoff,'private');
    assert.equal(prior.check,undefined);
    assert.equal(prior.slot,undefined);
    assert.equal(prior.proposal,undefined);
  }
  assert.equal(turn('Condorchito, open the simulator').handoff,'lab');
  assert.equal(turn('What did you build at CHANEL?'),null);
});
test('simulator remains isolated to the lab and accepts no chat parameters',()=>{
  assert.doesNotMatch(readFileSync('interview/condorchito-chat.js','utf8'), /simulation.js|simulate\(/);
  assert.doesNotMatch(readFileSync('interview/app.js','utf8'), /simulation.js|simulate\(|labLink\(/);
  assert.match(readFileSync('booking/journey.html','utf8'), /simulation.js/);
  assert.match(readFileSync('interview/app.js','utf8'), /'\/booking\/journey.html#sandbox'/);
});
test('replays support conversational follow-ups but leave portfolio questions alone',()=>{
  const show=turn('Watch Condorchito');
  assert.equal(show.run,'column');
  assert.equal(turn('Show another layout',show).run,'cards');
  const miss=turn('Show me a failed run',show);
  assert.equal(miss.run,'time');
  assert.equal(turn('Why did it fail?',miss),null);
  assert.equal(turn('How did you build it?',show),null);
  assert.equal(turn('Who is Condorchito?'),null);
  assert.equal(turn('Is that live?',show).handoff,'about');
  assert.equal(turn('What happens when Zeit fails?',show),null);
  assert.equal(turn('Is Alexandre available for a full-time job?',show),null);
  assert.equal(turn('What did you do at Tiffany?',show),null);
});
test('meeting commands leave scheduling project and background questions alone',()=>{
  assert.equal(turn('Can we talk about your background?'),null);
  assert.equal(turn('Show me a browser agent in action').run,'column');
  assert.equal(turn('How do you schedule an interview?'),null);
  assert.equal(turn('Can you explain how scheduling works?'),null);
});
