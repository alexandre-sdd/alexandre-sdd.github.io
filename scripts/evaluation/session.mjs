import {createHash} from "node:crypto";
import {revision as encoder,checkAssets} from "../../packages/interview-core/dist/model-assets.js";
import {existsSync, mkdirSync, unlinkSync, writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import Fastify from 'fastify';
import {loadGeneratedCorpus} from '@portfolio/interview-core';
import {dispatchInterview,interviewContext,interviewRequest} from '../../interview/interview-context.js';
import {prepareRailway,reviewRailway} from '../../booking/semantic-bridge.mjs';
import {railwayRoutes} from '../../booking/railway.mjs';
import {ids,queue,root,archive,write,read,openBudget} from './journal.mjs';

// Explicit opt-in only. Do not run during normal tests or automatically retry.
if(process.argv[2]!=='--live-railway')throw Error('Explicit Railway evaluation authorization required.');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const rev=git('rev-parse','HEAD');
if(git('branch','--show-current')!=='feat/semantic-interviews'||git('status','--porcelain'))
  throw Error('Use the clean frozen evaluation branch.');
mkdirSync(queue,{recursive:true});
const lock=queue+'/lock';
writeFileSync(lock,String(process.pid),{flag:'wx'});
const budget=openBudget(root);
const origin='http://127.0.0.1:19825';
const app=Fastify();
let stop=false, current;
process.on('SIGINT',()=>{stop=true});
process.on('SIGTERM',()=>{stop=true});
railwayRoutes(app,origin,async(url,options)=>{
  if(options.method==='POST'){
    if(!current||current.attempt||current.local?.mode!=='e5-small-q8+bm25')throw Error('Guard rejected');
    current.attempt=budget.reserve(current.id,current.turn);
    current.sentAt=new Date().toISOString();
    save();
  }
  return fetch(url,options);
},()=>{},body=>prepareRailway(body,data=>{current.local=data}),reviewRailway);
const file=id=>root+'/'+id+'.json';
function save(){
  const rows=archive(current.id);
  rows[current.turn-1]=current;
  write(file(current.id),rows);
}
function restore(rows){
  const messages=[];
  for(const row of rows){
    if(row.returned){while(messages.at(-1)?.handoff==='private')messages.splice(-2);continue}
    const user={role:'user',content:row.q};
    if(row.ui)messages.push({...user,local:true},row.ui);
    else if(row.a)messages.push(user,{role:'assistant',content:row.a,origin:row.origin,
      citations:row.citations,memoryState:row.memoryState,projectsUsed:row.sources,
      offerReplay:row.citations?.some(c=>c.projectId==='condorchito')});
  }
  return messages;
}
async function handle(id,turn,base){
  const row=read(base+'.ask'),previous=archive(id);
  if(id!==row.id||row.next!==turn||turn!==previous.length+1||turn>25)throw Error('Invalid sequence');
  const q=row.q;
  if(typeof q!=='string'||q.length>2000||!q.trim())throw Error('Invalid question');
  current={id,turn,at:new Date().toISOString(),q};
  const messages=restore(previous);
  const local=dispatchInterview(q,messages);
  if(messages.at(-1)?.handoff==='private'&&q==='Back to interview'){
    current.returned=true;
    current.a='Back to interview';
  } else if(local){
    current.ui=local;
    current.a=local.content;
  } else {
    try {
      const body=interviewRequest(q,interviewContext(messages,q));
      const reply=await app.inject({method:'POST',url:'/railway/v1/interview/stream',
        headers:{origin,'content-type':'application/json','x-approve-generation':'once'},payload:body});
      current.status=reply.statusCode;
      const events=reply.body.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>JSON.parse(l.slice(5)));
      const p=events.find(e=>e.type==='done')?.payload;
      if(!p?.answer||events.some(e=>e.type==='error'))throw Error('No completion');
      const select=({id,title,sourceType,section,projectId,publicUrl})=>({id,title,sourceType,section,projectId,publicUrl});
      Object.assign(current,{a:p.answer,mode:p.mode,origin:p.origin,remoteRole:p.role?.id,usage:p.usage,checks:p.checks,
        citations:p.citations?.map(select),sources:p.projectsUsed?.map(select),memoryState:p.memoryState,
        remoteResults:p.retrieval?.results?.map(select),remoteModel:p.model});
    } catch {current.error='No complete reply'}
  }
  current.ms=Date.now()-Date.parse(current.at);
  if(current.sentAt)current.remoteMs=Date.now()-Date.parse(current.sentAt);
  save();
  const ui=current.ui?.handoff==='private'?'\n[Button: Back to interview]':'';
  write(base+'.reply',{text:(current.a??'[Service unavailable. No complete answer.]')+ui});
  console.log('Conversation',id,'turn',turn,'mode',current.mode??(current.a?'local':'incomplete'),'reserved',budget.count());
  current=undefined;
}
try{
  const get=async path=>(await app.inject('/railway/v1/'+path)).json();
  const health=await get('health'),config=await get('config');
  if(health.mode!=='openai'||health.model!=='gpt-5.4-mini'||!config.corpus)throw Error('Unexpected Railway configuration');
  if(!await checkAssets())throw Error('Missing local E5');
  const hash=createHash('sha256');
  for(const directory of ['packages/interview-core/generated','packages/interview-core/dist','apps/interview-api/dist']){
    for(const path of readdirSync(directory,{recursive:true}).sort()){
      if(/\.(?:js|json)$/.test(path))hash.update(directory+'/'+path).update(readFileSync(directory+'/'+path));
    }
  }
  const identity={rev,encoder,artifactsSha256:hash.digest('hex'),health,remoteCorpus:config.corpus,localCorpus:loadGeneratedCorpus().generatedAt};
  const manifest=root+'/manifest.json';
  if(existsSync(manifest)&&JSON.stringify(read(manifest))!==JSON.stringify(identity))throw Error('Build changed');
  write(manifest,identity);
  write(queue+'/ready',identity);
  console.log('Ready',identity);
  // Sequential dispatch, rotating fairly over callers. No speculative sends.
  const end=Date.now()+45*60*1000;
  while(!stop&&Date.now()<end&&!existsSync(queue+'/stop')&&budget.count()<150){
    for(const id of ids){
      if(stop||existsSync(queue+'/stop'))break;
      const turn=archive(id).length+1, base=queue+'/'+id+'-'+turn;
      if(!existsSync(base+'.ask'))continue;
      if(git('rev-parse','HEAD')!==rev||git('status','--porcelain'))throw Error('Frozen tree changed');
      await handle(id,turn,base);
    }
    await wait(125);
  }
}finally{
  await app.close();
  if(existsSync(queue+'/ready'))unlinkSync(queue+'/ready');
  unlinkSync(lock);
  console.log('Session ended. Attempts:',budget.count());
}
