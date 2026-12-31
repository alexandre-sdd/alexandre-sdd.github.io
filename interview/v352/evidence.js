import {evidenceUrl} from '../urls.js?v=3.5';

const list = value => Array.isArray(value) ? value : [];

// Apply the same boundary to completed streams and restored sessions. Retrieval
// candidates, previous turns and rejected passages cannot authorize a card.
export function nativeAnswerDetails(answer, origin) {
  const withheld = answer.unanswered === true || answer.grounding === 'withheld' || ['fallback','connection'].includes(answer.origin);
  const citations = withheld ? [] : list(answer.citations).filter(c =>
    (typeof c?.title === 'string' || (c?.title == null && typeof c?.citationLabel === 'string')) && typeof c.publicUrl === 'string' &&
    ['id','sourceType','section','projectId','citationLabel','excerpt'].every(key => c[key] == null || typeof c[key] === 'string') &&
    evidenceUrl(c.publicUrl, origin));
  const complete = citations.length > 0 && answer.grounding !== 'partial';
  const recentSources = list(answer.memoryState?.recentSources).filter(source =>
    source?.title && citations.some(c => c.title === source.title && c.sourceType === source.sourceType)
  );
  return {
    checks: list(answer.checks).filter(v => typeof v === 'string'),
    grounding: answer.grounding,
    citations,
    profileSources: withheld ? [] : list(answer.profileSources).filter(note =>
      typeof note?.id === 'string' && note.id.startsWith('bio:') && typeof note.text === 'string'
    ),
    projectsUsed: [],
    memoryState: answer.memoryState && {...answer.memoryState, recentSources},
    offerReplay: citations.some(c => c.projectId === 'condorchito'),
    related: complete ? list(answer.related).filter(item =>
      item?.id && citations.some(c => c.id === item.id && c.publicUrl === item.publicUrl)
    ) : [],
    followUps: complete ? list(answer.followUps).filter(text => typeof text === 'string' && text.trim()) : []
  };
}
