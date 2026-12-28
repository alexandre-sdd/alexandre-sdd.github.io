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
