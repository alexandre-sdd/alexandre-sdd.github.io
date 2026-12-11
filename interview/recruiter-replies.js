// Direct requests for existing portfolio material can be answered even when
// the interview service is asleep. Keep analytical and mixed questions on the API.
export const portfolioDemos = {
  'tomorrow-you-demo': {
    title: 'Tomorrow You',
    url: 'https://alexandre-sdd.github.io/tomorrow-you-maintenance.html',
    label: 'See the interview-first journey'
  },
  'zeit-demo': {
    title: 'Zeit',
    url: 'https://zeit-project-production.up.railway.app/',
    label: 'Open the live Zeit demo'
  }
};

export function requestedArtifact(question, activeSourceTitle) {
  const text = question.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[’']/g, "'").trim().replace(/[?.!]+$/g, '')
    .replace(/^please\s+|[, ]+please$/g, '').trim();
  if (/^what (?:have you|has (?:he|alexandre)) (?:built|made)$/.test(text)) return 'projects';
  if (/^what projects (?:have you|has he) (?:built|worked on)$/.test(text)) return 'projects';

  const subject = text
    .replace(/^(?:(?:can|could|may) i |i(?:'d like| want) to )(?:see|view|read|get|have|browse|download) /, '')
    .replace(/^(?:(?:can|could|would) you )?(?:show|send|give|share|provide)(?: me)? /, '')
    .replace(/^(?:open|download|view|browse) /, '')
    .replace(/^(?:some of |a few of )?(?:your|his|the|a|alexandre's) /, '');
  if (/^(?:resume|cv)$/.test(subject)) return 'resume';
  if (/^(?:(?:selected|featured|some) )?projects$/.test(subject)) return 'projects';

  const demoSubject = subject
    .replace(/^(?:what(?:'s| is)|where(?:'s| is)) (?:the )?/, '')
    .replace(/^(?:(?:how|where) )?(?:(?:can|could|may) i |(?:can|could|would) you )?(?:try|play|open|visit|access|see|get|find|link me to) (?:the )?/, '')
    .replace(/\btomorrow(?:'?s)?[\s-]+you\b/g, 'tomorrow you');
  const namedDemo = demoSubject.match(/^(?:(?:demo )?(?:link|url) (?:(?:to|for|of) )?(?:the )?)?(?:(?:public|live|scripted|guided|scheduling) )*(tomorrow you|zeit)(?: (?:(?:public|live|scripted|guided|scheduling) )*demo)?(?: (?:link|url))?$/);
  const asksForDemo = /\b(?:demo|link|url|try|play|open|visit|access)\b/.test(text) ||
    /^(?:can|could|may) i (?:see|get|find|view)\b/.test(text);
  const contextualLink = /^(?:demo )?(?:link|url)(?: (?:to|for) (?:it|that|the demo))?$/.test(demoSubject);
  const demoTitle = namedDemo && asksForDemo ? namedDemo[1] : contextualLink && activeSourceTitle?.toLowerCase();
  return Object.keys(portfolioDemos).find(id => portfolioDemos[id].title.toLowerCase() === demoTitle) ?? null;
}

export const recruiterReplies = {
  projects: {
    content: 'Here are three examples of my work: anomaly detection at CHANEL, scheduling with Zeit, and voice AI in Tomorrow You.',
    followUps: ['Why did CHANEL need two anomaly detectors?', 'What happens when Zeit can’t fit a task?']
  },
  resume: {
    content: 'Here’s my résumé. You can read it here or save the PDF.',
    followUps: ['Walk me through your experience.', 'What did you work on at Tiffany?']
  },
  'tomorrow-you-demo': {
    content: 'Here’s how Tomorrow You goes from your interview to personalized futures, a conversation, and a branch based on your decision. The walkthrough shows a fictional test case and links to the live interview for visitors with an invite code.',
    followUps: ['How does Tomorrow You work?', 'What did you build for Tomorrow You?']
  },
  'zeit-demo': {
    content: 'Here’s the live Zeit demo. You can try fitting tasks into a week around fixed events.',
    followUps: ['What happens when Zeit can’t fit a task?', 'How does Zeit generate a schedule?']
  }
};
