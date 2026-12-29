import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {z} from 'zod';
import {weeksAhead,startWindow,timeError,weekdays} from '../interview/schedule.js';
import {availability,preflight} from './preflight.mjs';
import {worker} from './worker.mjs';
import {journey} from './journey.mjs';
import {traceRun} from './trace.mjs';
import {log} from './log.mjs';

const monday=z.string().refine(day=>weeksAhead().includes(day));
const time=z.string().regex(/^(?:09|1[0-7]):[0-5]\d$/);
export const input=z.object({
 monday,days:z.array(z.enum(weekdays)).min(1).max(5).refine(a=>a.length===new Set(a).size),
 from:time,to:z.string(),exact:z.boolean().default(false),lastDay:z.boolean().default(false),
 last:z.boolean().default(false),profile:z.literal(0).default(0)
}).strict().refine(c=>!timeError(c)&&c.to<='18:00'&&c.from<='17:30').transform(startWindow);

async function navigate(request,trace,update){
 let browser,engine;
 try{
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage({viewport:{width:1120,height:896},timezoneId:'UTC',serviceWorkers:'block'});
  engine=worker('4b');
  return await journey(page,engine,{...request,personal:true,first:'Anna',family:'Fox',name:'Private review'},update,{trace});
 }finally{
  engine?.close();
  await browser?.close().catch(()=>{});
 }
}

export function journeyRoutes(app,origin,{read=availability,check=preflight,run=navigate}={}){
 let busy=false;
 const jobs=new Map();
 app.addHook('onRequest',async(req,reply)=>{
  if(req.headers['x-mini-bob']!=='local'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')
   return reply.code(403).send({});
 });
 // All operations, even reading a frame, require a same-origin JSON POST.
 app.post('/journey/week',async(req,res)=>{
  const query=z.object({monday}).strict().safeParse(req.body);
  if(!query.success)return res.code(400).send({});
  try{
   const slots=await read(query.data.monday);
   log('verified','Read both synced calendar sources for in-chat options');
   return {slots:slots.map(({date,weekday,time})=>({date,weekday,time}))};
  }catch{
   log('failure','Calendar sources unavailable. No navigation.');
   return res.code(503).send({});
  }
 });
 app.post('/journey/private',async(req,res)=>{
  const parsed=input.safeParse(req.body);
  if(!parsed.success)return res.code(400).send({});
  if(busy)return res.code(409).send({});
  busy=true;
  let trace,started=false;
  try{
   trace=traceRun('4b',{privateRun:true});
   trace.event('preflight.start');
   const {candidate,alternatives}=await check(parsed.data);
   const status=candidate?'available':alternatives?.length?'alternatives':'empty';
   trace.event('preflight.end',{status});
   if(!candidate){
    trace.event('end',{status});
    return {alternatives:alternatives||[]};
   }
   const key=randomUUID();
   const job={done:false};
   jobs.set(key,job);
   started=true;
   async function execute(){
    try{
     trace.event('browser.start');
     job.run=await run(candidate,trace,run=>{job.run=run});
    }catch{
     job.failed=true;
     trace.event('end',{status:'runtime_failed'});
     log('failure','Private review stopped before completion');
    }finally{
     job.done=true;
     busy=false;
     setTimeout(()=>jobs.delete(key),15*60*1000).unref();
    }
   }
   void execute();
   return {key,time:candidate.from,weekday:candidate.days[0]};
  }catch{
   trace?.event('end',{status:'preflight_failed'});
   log('failure','Calendar recheck failed. No navigation.');
   return res.code(503).send({});
  }finally{if(!started)busy=false}
 });
 app.post('/journey/progress',async(req,res)=>{
  const job=jobs.get(req.body?.key);
  if(!job)return res.code(404).send({});
  const r=job.run,step=r?.steps.at(-1);
  const state={done:job.done,failed:!!(job.failed||r?.error),ready:!!r?.ready,noMatch:!!r?.noMatch,
   fields:r?.completed?.length||0,step:step?.n,title:step?.title,point:step?.point};
  if(step&&step.n!==req.body.step){
   const image=await readFile('booking/local/journey/'+r.id+'/'+step.n+'.png');
   state.frame='data:image/png;base64,'+image.toString('base64');
  }
  return state;
 });
}
