import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
export function worker(model){
 if(!['4b','holo1'].includes(model))throw Error('local models only');
 const child=spawn('bash',['booking/mlx.sh',model],{stdio:['pipe','pipe','inherit']});
 child.stdin.on('error',()=>{});
 let cold=true;
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 return {
  model,
  async predict(image,task,navigate=false){
   if(child.exitCode!==null)throw Error('worker unavailable');
   let timeout;
   try{
    child.stdin.write(JSON.stringify({image,task,navigate})+'\n');
    const line=await Promise.race([lines.next(),new Promise((_,reject)=>{
     timeout=setTimeout(()=>{child.kill();reject(Error('inference timeout'))},cold?600000:90000)
    })]);
    if(line.done)throw Error('worker exited');
    cold=false;
    return JSON.parse(line.value);
   }finally{clearTimeout(timeout)}
  },
  close(){child.stdin.end();const stop=setTimeout(()=>child.kill(),10000);stop.unref();child.once("exit",()=>clearTimeout(stop))}
 }
}
