// Local-only adapter. The browser and the private evaluation harness both use
// this exact preparation step. It cannot call a model or read a calendar.
import {loadConfig} from '../apps/interview-api/dist/config.js';
import {InterviewRequestSchema} from '../apps/interview-api/dist/schemas.js';
import {createInterviewService} from '../apps/interview-api/dist/services/interview-service.js';
import {railwayEnvelope} from '../apps/interview-api/dist/services/railway-envelope.js';
import {checkClaims} from '../apps/interview-api/dist/services/grounding.js';
import {retrievalMode,loadGeneratedCorpus} from '@portfolio/interview-core';

const service=createInterviewService({...loadConfig(),useMockResponses:true},{
  async generate(){throw Error('Local bridge has no provider')}
});

export async function prepareRailway(body, observe=()=>{}) {
  const params=InterviewRequestSchema.parse(body);
  const started=performance.now();
  const input=await service.prepareQuestion(params);
  const {body:wire,sent,labelsOnly,hints,earlierTurns,omitted}=railwayEnvelope(input);
  observe({
    ms:Math.round(performance.now()-started),mode:retrievalMode(input.evidence),
    history:input.history.length,turn:input.turn,references:input.journal.references,
    older:input.journal.earlier.map(e=>e.turn),earlierTurns,omitted,sent,labelsOnly,hints,
    candidates:input.evidence.map(({chunk,score,reasons})=>({id:chunk.id,score,reasons})),
    chars:JSON.stringify(wire).length
  });
  return wire;
}

// Preserve the actual remote answer and source list. Independently warn
// about references we cannot match locally, without presenting a local
// retrieval candidate as a document used by the remote model.
export function reviewRailway(body){
  const chunks=loadGeneratedCorpus().chunks;
  let rest='';
  function emit(line,controller){
    if(line.startsWith('data:')){
      const event=JSON.parse(line.slice(5));
      if(event.type==='done'){
        const p=event.payload;
        const citations=p.citations??[];
        const records=citations.flatMap(c=>chunks.find(r=>r.id===c.id&&r.title===c.title&&
          r.section===c.section&&r.publicUrl===c.publicUrl)??[]);
        p.checks=[...new Set([...(p.checks??[]),...checkClaims(p.answer,records,records.length!==citations.length)])];
        if(p.checks.length)p.confidence='low';
        line='data: '+JSON.stringify(event);
      }
    }
    controller.enqueue(line+'\n');
  }
  return body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream({
    transform(part,controller){
      const lines=(rest+part).split(/\r?\n/);
      rest=lines.pop();
      if(rest.length>1_000_000)throw Error('Unexpected SSE size');
      for(const line of lines)emit(line,controller);
    },
    flush(controller){if(rest)emit(rest,controller)}
  })).pipeThrough(new TextEncoderStream());
}
