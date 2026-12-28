import {appendFileSync,mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

// Build events from typed fields only. Never serialize task text, predictions,
// private schedule values, browser URLs, error bodies or screenshot paths.
export function traceRun(model,meta={},sink){
 const id=randomUUID(),start=performance.now();
 const file='booking/local/traces/'+id+'.jsonl';
 if(!sink){
  mkdirSync('booking/local/traces',{recursive:true,mode:0o700});
  sink=row=>appendFileSync(file,JSON.stringify(row)+'\n',{mode:0o600});
 }
 let seq=0, calls=0;
 const elapsed=()=>Math.round(performance.now()-start);
 function event(type,fields={}){
  sink({v:1,id,model,seq:seq++,at:new Date().toISOString(),elapsedMs:elapsed(),type,...fields});
 }
 event('start',meta);
 return {id,event,wrap(engine){
  return {model,async predict(image,task,mode=false){
   const call=++calls,t=performance.now();
   event('inference.start',{call,mode:mode||'point'});
   try{
    const result=await engine.predict(image,task,mode);
    const invalid=result.action==='invalid'||result.action==='INVALID'||result.value===null||result.labels?.length===0;
    event('inference.end',{call,wallMs:Math.round(performance.now()-t),inferenceMs:result.ms??null,
      waitMs:result.waitMs??0,inputTokens:result.inputTokens??null,outputTokens:result.outputTokens??null,
      peakMB:result.peakMB??null,invalid});
    return result;
   }catch(error){
    event('inference.error',{call,wallMs:Math.round(performance.now()-t),code:error.holoCode||'worker_error'});
    throw error;
   }
  }};
 }};
}
