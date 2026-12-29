// Serve only the committed public portfolio. Keep mock API quotas separate
// from static assets so a replay cannot exhaust the chat request budget.
import Fastify from 'fastify';
import {execFileSync} from 'node:child_process';
import {extname} from 'node:path';
import {buildApp} from '../apps/interview-api/dist/app.js';

const local=process.argv.includes('--private');
const railway=local&&process.argv.includes('--railway');
if(local)process.umask(0o077);
const host='127.0.0.1', port=railway?18778:local?18777:Number(process.env.RECRUITER_PORT||18765), origin='http://'+host+':'+port;
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const qa=process.env.PORTFOLIO_QA==='1';
const mock=buildApp({useMockResponses:true,requestLogging:false,corsOrigins:[origin],...(qa?{rateLimitMax:500}:{})});
const app=Fastify();
const fixtureOrigins=qa&&!local?' http://127.0.0.1:8949 http://127.0.0.1:9':'';
app.addHook('onClose',async()=>mock.close());
app.addHook('onRequest',async(req,reply)=>{
  if(req.headers.host!==host+':'+port)return reply.code(403).send();
  if(local){
    if(req.headers.origin&&req.headers.origin!==origin)return reply.code(403).send();
    reply.header('X-Frame-Options','DENY').header('Cross-Origin-Resource-Policy','same-origin')
      .header('Referrer-Policy','no-referrer');
  }
  reply.header('Cache-Control','no-store').header('Content-Security-Policy',"connect-src 'self'"+fixtureOrigins);
});
if(local){
  if(railway){
    const {railwayRoutes}=await import('../booking/railway.mjs');
    const {prepareRailway,reviewRailway}=await import('../booking/semantic-bridge.mjs');
    railwayRoutes(app,origin,fetch,undefined,prepareRailway,reviewRailway);
  }
  const {journeyRoutes}=await import('../booking/journey-api.mjs');
  await app.register(async scope=>journeyRoutes(scope,origin));
}
app.route({
  method:['GET','POST'], url:'/v1/*',
  async handler(req,reply){
    const res=await mock.inject({method:req.method,url:req.url,payload:req.body});
    return reply.code(res.statusCode).type(res.headers['content-type']).send(res.rawPayload);
  }
});

const types={
  '.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript',
  '.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.pdf':'application/pdf'
};
const files=execFileSync('git',['ls-tree','-r','--name-only',revision],{encoding:'utf8'}).split('\n');
const clientConfig={apiBaseUrl:railway?'/railway':origin,privateReview:local,legacyRailway:railway};
for(const file of files){
  if(/^assets\/resume\/(?:resume_april_legacy|resume_feb)\.pdf$/.test(file))continue;
  const type=types[extname(file)];
  if(!type || !/^(?:[^/]+\.(?:html|css|js)$|content\.json$|assets\/|interview\/|work\/|booking\/(?:results\/|(?:journey|calendar)\.html$))/.test(file))continue;
  const data=file==='interview/config.js'?'window.INTERVIEW_CONFIG='+JSON.stringify(clientConfig)+';':
    execFileSync('git',['show',revision+':'+file],{maxBuffer:24e6});
  const serve=async(_,reply)=>reply.type(type).send(data);
  app.get('/'+file,serve);
  if(file.endsWith('index.html'))app.get('/'+file.slice(0,-10),serve);
}
await app.listen({host,port});
console.log(local?'Private review only':'Public snapshot',revision.slice(0,7),origin,
  railway?'Legacy Railway compatibility, AI Engineer default, approval per reply':'Native API, mock answers');
