// Explicit, local-only evaluation. No listening socket, calendar or Railway.
import {existsSync, mkdirSync, writeFileSync, unlinkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {ids, read, write, openBudget} from './journal.mjs';
import {buildApp} from '../../apps/interview-api/dist/app.js';
import {loadConfig} from '../../apps/interview-api/dist/config.js';
import {createOpenAiInterviewService} from '../../apps/interview-api/dist/services/openai-service.js';
import {dispatchInterview, interviewContext, interviewRequest} from '../../interview/interview-context.js';
import {retrieveEvidence,retrievalMode,loadGeneratedCorpus} from '@portfolio/interview-core';

const model='gpt-5.4-mini', endpoint='https://api.openai.com/v1', cap=100;
const root='../AI-lexandre-interviews/native', queue=root+'/inbox';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const rev=git('rev-parse','HEAD');
const clean=()=>git('branch','--show-current')==='feat/semantic-interviews'&&git('rev-parse','HEAD')===rev&&!git('status','--porcelain');
const config={...loadConfig(),openaiModel:model,openaiBaseUrl:endpoint,useMockResponses:false,requestLogging:false,rateLimitMax:0};
const enabled=process.argv[2]==='--live-openai';
const corpus=loadGeneratedCorpus();
const mode=retrievalMode(await retrieveEvidence(corpus,'Portfolio overview'));
if(!enabled){
  console.log({rev,model,mode,keyConfigured:Boolean(config.openaiApiKey),clean:clean(),network:false});
  process.exit(0);
}
if(!clean()||!config.openaiApiKey||mode!=='e5-small-q8+bm25')throw Error('Missing local prerequisites');
mkdirSync(queue,{recursive:true});
const budget=openBudget(root);
const lock=queue+'/lock',ready=queue+'/ready';
const path=id=>root+'/'+id+'.json';
const rows=id=>existsSync(path(id))?read(path(id)):[];
let active,stop=false;
const save=()=>{const list=rows(active.id);list[active.turn-1]=active;write(path(active.id),list)};
async function direct(url,options){
  const body=JSON.parse(options.body);
  if(String(url)!==endpoint+'/responses'||options.method!=='POST'||body.model!==model||
     !body.stream||body.store!==false||!active||active.attempt||budget.count()>=cap||!clean())throw Error('Blocked');
  active.attempt=budget.reserve(active.id,active.turn);
  save();
  const response=await fetch(url,{...options,redirect:'error'});
  active.http=response.status;
  if(!response.ok){stop=true;return response}
  // Observe only model and cached usage metadata. Do not retain provider frames.
  const row=active;
  let buffer='';
  const tap=new TransformStream({transform(chunk,controller){
    buffer+=chunk;
    const lines=buffer.split('\n');buffer=lines.pop();
    for(const line of lines){
      if(!line.startsWith('data: {'))continue;
      const event=JSON.parse(line.slice(6));
      const snapshot=event.response?.model;
      if(snapshot){
        if(!/^gpt-5\.4-mini(?:-\d{4}-\d{2}-\d{2})?$/.test(snapshot))throw Error('Unexpected model');
        row.model=snapshot;
      }
      if(event.response?.usage)row.cachedTokens=event.response.usage.input_tokens_details?.cached_tokens;
      if(event.type==='response.output_text.delta'&&row.firstDeltaMs===undefined)row.firstDeltaMs=Date.now()-row.start;
    }
    controller.enqueue(chunk);
  }});
  return new Response(response.body.pipeThrough(new TextDecoderStream()).pipeThrough(tap).pipeThrough(new TextEncoderStream()),{headers:response.headers});
}
const app=buildApp(config,createOpenAiInterviewService(config,direct));
async function turn(id,prior,base){
  const {q,next}=read(base+'.ask');
  if(next!==prior.length+1||next>15||!q?.trim()||q.length>2000||!clean())throw Error('Invalid turn');
  if(prior.filter(r=>r.attempt).length>=10)throw Error('Interview budget closed');
  const history=[];
  for(const r of prior){
    if(r.returned){while(history.at(-1)?.handoff==='private')history.splice(-2);continue}
    const user={role:'user',content:r.q};
    if(r.ui)history.push({...user,local:true},r.ui);
    else if(r.a)history.push(user,{role:'assistant',content:r.a,origin:r.origin,citations:r.citations,
      memoryState:r.memoryState,projectsUsed:r.projectsUsed,offerReplay:r.citations.some(c=>c.projectId==='condorchito')});
  }
  const r=active={id,turn:next,q,start:Date.now()};
  const ui=dispatchInterview(q,history);
  if(history.at(-1)?.handoff==='private'&&q==='Back to interview')Object.assign(r,{returned:true,a:q});
  else if(ui)Object.assign(r,{ui,a:ui.content});
  else{
    const memory=interviewContext(history,q);
    r.memory={history:memory.history.length,earlier:memory.journal.earlier.map(x=>x.turn),omitted:memory.journal.omitted,references:memory.journal.references};
    const result=await app.inject({method:'POST',url:'/v1/interview/stream',payload:interviewRequest(q,memory)});
    const events=result.body.split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
    const p=events.at(-1)?.payload;
    if(!p||p.protocol!=='semantic-v2'||p.role.id!=='auto'||p.origin!=='provider'||!r.attempt||!r.model||
       p.answer!==events.filter(e=>e.type==='token').map(e=>e.text).join('')){
      r.error='Unverified or incomplete native turn';stop=true;
    }else{
      const {answer,...meta}=p;
      Object.assign(r,meta,{a:answer});
    }
  }
  r.ms=Date.now()-r.start;save();
  write(base+'.reply',{text:(r.a??'[Stopped. No complete native reply.]')+(ui?.handoff==='private'?' [Button: Back to interview]':'')});
  console.log(id,next,budget.count(),r.model??'local',r.http,r.ms,r.error??'ok');
  active=undefined;
}
writeFileSync(lock,String(process.pid),{flag:'wx'});
try{
  const manifest={rev,model,mode,cap,corpus:corpus.generatedAt};
  if(existsSync(root+'/manifest.json')&&JSON.stringify(read(root+'/manifest.json'))!==JSON.stringify(manifest))throw Error('Different frozen build');
  write(root+'/manifest.json',manifest);
  write(ready,manifest);
  console.log('Ready',manifest);
  const end=Date.now()+3600000;
  while(!stop&&Date.now()<end&&budget.count()<cap&&!existsSync(queue+'/stop')){
    for(const id of ids){
      if(stop||budget.count()>=cap||existsSync(queue+'/stop'))break;
      const prior=rows(id),base=queue+'/'+id+'-'+(prior.length+1);
      if(existsSync(base+'.ask'))await turn(id,prior,base);
    }
    await wait(150);
  }
}finally{
  await app.close();
  if(existsSync(ready))unlinkSync(ready);
  unlinkSync(lock);
  console.log('Closed',budget.count());
}
