import {existsSync, linkSync, unlinkSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {ids,queue as legacyQueue,archive,write,read} from './journal.mjs';

const id=Number(process.argv[2]), q=process.argv[3]?.trim();
if(!ids.includes(id)||!q||q.length>2000||!(process.argv.length===4||(process.argv.length===5&&process.argv[4]==="--native")))throw Error('Provide one ID and one question.');
const native=process.argv[4]==='--native' && process.argv.length===5;
const folder='../AI-lexandre-interviews/native';
const queue=native?folder+'/inbox':legacyQueue;
const file=folder+'/'+id+'.json';
const next=(native?(existsSync(file)?read(file):[]):archive(id)).length+1;
const base=queue+'/'+id+'-'+next;
if(!existsSync(queue+'/ready'))throw Error('No evaluation in progress');
const tmp=base+'.'+process.pid;
write(tmp,{id,next,q});
linkSync(tmp,base+'.ask');
unlinkSync(tmp);
for(let i=0;i<1100;i++){
  if(existsSync(base+'.reply')){
    console.log(read(base+'.reply').text);
    process.exit(0);
  }
  await wait(100);
}
throw Error('No result yet. Do not retry. Notify the coordinator.');
