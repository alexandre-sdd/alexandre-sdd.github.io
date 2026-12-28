// One offline inbox for each synthetic conversation. A single writer owns
// the append-only generation budget. No listening socket or calendar routes.
import {appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

process.umask(0o077);
export const root=resolve('../AI-lexandre-interviews/semantic');
export const queue=root+'/inbox';
export const ids=Array.from({length:10},(_,i)=>i+1);
export const read=file=>JSON.parse(readFileSync(file,'utf8'));
export function write(file,value) {
  const temp=file+'.'+process.pid+'.tmp';
  writeFileSync(temp, JSON.stringify(value,null,2),{flag:'wx'});
  renameSync(temp,file);
}
export function archive(id) {
  const path=root+'/'+id+'.json';
  return existsSync(path)?read(path):[];
}
export function openBudget(directory) {
  mkdirSync(directory,{recursive:true});
  const file=directory+'/attempts.jsonl';
  // This method is synchronous within the single broker process.
  const entries=existsSync(file)?readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s)):[];
  if(entries.some((e,i)=>e.attempt!==i+1||!ids.includes(e.id)))throw Error('Invalid budget history');
  return {
    count:()=>entries.length,
    reserve(id,turn) {
      if(!ids.includes(id)||entries.length>=150||entries.filter(e=>e.id===id).length>=15)
        throw Error('Budget exhausted or invalid conversation');
      if(entries.some(e=>e.id===id&&e.turn===turn))throw Error('No repeated dispatch');
      const entry={attempt:entries.length+1,id,turn,at:new Date().toISOString()};
      appendFileSync(file,JSON.stringify(entry)+'\n',{flush:true});
      entries.push(entry);
      return entry.attempt;
    }
  };
}
