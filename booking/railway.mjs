import {Readable} from 'node:stream';
import {log} from './log.mjs';

const base='https://alexandre-sddgithubio-production.up.railway.app';
export function railwayRoutes(app,origin,request=fetch,audit=log,prepare=body=>body,review){
 for(const path of ['/v1/health','/v1/config','/v1/interview/stream']){
  const post=path.startsWith('/v1/interview/');
  app.route({method:post?'POST':'GET',url:'/railway'+path,bodyLimit:262144,async handler(req,res){
   if(post&&(req.headers['x-approve-generation']!=='once'||req.headers.origin!==origin||req.headers['content-type']!=='application/json'))return res.code(403).send({});
   let body;
   if(post){
    try{body=await prepare(req.body)}
    catch{return res.code(400).send({error:'Invalid interview context'})}
   }
   try{
    const remote=await request(base+path,{
     method:post?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(post?85000:5500),
     ...(post?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})
    });
    if(!remote.ok||!remote.body){
     audit('failure','Railway interview request rejected',{path,status:remote.status});
     return res.code(remote.ok?502:remote.status).send({});
    }
    const type=path.endsWith('/stream')?'text/event-stream':'application/json';
    if(!remote.headers.get('content-type')?.startsWith(type))throw Error('format');
    if(post)audit('transport','Railway interview response opened',{path,status:remote.status});
    const stream=post&&review?review(remote.body):remote.body;
    return res.type(type+'; charset=utf-8').send(Readable.fromWeb(stream));
   }catch{
    audit('failure','Railway interview unavailable or unexpected format',{path});
    return res.code(502).send({});
   }
  }});
 }
}
