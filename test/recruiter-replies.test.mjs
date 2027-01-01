import assert from 'node:assert/strict';
import test from 'node:test';
import {portfolioDemos, recruiterReplies, requestedArtifact} from '../interview/v36/recruiter-replies.js';

test('direct portfolio requests can open published artifacts', () => {
  for (const text of ['Show projects', 'Can I see his projects?']) {
    assert.equal(requestedArtifact(text), 'projects');
  }
  for (const text of ['Résumé', 'Can I download your CV?', 'Please share your resume.']) {
    assert.equal(requestedArtifact(text), 'resume');
  }
});

test('substantive questions stay in the interview', () => {
  for (const text of ['What have you built?', 'Explain the second project', 'Show me your projects using NLP', 'Resume the interview', 'Can you review my résumé?', 'Can I see your résumé and discuss CHANEL?', 'Tomorrow You', 'What did you build for Tomorrow You?', 'Can I see the Tomorrow You demo and ask about its architecture?']) {
    assert.equal(requestedArtifact(text), null);
  }
});

test('direct Tomorrow You link requests open the interview-first walkthrough', () => {
  for (const text of [
    "Can I get the Tomorrow’s You link?",
    "Can I have the Tomorrow's You link?",
    "What's the link to Tomorrow You?",
    'Could you send me the link for the Tomorrow You demo, please?',
    'Can I try the scripted Tomorrow You demo?',
    'Where can I find the Tomorrow You demo?',
    'Tomorrow-you demo URL'
  ]) {
    assert.equal(requestedArtifact(text), 'tomorrow-you-demo', text);
  }
  assert.equal(requestedArtifact('Could you send me the link?', 'Tomorrow You'), 'tomorrow-you-demo');
  assert.equal(new URL(portfolioDemos['tomorrow-you-demo'].url).pathname, '/tomorrow-you-maintenance.html');
  assert.equal(portfolioDemos['tomorrow-you-demo'].tryUrl, 'https://tomorrow-you-production.up.railway.app/');
  assert.match(recruiterReplies['tomorrow-you-demo'].content, /links to the live interview/);
  assert.equal(requestedArtifact('Could you send me the link?', 'CHANEL'), null);
});

test('Zeit demo link requests work by name and in a Zeit follow-up', () => {
  for (const text of [
    'Can I get the Zeit demo link?',
    'Could you send me the link to Zeit?',
    'Where can I try the live Zeit demo?',
    'Zeit scheduling demo URL',
    'link me t zeit',
    'Can I try Zeit out?'
  ]) {
    assert.equal(requestedArtifact(text), 'zeit-demo', text);
  }
  assert.equal(requestedArtifact('Could you send me the link?', 'Zeit'), 'zeit-demo');
  assert.equal(requestedArtifact('How does Zeit handle an unscheduled task?', 'Zeit'), null);
  assert.equal(requestedArtifact('Can I see the Zeit demo and ask how the solver works?', 'Zeit'), null);
});

test('the reported project discovery and link follow-ups select real demos', () => {
  // Open-ended project questions go to the interview service.
  assert.equal(requestedArtifact('Can you talk about your projects ?'), null);
  assert.equal(requestedArtifact('what about project i could tryout myself'), 'demos');
  assert.equal(requestedArtifact('give me a link'), 'demos');
  assert.equal(requestedArtifact('i wanna try it out', 'Zeit'), 'zeit-demo');
  assert.equal(requestedArtifact('you only give me the generic page', 'Zeit'), 'zeit-demo');
  assert.equal(requestedArtifact('yes', undefined, {
    question: 'link me t zeit',
    answer: 'If you want, I can also point you to the specific project page from that site.'
  }), 'zeit-demo');
  assert.equal(requestedArtifact('yes', 'Zeit', {
    answer: 'Would you like to hear more about the solver?'
  }), null);
});
