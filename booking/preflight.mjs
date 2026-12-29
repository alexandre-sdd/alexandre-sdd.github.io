import {week} from './journey.mjs';
import {minutes} from './calendar.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
async function bridge(day){
 const {stdout}=await promisify(execFile)('/usr/bin/swift',['booking/personal.swift','week',day],{timeout:60000});
 return JSON.parse(stdout);
}
import {log} from './log.mjs';
import {z} from 'zod';

const response=z.object({slots:z.array(z.number().int().positive()).max(175)}).strict();
export function choose(c,epochs){
 const days=week(c.monday).slice(0,5);
 const requested=days.filter(d=>c.days.includes(d.weekday));
 const first=requested.at(c.lastDay?-1:0);
 const target=minutes(c.last?c.to:c.from);
 const free=[...new Set(epochs)].map(epoch=>{
  const iso=new Date(epoch*1000).toISOString();
  const day=days.find(d=>d.date===iso.slice(0,10));
  if(!day||epoch%900)throw Error('Invalid calendar response');
  const time=iso.slice(11,16);
  const delta=minutes(time)-target;
  const preferred=c.days.includes(day.weekday);
  const inside=preferred&&time>=c.from&&time<=c.to;
  const same=day===first;
  const rank=inside?0:same?1:preferred?2:3;
  const distance=Math.abs(days.indexOf(day)-days.indexOf(first));
  return {day,time,rank,distance,delta};
 }).sort((a,b)=>a.rank-b.rank||a.distance-b.distance||Math.abs(a.delta)-Math.abs(b.delta)||(c.last?1:-1)*(a.delta-b.delta));
 if(free[0]?.rank===0){
  return {candidate:{...c,days:[free[0].day.weekday],from:free[0].time,to:free[0].time}};
 }
 return {alternatives:free.slice(0,3).map(({day,time,rank})=>({...day,time,withinRequest:rank===0}))};
}
export async function availability(monday,run=bridge){
 const {slots}=response.parse(await run(monday));
 const days=week(monday).slice(0,5);
 return slots.map(epoch=>{
  const iso=new Date(epoch*1000).toISOString();
  const day=days.find(d=>d.date===iso.slice(0,10));
  const time=iso.slice(11,16);
  if(!day||epoch%900||time<'09:00'||time>'17:30')throw Error('Invalid slot');
  return {...day,time,epoch};
 });
}

export async function preflight(c,run=bridge){
 const free=await availability(c.monday,run);
 const result=choose(c,free.map(s=>s.epoch));
 log('verified','Calendar check before navigation',{status:result.candidate?'available':result.alternatives.length?'alternatives':'empty'});
 return result;
}
