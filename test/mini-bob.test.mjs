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
import {labLink} from '../interview/mini-bob.js';
const turn=(text,prior)=>conversationTurn(text,prior,new Date('2026-12-28T08:00:00Z'));

test('a recruiter can ask for a meeting and refine a time without repeating it',()=>{
  const question=turn('Could we meet next week?');
  assert.equal(question.handoff,'demo');
  assert.equal(question.proposal,undefined);
  const day=turn('Tuesday',question);
  assert.match(day.content,/What time/);
  const time=turn('2 pm',day);
  assert.equal(time.proposal,'Tuesday, Jan 5, 2027 · 14:00–14:30 UTC');
  const moved=turn('What about Thursday instead?',time);
  assert.equal(moved.proposal,'Thursday, Jan 7, 2027 · 14:00–14:30 UTC');
  assert.equal(turn('At 3:15 pm?',moved).slot.from,'15:15');
  assert.equal(turn('What did you build at CHANEL?',moved),null);
  assert.equal(turn('Tuesday at 2pm'),null);
});
test('simulated starts must fit entirely inside a UTC time range',()=>{
  assert.equal(turn('Schedule a meeting on Friday from 10:00 to 10:20').proposal,undefined);
  assert.equal(turn('Schedule a meeting on Friday at 18:00').proposal,undefined);
  assert.equal(turn('Can we meet on Friday at 2 pm EST?').proposal,undefined);
  assert.equal(turn('Can we meet on Saturday at 10:30?').proposal,undefined);
  assert.equal(turn('Can we meet on 2026-12-29 at 10:30?').proposal,undefined);
  assert.match(turn('Can we meet on Friday from 10:04 to 10:52?').proposal,/10:15–10:45/);
});
test('replays support conversational follow-ups but leave portfolio questions alone',()=>{
  const show=turn('Who is Condorchito?');
  assert.equal(show.run,'column');
  assert.equal(turn('Show another layout',show).run,'cards');
  const miss=turn('Show me a failed run',show);
  assert.equal(miss.run,'time');
  assert.match(turn('Why did it fail?',miss).content,/scrolling/);
  assert.match(turn('How did you build it?',show).content,/Playwright/);
  assert.equal(turn('What happens when Zeit fails?',show),null);
  assert.equal(turn('Is Alexandre available for a full-time job?',show),null);
  assert.equal(turn('What did you do at Tiffany?',show),null);
});
test('only structured scheduling fields reach the lab',()=>{
  const answer=turn('Condorchito, book a meeting Tuesday 9:15 to 12:00 with private notes');
  assert.equal(labLink(answer.slot),'/booking/journey.html#sandbox?week=2027-01-04&days=Tuesday&from=09%3A15&to=12%3A00');
});
test('the conversation offers evidence and leaves confirmation with the recruiter',()=>{
  assert.equal(turn('Can we talk about your background?'),null);
  assert.equal(turn('Show me a browser agent in action').run,'column');
  const appointment=turn('Can we meet on Tuesday at 2pm?');
  assert.match(turn('Book it',appointment).content,/Nothing has been booked/);
  assert.equal(turn('What about 25:00?',appointment).proposal,undefined);
  assert.equal(turn('How about Friday from 2 to 4pm?',appointment).proposal,undefined);
});
