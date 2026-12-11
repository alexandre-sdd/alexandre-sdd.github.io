// Direct requests for existing portfolio material can be answered even when
// the interview service is asleep. Keep analytical and mixed questions on the API.
export function requestedArtifact(question) {
  const text = question.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[’']/g, "'").trim().replace(/[?.!]+$/g, '')
    .replace(/^please\s+|[, ]+please$/g, '').trim();
  if (/^what (?:have you|has (?:he|alexandre)) (?:built|made)$/.test(text)) return 'projects';
  if (/^what projects (?:have you|has he) (?:built|worked on)$/.test(text)) return 'projects';

  const subject = text
    .replace(/^(?:(?:can|could|may) i |i(?:'d like| want) to )(?:see|view|read|get|browse|download) /, '')
    .replace(/^(?:(?:can|could|would) you )?(?:show|send|give|share)(?: me)? /, '')
    .replace(/^(?:open|download|view|browse) /, '')
    .replace(/^(?:some of |a few of )?(?:your|his|the|a|alexandre's) /, '');
  if (/^(?:resume|cv)$/.test(subject)) return 'resume';
  if (/^(?:(?:selected|featured|some) )?projects$/.test(subject)) return 'projects';
  return null;
}

export const recruiterReplies = {
  projects: {
    content: 'Here are three examples of my work: anomaly detection at CHANEL, scheduling with Zeit, and voice AI in Tomorrow You.',
    followUps: ['Why did CHANEL need two anomaly detectors?', 'What happens when Zeit can’t fit a task?']
  },
  resume: {
    content: 'Here’s my résumé. You can read it here or save the PDF.',
    followUps: ['Walk me through your experience.', 'What did you work on at Tiffany?']
  }
};
