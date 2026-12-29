// Local regression on the archived synthetic dialogue. Never open the live
// broker or generate answers. Old replies are inputs, not new observations.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { dispatchInterview, interviewContext, interviewRequest } from '../../interview/interview-context.js';
import { InterviewRequestSchema } from '../../apps/interview-api/dist/schemas.js';
import { createInterviewService } from '../../apps/interview-api/dist/services/interview-service.js';
import { loadConfig } from '../../apps/interview-api/dist/config.js';
import { generationMessages } from '../../apps/interview-api/dist/services/openai-service.js';
import { retrievalMode } from '@portfolio/interview-core';

const folder=resolve(process.argv[2]||'../AI-lexandre-interviews/semantic');
const read=name=>JSON.parse(readFileSync(resolve(folder,name),'utf8'));
const hash=createHash('sha256');
const service=createInterviewService({...loadConfig(),useMockResponses:true},{
  async generate(){throw Error('Generation forbidden in offline replay')}
});
const stats={questions:0,oldModelTurns:0,oldLocalTurns:0,publicNow:0,priorVisitorOpportunities:0,
  archivedRetained:0,retained:0,fullRecentWindows:0,windows:0,screenedAnswers:0,requestsMissingVisitor:0,
  changedDispatch:0,generations:0};
const modes=new Set(),sizes=[];
for(let id=1;id<=10;id++){
  const history=[];
  for(const row of read(id+'.json')){
    stats.questions++;
    hash.update(JSON.stringify([id,row.turn,row.q,row.a]));
    const local=dispatchInterview(row.q,history);
    if(Boolean(row.ui)!==Boolean(local))stats.changedDispatch++;
    if(row.ui)stats.oldLocalTurns++;
    else stats.oldModelTurns++;
    if(local)continue;
    stats.publicNow++;
    // A formerly local question has no real generated answer to append.
    // Assess dispatch only for that question and any subsequent local turn.
    if(row.ui)continue;
    const params=InterviewRequestSchema.parse(interviewRequest(row.q,interviewContext(history,row.q)));
    const input=await service.prepareQuestion(params);
    assert.equal(input.role.id,'auto');
    modes.add(retrievalMode(input.evidence));
    sizes.push(JSON.stringify(generationMessages(input)).length);
    const previous=history.filter(m=>m.role==='user');
    const quotes=new Map(input.journal.earlier.map(e=>[e.turn,e.text]));
    const start=input.turn-input.history.length/2;
    for(let i=0;i<input.history.length;i+=2)quotes.set(start+i/2,input.history[i].content);
    const kept=previous.filter((m,i)=>quotes.get(i+1)===m.content).length;
    stats.priorVisitorOpportunities+=previous.length;
    stats.archivedRetained+=row.local.history/2+row.local.earlierTurns.length;
    stats.retained+=kept;
    if(kept!==previous.length)stats.requestsMissingVisitor++;
    if(previous.length>=4){
      stats.windows++;
      const recent=history.slice(-8);
      if(input.history.length===8 && recent.every((m,i)=>m.content===input.history[i].content))stats.fullRecentWindows++;
    }
    const answer={role:'assistant',content:row.a,origin:row.origin,citations:row.citations,
      memoryState:row.memoryState,projectsUsed:row.sources};
    history.push({role:'user',content:row.q},answer);
    if(interviewContext(history,'Continue').history.length===0)stats.screenedAnswers++;
  }
}
assert.equal(hash.digest('hex'),read('metrics.json').audit.transcriptSha256,'Archive digest changed');
sizes.sort((a,b)=>a-b);
console.log(JSON.stringify({stats,modes:[...modes],nativeCharacters:{
  median:(sizes[Math.floor((sizes.length-1)/2)]+sizes[Math.floor(sizes.length/2)])/2,
  p95:sizes[Math.ceil(.95*sizes.length)-1]
}},null,2));
