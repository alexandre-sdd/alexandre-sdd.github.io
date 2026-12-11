import assert from 'node:assert/strict';
import test from 'node:test';
import {requestedArtifact} from '../interview/recruiter-replies.js';

test('direct portfolio requests can open published artifacts', () => {
  for (const text of ['Show projects', 'What have you built?', 'Can I see his projects?']) {
    assert.equal(requestedArtifact(text), 'projects');
  }
  for (const text of ['Résumé', 'Can I download your CV?', 'Please share your resume.']) {
    assert.equal(requestedArtifact(text), 'resume');
  }
});

test('substantive questions stay in the interview', () => {
  for (const text of ['Explain the second project', 'Show me your projects using NLP', 'Resume the interview', 'Can you review my résumé?', 'Can I see your résumé and discuss CHANEL?']) {
    assert.equal(requestedArtifact(text), null);
  }
});
