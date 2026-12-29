import {evidenceUrl} from '../urls.js?v=3.1';

const list = value => Array.isArray(value) ? value : [];

// Apply the same boundary to completed streams and restored sessions. Retrieval
// candidates, previous turns and rejected passages cannot authorize a card.
export function nativeAnswerDetails(answer, origin) {
  const withheld = answer.grounding === 'withheld' || ['fallback','connection'].includes(answer.origin);
  const citations = withheld ? [] : list(answer.citations).filter(c => evidenceUrl(c?.publicUrl, origin));
  const complete = citations.length > 0 && answer.grounding !== 'partial';
  const recentSources = list(answer.memoryState?.recentSources).filter(source =>
    source?.title && citations.some(c => c.title === source.title && c.sourceType === source.sourceType)
  );
  return {
    grounding: answer.grounding,
    citations,
    projectsUsed: [],
    memoryState: answer.memoryState && {...answer.memoryState, recentSources},
    offerReplay: citations.some(c => c.projectId === 'condorchito'),
    related: complete ? list(answer.related).filter(item =>
      item?.id && citations.some(c => c.id === item.id && c.publicUrl === item.publicUrl)
    ) : [],
    followUps: complete ? list(answer.followUps).filter(text => typeof text === 'string' && text.trim()) : []
  };
}
