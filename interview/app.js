import {resumeInterview,dispatchInterview,interviewContext,interviewRequest,visitorOnly} from './interview-context.js';
import {connectionTarget,IncompatibleService,validateService,validateStream} from './connection.js';
import {privateMode} from './condorchito-chat.js';
import {privateInput} from './privacy.js';
import {liveView,runLive} from './live-review.js';
import {weeksAhead} from './schedule.js';
import {mountBob} from './mini-bob.js';
import { evidenceUrl, evidenceFor } from './urls.js';
import {nativeAnswerDetails} from './evidence.js';
import { portfolioDemos } from './recruiter-replies.js';
import { projectResources } from './project-resources.js';

const MAX_HISTORY_MESSAGES = 8;
const params = new URLSearchParams(location.search);
const settings = window.INTERVIEW_CONFIG || {};
const target = connectionTarget(settings,location,params.get('api'));
const {legacy:localRailway,privateReview,loopback}=target;
const STORAGE_KEY = 'ai-lexandre-conversation-v1' + (localRailway ? '-railway' : '');
let navigating;
function stopPolling(){
  navigating?.abort();
  navigating=undefined;
}
const automatic=localRailway
  ? {id:'auto',label:'Railway default (AI Engineer)',summary:'The legacy service applies its own role and searches again.'}
  : {id:'auto',label:'Automatic',summary:'Follow the roles and priorities you describe in the conversation.'};
const localRoles = [
  automatic,
  {id:'ai-engineer',label:'AI Engineer',summary:'Architecture, shipping, and reliable AI systems.'},
  {id:'ml-engineer',label:'ML Engineer',summary:'Data decisions, evaluation, and operational constraints.'},
  {id:'optimization-analytics',label:'Optimization / Analytics',summary:'Formulations, constraints, scheduling, and policy tradeoffs.'},
  {id:'research-engineer',label:'Research Engineer',summary:'Experiments, methodology, and research implementation.'},
  {id:'product-data-scientist',label:'Product / Data Scientist',summary:'User needs, stakeholder decisions, and product tradeoffs.'}
];
const state = {...target,mode:'unknown',roles:localRoles,selectedRoleId:'auto',manualRole:false,messages:[],isStreaming:false,isConnected:false,messageCounter:0,scrollY:0,details:[],undo:null};
const $ = (id) => document.getElementById(id);
const els = Object.fromEntries(['interview','conversation','interview-form','question-input','question-label','submit-status','submit-button','submit-label','clear-thread','undo-clear','suggest-reply','suggested-replies','role-picker','role-summary','role-description','composer-tools','starter-prompts','service-notice','reconnect','dev-panel','dev-status'].map(id=>[id,$(id)]));
const devMode = loopback && (params.has('dev') || Boolean(window.INTERVIEW_CONFIG?.showDevControls));
let bob;
let streamRender = 0;
let visibleCharacters = 0;

// Store public pairs only. A reload during a private check restores a guard,
// never a slot, draft, screenshot, or instruction to repeat an action.
function storedPairs(messages){
  const safe=[];
  for(let i=1;i<messages.length;i+=2){
    const u=messages[i-1],a=messages[i];
    if(u?.role!=='user'||a?.role!=='assistant'||[u,a].some(m=>
      typeof m.content!=='string'||typeof m.id!=='string'||privateMode(m)||m.private||
      m.slot||m.frame||m.trace||m.isStreaming||m.interrupted||m.failed||m.error))continue;
    if(visitorOnly(u,a)){
      safe.push({id:u.id,role:'user',content:u.content},
        {id:a.id,role:'assistant',content:'Reply omitted for privacy.',visitorOnly:true});
      continue;
    }
    if(privateInput(u.content)||(!a.local&&privateInput(a.content)))continue;
    safe.push(u,a);
  }
  return safe;
}

function storeSession() {
  try {
    sessionStorage.setItem('ai-lexandre-return-url',location.pathname+location.search);
    state.details=[...els.conversation.querySelectorAll('details[id][open]')].map(el=>el.id);
    const paused=privateMode(state.messages.at(-1));
    const input=els['question-input'].value;
    sessionStorage.setItem(STORAGE_KEY,JSON.stringify({
      version:3,scope:state.scope,messages:storedPairs(state.messages),paused,messageCounter:state.messageCounter,
      selectedRoleId:state.selectedRoleId,manualRole:state.manualRole,apiOverride:state.apiOverride,
      draft:paused||privateReview||privateInput(input)?'':input,
      scrollY:window.scrollY,threadTop:$('thread-scroll').scrollTop,details:state.details
    }));
  } catch { /* The interview still works with storage blocked or full. */ }
}

function restoreSession() {
  try {
    const saved=JSON.parse(sessionStorage.getItem(STORAGE_KEY)||'null');
    if(!saved)return;
    if(saved.version===3&&!params.has('api')&&saved.apiOverride){
      Object.assign(state,connectionTarget(settings,location,saved.apiOverride));
    }
    // Keep an active privacy pause even after an upgrade or service change.
    // History, role focus and draft belong to one backend and protocol only.
    const sameService=saved.version===3&&saved.scope===state.scope&&Array.isArray(saved.messages);
    if(sameService){
      state.messages=storedPairs(saved.messages);
      if(!localRailway)for(const message of state.messages){
        if(message.role==='assistant'&&!message.local)Object.assign(message,nativeAnswerDetails(message));
      }
      state.manualRole=saved.manualRole===true;
      state.selectedRoleId=state.manualRole?saved.selectedRoleId:'auto';
      state.messageCounter=Number(saved.messageCounter)||state.messages.length;
      state.scrollY=Number(saved.scrollY)||0;
      state.threadTop=Number(saved.threadTop)||0;
      state.details=Array.isArray(saved.details)?saved.details:[];
    }
    if(saved.paused){
      state.messages.push(
        {id:nextMessageId(),role:'user',action:true,local:true,content:'',handoff:'private'},
        {id:nextMessageId(),role:'assistant',local:true,handoff:'private',content:'Interview paused. No calendar details were saved.'}
      );
    }
    if(sameService&&!saved.paused&&!privateReview&&typeof saved.draft==='string'&&!privateInput(saved.draft)){
      els['question-input'].value=saved.draft;
    }
  } catch { /* Ignore older, invalid, or unavailable storage. */ }
}

function status(text='',tone='default') {
  els['submit-status'].textContent = text;
  els['submit-status'].dataset.tone = tone;
  els['submit-status'].classList.toggle('sr-only', state.messages.length > 0 && tone === 'default');
}

function renderControls() {
  const inChat = state.messages.length > 0;
  els.interview.classList.toggle('in-chat', inChat);
  const last=state.messages.at(-1);
  const trigger=document.querySelector('.bob-open');
  trigger.hidden=Boolean(last?.handoff||last?.artifact==='demos'||last?.offerReplay);
  trigger.disabled=state.isStreaming;
  for(const button of els.conversation.querySelectorAll('.resume-interview')){
    button.hidden=button.closest('.assistant-message')?.id!==last?.id;
  }
  els['question-input'].placeholder = privateMode(last)
    ? (privateReview?'Local calendar · enter a UTC time…':'Use Back to interview to resume')
    : inChat ? 'Reply to AI-lexandre…' : 'Ask AI‑lexandre…';
  els['question-label'].textContent = inChat ? 'Your reply' : 'Your question';
  els['submit-button'].disabled = state.isStreaming;
  els['submit-button'].setAttribute('aria-busy',String(state.isStreaming));
  els['submit-label'].textContent = state.isStreaming ? 'Answering' : 'Send';
  els['clear-thread'].disabled = state.isStreaming;
  els['clear-thread'].hidden = state.messages.length===0;
  els['undo-clear'].hidden = !state.undo;
  els['undo-clear'].disabled = state.isStreaming;
  els['role-picker'].disabled = state.isStreaming;
  els['starter-prompts'].hidden = state.messages.length>0;
  $('recruiter-actions').hidden = inChat;
  els['service-notice'].hidden = state.isConnected || state.mode==='unknown';
  els['service-notice'].querySelector('strong').textContent=state.mode==='incompatible'
    ? 'This interview service uses a different version.'
    : 'The interview is unavailable right now.';
  els['dev-panel'].hidden = !devMode;
  els['dev-status'].textContent = `API: ${state.apiBaseUrl} · mode: ${state.mode}`;
}

function renderRoles() {
  els['role-picker'].replaceChildren();
  for (const role of state.roles) {
    const option = document.createElement('option');
    option.value=role.id;option.textContent=role.label;
    els['role-picker'].append(option);
  }
  if (!state.roles.some(r=>r.id===state.selectedRoleId)) state.selectedRoleId='auto';
  els['role-picker'].value=state.selectedRoleId;
  const role=state.roles.find(r=>r.id===state.selectedRoleId);
  els['role-summary'].textContent=`Role focus: ${role?.label || 'Automatic'}`;
  els['role-description'].textContent=role?.summary || '';
}

function element(tag,className,text) {
  const el=document.createElement(tag);if(className)el.className=className;if(text)el.textContent=text;return el;
}

function setAnswer(body,text) {
  const fragment=document.createDocumentFragment();
  for (const paragraph of text.split(/\n\s*\n/).filter(Boolean)) {
    const p=element('p');
    // Interpret emphasis only; model output never becomes executable HTML.
    for (const [i,part] of paragraph.split(/\*\*(.*?)\*\*/g).entries()) p.append(i%2?element('strong','',part):document.createTextNode(part));
    fragment.append(p);
  }
  body.replaceChildren(fragment);
}

function sourceLink(url,title) {
  const href=evidenceUrl(url);if(!href)return null;
  const link=element('a','',title);link.href=href;
  // Navigate normally so Back restores this exact reading position.
  link.addEventListener('click',storeSession);
  return link;
}

function connectPreview(preview, id) {
  preview.id = id;
  preview.open = state.details.includes(id);
  preview.addEventListener('toggle', storeSession);
}

function appendProjectReport(article, answer, project) {
  const {report} = project;
  const panel = element('section', 'artifact-panel');
  panel.setAttribute('aria-label', report.title);
  const heading = element('h3', '', report.title);
  const links = element('div', 'artifact-links');
  const isPdf = new URL(report.url, location.origin).pathname.endsWith('.pdf');
  links.append(sourceLink(report.url, isPdf ? 'Open PDF' : 'Read report'));
  if (isPdf && report.url.startsWith('/')) {
    const download = sourceLink(report.url, 'Download');
    download.download = '';
    links.append(download);
  }
  if (report.preview) {
    const cover = element('div', 'resume-cover');
    const thumbnail = element('img');
    thumbnail.src = report.preview;
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';
    const body = element('div');
    body.append(heading, links);
    cover.append(thumbnail, body);
    const preview = element('details', 'resume-preview');
    const image = element('img');
    image.src = report.preview;
    image.alt = `First page of ${report.title}`;
    image.loading = 'lazy';
    preview.append(element('summary', '', 'Preview report'), image);
    connectPreview(preview, `report-preview-${answer.id}-${project.id}`);
    panel.append(cover, preview);
  } else {
    panel.append(heading, links);
  }
  article.append(panel);
}

function fillQuestion(text) {
  els['question-input'].value=text;
  els['question-input'].focus();
  storeSession();
}

function appendReplyDetails(article, message) {
  const entries = evidenceFor(message);
  if (entries.length) {
    const details = element('details', 'message-details');
    details.id = `evidence-${message.id}`;
    details.open = state.details.includes(details.id);
    const summary = element('summary', '', `${entries.length} ${entries.length === 1 ? 'source' : 'sources'}`);
    const list = element('ul', 'evidence-list');
    for (const entry of entries) {
      const item = element('li');
      item.append(sourceLink(entry.url, entry.title));
      const description = entry.excerpt || entry.description;
      if (description) item.append(element('p', '', description));
      list.append(item);
    }
    details.append(summary, list);
    details.addEventListener('toggle', storeSession);
    article.append(details);
  }
  if (message.related?.length) {
    const details=element('details','message-details');
    details.append(element('summary','',message.language==='fr'?'Pour approfondir':'Further reading'));
    for(const entry of evidenceFor({citations:message.related})){
      details.append(sourceLink(entry.url,entry.title),element('p','',entry.excerpt));
    }
    article.append(details);
  }
  if (devMode && message.memoryState) {
    const details = element('details');
    details.append(element('summary', '', 'Routing'), element('pre', 'routing-trace', JSON.stringify(message.memoryState, null, 2)));
    article.append(details);
  }
}

function renderSuggestedReplies() {
  const latest = state.messages.at(-1);
  const suggestions = latest?.role === 'assistant' && !latest.isStreaming ? latest.followUps || [] : [];
  const list = els['suggested-replies'];
  list.hidden = !latest?.artifact || !suggestions.length;
  list.replaceChildren();
  els['suggest-reply'].hidden = !suggestions.length;
  els['suggest-reply'].setAttribute('aria-expanded', String(!list.hidden));
  for (const text of suggestions.slice(0, 2)) {
    const button = element('button', 'starter-button', text);
    button.type = 'button';
    button.addEventListener('click', () => {
      list.hidden = true;
      els['suggest-reply'].setAttribute('aria-expanded', 'false');
      fillQuestion(text);
    });
    list.append(button);
  }
}

function appendExchange(question, answer) {
  const exchange = element('section', 'exchange');
  exchange.id = question.id;
  const heading = element('h2', 'question');
  heading.append(element('span', 'sr-only', 'You: '), document.createTextNode(question.content));
  if (!question.action) exchange.append(heading);
  if (answer?.role === 'assistant') {
    const article = element('div', 'assistant-message');
    article.id = answer.id;
    article.setAttribute('aria-busy', String(answer.isStreaming));
    const scheduling=privateMode(answer);
    const author = element('p', 'answer-label sr-only', scheduling?'Condorchito':'AI-lexandre');
    const body = element('div', 'answer');
    setAnswer(body, answer.content);
    article.append(author, body);
    if (!answer.isStreaming) finishReplyView(article, answer);
    exchange.append(article);
  }
  els.conversation.append(exchange);
}

function finishReplyView(article, answer) {
  if (answer.artifact === 'projects' || answer.artifact === 'resume') {
    const fragment = $(answer.artifact + '-reply').content.cloneNode(true);
    for (const link of fragment.querySelectorAll('a')) link.addEventListener('click', storeSession);
    const preview = fragment.querySelector('.resume-preview');
    if (preview) connectPreview(preview, 'resume-preview-' + answer.id);
    article.append(fragment);
  }
  const demos = Object.entries(portfolioDemos).filter(([id, demo]) => {
    if (answer.artifact) return answer.artifact === 'demos' || answer.artifact === id;
    return answer.citations?.some(citation =>
      citation.projectId === demo.projectId || citation.publicUrl === demo.url ||
      citation.title?.toLowerCase() === demo.title.toLowerCase()
    );
  });
  if (demos.length) {
    const links = element('div', 'artifact-links');
    for (const [, demo] of demos) {
      if (demo.tryUrl) links.append(sourceLink(demo.tryUrl, `Try ${demo.title}`));
      links.append(sourceLink(demo.url, demo.label));
    }
    article.append(links);
  }
  const projects = projectResources.filter(project => answer.reportProjectId === project.id ||
    (!answer.artifact && answer.citations?.some(citation =>
      citation.projectId ? citation.projectId === project.id : citation.title === project.title
    )));
  for (const project of projects) {
    if (project.report) appendProjectReport(article, answer, project);
    else if (answer.reportProjectId === project.id) {
      const links = element('div', 'artifact-links');
      links.append(project.repository ? sourceLink(project.repository, 'Open repository') : sourceLink(project.page, 'Open project summary'));
      article.append(links);
    }
  }
  if(answer.contact){
    const contact=document.querySelector('.identity-contact a[href^="mailto:"]');
    if(contact)article.append(contact.cloneNode(true));
  }
  if(answer.handoff)renderHandoff(article,answer);
  if(answer.artifact==='demos'||answer.offerReplay){
    const watch=element('button','text-button','Watch Condorchito use a booking form');
    watch.onclick=()=>watchRun('column');
    article.append(watch);
  }
  if(devMode||localRailway)for(const issue of answer.checks||[])article.append(element('p','reply-note',issue));
  if(answer.origin==='fallback')article.append(element('p','reply-note','This turn won’t be added to interview memory.'));
  if (answer.interrupted) {
    article.append(element('p', 'reply-note', 'Reply interrupted. You can send the question again.'));
  }
  appendReplyDetails(article, answer);
}

function watchRun(run){
  if(state.isStreaming||privateMode(state.messages.at(-1)))return;
  const question={column:'Watch Condorchito',time:'Show me a failed Condorchito run'}[run];
  void submitQuestion(question,{action:true});
}

function renderHandoff(article,answer){
  const card=element('div','bob-turn');
  const label=element('div','bob-byline');
  const bird=element('span','bob-sprite');
  bird.dataset.pose='wave';
  bird.setAttribute('aria-hidden','true');
  label.append(bird,element('strong','','Condorchito'));
  const actions=element('div','bob-actions');
  function button(text,handler,cls=''){
    const node=element('button','text-button '+cls,text);
    node.type='button';
    node.onclick=handler;
    actions.append(node);
    return node;
  }
  function link(text,href){
    const node=element('a','',text);
    node.href=href;
    actions.append(node);
  }
  const body=article.querySelector('.answer');
  if(privateMode(answer)){
    const resume=element('button','text-button resume-interview','Back to interview');
    resume.type='button';
    resume.onclick=()=>{
      if(state.isStreaming||state.messages.at(-1)!==answer)return;
      void submitQuestion('Back to interview');
    };
    article.append(resume);
  }
  if(answer.handoff==='live'&&privateReview){
    label.append(element('span','','Local · Read only'));
    card.append(label,body,actions);
    article.append(card);
    liveView(card,body,actions,answer,choice=>{
      if(navigating||state.isStreaming||state.messages.at(-1)!==answer)return;
      if(choice.monday)void submitQuestion('Check my calendars',{action:true,week:choice.monday});
      else void submitQuestion('Can we meet on '+choice.date+' at '+choice.time+' UTC?');
    });
    return;
  }
  if(answer.handoff==='private'||answer.handoff==='lab'){
    label.append(element('span','','Replay only'));
    card.append(label,body);
    link('Open the simulation lab','/booking/journey.html#sandbox');
    const email=document.querySelector('.identity-contact a[href^="mailto:"]');
    if(email)link('Email Alexandre',email.href);
  }else if(answer.handoff==='about'){
    if(privateReview)button('Check my calendars',()=>{if(!state.isStreaming&&!navigating)void submitQuestion('Check my calendars',{action:true})});
    if(!answer.replay)button('Watch a missed time',()=>watchRun('time'));
    link('How I built it','/condorchito.html');
  }else{
    label.append(element('span','','Recorded run'));
    card.append(label,element('div','bob-media'));
    button('Play here',()=>bob.inline(card,answer.run),'bob-resume');
    button('Full replay',()=>bob.expand(answer.run),'bob-full').setAttribute('aria-haspopup','dialog');
    link('Open the simulation lab','/booking/journey.html#sandbox');
    if(answer.run!=='time')button('See a missed time',()=>watchRun('time'));
    else button('See a successful run',()=>watchRun('column'));
    link('How I built it','/condorchito.html');
  }
  card.append(actions);
  article.append(card);
}

function restoreReplay(autoplay){
  const latest=state.messages.at(-1);
  if(latest?.handoff==='replay'&&!$('bob-desk').open){
    bob.inline($(latest.id).querySelector('.bob-turn'),latest.run,autoplay);
  }
}

function renderConversation() {
  bob.detach();
  els.conversation.replaceChildren();
  for (let i = 0; i < state.messages.length; i++) {
    if (state.messages[i].role === 'user') appendExchange(state.messages[i], state.messages[i + 1]);
  }
  renderSuggestedReplies();
  renderControls();
  restoreReplay(false);
}

function renderStream(message) {
  if(streamRender)return;
  streamRender=requestAnimationFrame(()=>{
    streamRender=0;
    const article=$(message.id);if(!article)return;
    const remaining = message.content.length - visibleCharacters;
    // Show small deltas on arrival. Spread a burst across a handful of paint
    // frames and catch up immediately on completion or with reduced motion.
    visibleCharacters += matchMedia('(prefers-reduced-motion: reduce)').matches
      ? remaining : Math.min(remaining, Math.max(16, Math.ceil(remaining / 2)));
    setAnswer(article.querySelector('.answer'),message.content.slice(0,visibleCharacters));
    if (visibleCharacters < message.content.length) renderStream(message);
    // Never scroll on token arrival. The reader owns the page position.
  });
}

let connecting;
function reconnect() {
  connecting ??= connect().finally(()=>{connecting=null;});
  return connecting;
}

async function connect() {
  els.reconnect.disabled=true;
  state.isConnected=false;
  try {
    const options={signal:AbortSignal.timeout(6000),redirect:'error',cache:'no-store'};
    const [healthResponse,configResponse]=await Promise.all([
      fetch(`${state.apiBaseUrl}/v1/health`,options),
      fetch(`${state.apiBaseUrl}/v1/config`,options)
    ]);
    if(!healthResponse.ok || !configResponse.ok)throw new Error('Interview unavailable');
    const [health,config]=await Promise.all([healthResponse.json(),configResponse.json()]);
    validateService(health,config,localRailway);
    state.mode=health.mode;
    state.roles=[automatic,...config.roles.filter(r=>r.id!=='auto')];
    state.isConnected=true;
    if(!state.isStreaming)status();
  } catch (error) {
    state.mode=error instanceof IncompatibleService?'incompatible':'unreachable';
    if(!state.isStreaming)status('You can browse the work below or try the service again.');
  } finally {
    renderRoles();renderControls();els.reconnect.disabled=false;
  }
}

function nextMessageId() {state.messageCounter+=1;return `msg-${state.messageCounter}`;}

function requestBody(question,memory) {
  return JSON.stringify(interviewRequest(question,memory,state.selectedRoleId,state.manualRole));
}

function finishAnswer(message,payload) {
  if(typeof payload?.answer!=='string'||!payload.answer.trim())throw new Error('Incomplete interview answer');
  const details=localRailway ? {
    related:payload.related||[], citations:payload.citations||[], projectsUsed:payload.projectsUsed||[],
    followUps:payload.followUps||[], memoryState:payload.memoryState,
    offerReplay:payload.citations?.some(c=>c.projectId==='condorchito')
  } : nativeAnswerDetails(payload);
  Object.assign(message,{...details,language:payload.language,origin:payload.origin,checks:payload.checks||[],
    content:payload.answer,isStreaming:false,interrupted:false});
  state.mode=payload.mode;state.isConnected=true;
}

async function streamQuestion(question,message,memory) {
  const expectedRole=state.selectedRoleId==='auto'&&localRailway?'ai-engineer':state.selectedRoleId;
  const validate=validateStream(localRailway,state.mode,expectedRole);
  const response=await fetch(`${state.apiBaseUrl}/v1/interview/stream`,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
    headers:{'Content-Type':'application/json',...(localRailway?{'x-approve-generation':'once'}:{})},
    body:requestBody(question,memory)
  });
  if(!response.ok||!response.body||!response.headers.get('content-type')?.startsWith('text/event-stream'))throw new Error('Streaming unavailable');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='',finished=false;
  function handleFrame(frame) {
    const data=frame.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
    if(!data)return;
    const event=JSON.parse(data);
    validate(event);
    if(event.type==='token') {message.content+=event.text || '';renderStream(message);}
    if(event.type==='done') {finishAnswer(message,event.payload);finished=true;}
  }
  try {
    while(true) {
      const {value,done}=await reader.read();
      buffer+=decoder.decode(value,{stream:!done});
      const frames=buffer.split(/\r?\n\r?\n/);buffer=frames.pop() || '';
      for(const frame of frames)handleFrame(frame);
      if(done) {if(buffer.trim())handleFrame(buffer);break;}
    }
    if(!finished)throw new Error('Stream ended before completion');
  } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}

function focusReply(user) {
  if(user.action && state.messages.at(-1)?.handoff==='replay')$(user.id).querySelector('.bob-full')?.focus({preventScroll:true});
  else els['question-input'].focus({preventScroll:true});
  // Keep the landscape and header in place on the first turn. Only move to
  // a later question on submit, never as the answer streams in.
  if (state.messages[0] === user) window.scrollTo({top:0,behavior:'instant'});
  const thread=$('thread-scroll');
  if (getComputedStyle(thread).overflowY==='auto') {
    thread.scrollTop += $(user.id).getBoundingClientRect().top-thread.getBoundingClientRect().top-20;
  } else if (state.messages[0] !== user) {
    $(user.id).scrollIntoView({block:'start',behavior:'instant'});
  }
}

async function submitQuestion(question, {action=false,week}={}) {
  bob.pause();
  const resumed=resumeInterview(question,state.messages);
  if(resumed){
    stopPolling();
    state.messages=resumed;
    state.undo=null;
    els['question-input'].value='';
    renderConversation();storeSession();
    status('Interview resumed. Calendar details stayed on this device.');
    els['question-input'].focus();
    return;
  }
  const reply=dispatchInterview(question,state.messages,{live:privateReview});
  const user={id:nextMessageId(),role:'user',content:question,action};
  const assistant={id:nextMessageId(),role:'assistant',content:'',citations:[],projectsUsed:[],followUps:[],isStreaming:true};
  if(reply){
    Object.assign(assistant,reply,{isStreaming:false});
    user.local=true;
    user.handoff=reply.handoff;
    if(privateMode(reply))els['question-input'].value='';
    if(assistant.check){
      if(week&&weeksAhead().includes(week))assistant.slot={monday:week,days:[]};
      if(navigating){
        assistant.check=false;
        assistant.content='I’m still checking the previous request. Try again when it finishes.';
      }
    }
    state.messages.push(user,assistant);
    state.undo=null;
    appendExchange(user,assistant);renderSuggestedReplies();renderControls();
    status('Answer ready.');
    restoreReplay(true);
    if(assistant.check&&privateReview){
      const controller=navigating=new AbortController();
      void runLive(assistant,controller.signal).finally(()=>{
        if(navigating===controller)navigating=undefined;
      });
    }
    focusReply(user);
    storeSession();
    return;
  }
  // Local controls remain usable offline. A model request must wait for the
  // actual service contract, even if the visitor submits during page load.
  if(!state.isConnected){
    state.isStreaming=true;
    renderControls();
    await reconnect();
    state.isStreaming=false;
    renderControls();
    if(!state.isConnected){
      if(!els['question-input'].value)els['question-input'].value=question;
      status('Interview unavailable. Your question stayed in this tab.','danger');
      storeSession();
      return;
    }
  }
  if(localRailway&&!window.confirm('Railway compatibility mode uses legacy retrieval and defaults to AI Engineer. Send this question and prior interview context for one potentially billable OpenAI reply? No automatic retry.\n\n'+question)){
    els['question-input'].value=question;
    status('Question kept as a draft. Nothing sent.');
    storeSession();
    return;
  }
  const memory=interviewContext(state.messages,question,MAX_HISTORY_MESSAGES);
  visibleCharacters = 0;
  state.messages.push(user,assistant);state.isStreaming=true;state.undo=null;
  appendExchange(user,assistant);renderSuggestedReplies();renderControls();status('Answering…');storeSession();
  focusReply(user);
  try {
    await streamQuestion(question,assistant,memory);
    status('Answer ready.');
  } catch (error) {
    assistant.isStreaming=false;assistant.interrupted=true;
    assistant.content='The interview service couldn’t answer right now. Try again or browse the published work.';
    assistant.related=[];assistant.citations=[];assistant.projectsUsed=[];assistant.followUps=[];assistant.checks=[];assistant.offerReplay=false;
    state.isConnected=false;state.mode=error instanceof IncompatibleService?'incompatible':'unreachable';
    if(!els['question-input'].value)els['question-input'].value=question;
    status('The service is unavailable. Try your question again or browse my work.','danger');
  } finally {
    if(streamRender){cancelAnimationFrame(streamRender);streamRender=0;}
    const article = $(assistant.id);
    assistant.offerReplay=!assistant.interrupted&&assistant.citations.some(citation=>citation.projectId==='condorchito');
    setAnswer(article.querySelector('.answer'), assistant.content);
    finishReplyView(article, assistant);
    article.setAttribute('aria-busy', 'false');
    state.isStreaming=false;renderSuggestedReplies();renderControls();storeSession();
  }
}

function bindEvents() {
  const menu=document.querySelector('.identity-contact');
  document.addEventListener('click',event=>{
    if(!menu.contains(event.target)||event.target.closest('a'))menu.open=false;
  });
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&menu.open){
      menu.open=false;
      menu.querySelector('summary').focus();
    }
  });
  menu.addEventListener('focusout',event=>{
    if(event.relatedTarget&&!menu.contains(event.relatedTarget))menu.open=false;
  });
  // Mobile Safari can shrink only the visual viewport for the keyboard.
  const viewport=window.visualViewport;
  const input=els['question-input'];
  function keepComposerVisible(){
    if(!viewport||document.activeElement!==input||viewport.scale!==1)return;
    const box=input.getBoundingClientRect();
    const overlap=box.bottom-viewport.offsetTop-viewport.height+18;
    if(overlap>0)window.scrollBy({top:overlap,behavior:'instant'});
  }
  viewport?.addEventListener('resize',keepComposerVisible);
  input.addEventListener('focus',()=>requestAnimationFrame(keepComposerVisible));
  for (const button of $('recruiter-actions').querySelectorAll('[data-request]')) {
    button.addEventListener('click', () => {
      if (!state.isStreaming) void submitQuestion(button.dataset.request);
    });
  }
  els['interview-form'].addEventListener('submit',event=>{
    event.preventDefault();if(state.isStreaming)return;
    const input = els['question-input'];
    const question = input.value.trim();
    if (!question) {
      status('Write a message before sending.', 'danger');
      input.focus();
      return;
    }
    input.value='';
    void submitQuestion(question);
  });
  els['question-input'].addEventListener('keydown',event=>{
    if(event.key==='Enter' && !event.shiftKey && !event.isComposing && !state.isStreaming) {event.preventDefault();els['interview-form'].requestSubmit();}
  });
  els['question-input'].addEventListener('input',storeSession);
  els['role-picker'].addEventListener('change',()=>{state.selectedRoleId=els['role-picker'].value;state.manualRole=state.selectedRoleId!=='auto';renderRoles();storeSession();});
  document.querySelectorAll('.starter-button').forEach(button=>{button.disabled=false;button.addEventListener('click',()=>fillQuestion(button.textContent));});
  els.reconnect.addEventListener('click',reconnect);
  els['suggest-reply'].addEventListener('click', () => {
    const list = els['suggested-replies'];
    list.hidden = !list.hidden;
    els['suggest-reply'].setAttribute('aria-expanded', String(!list.hidden));
  });
  els['clear-thread'].addEventListener('click',()=>{
    if(state.isStreaming)return;
    els['question-input'].value='';
    stopPolling();
    state.undo=storedPairs(state.messages);state.messages=[];state.details=[];renderConversation();status('New conversation. You can undo this.');storeSession();els['question-input'].focus();
  });
  els['undo-clear'].addEventListener('click',()=>{if(!state.undo)return;state.messages=state.undo;state.undo=null;renderConversation();status('Conversation restored.');storeSession();});
  window.addEventListener('pagehide',storeSession);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)storeSession();});
  let savingScroll=false;
  for(const target of [window,$('thread-scroll')]) target.addEventListener('scroll',()=>{if(savingScroll)return;savingScroll=true;requestAnimationFrame(()=>{storeSession();savingScroll=false;});},{passive:true});
}

function init() {
  restoreSession();
  if('scrollRestoration' in history)history.scrollRestoration='manual';
  els['question-input'].disabled=false;els['composer-tools'].hidden=false;
  bob=mountBob();
  const trigger=document.querySelector('.bob-open');
  if(privateReview){
    document.title=localRailway?'Railway compatibility · AI-lexandre + Condorchito':'Local · Condorchito + AI-lexandre';
    const note=element('small','private-mode',localRailway
      ? 'Legacy Railway · AI Engineer default · Approve each reply · No booking'
      : 'Mock answers · Local calendar review · No booking');
    document.querySelector('.identity-description').after(note);
    trigger.querySelector('.bob-link').textContent='Check my calendars';
    trigger.querySelector('.bob-purpose').textContent='Condorchito · Google + iCloud';
    trigger.onclick=()=>{if(!state.isStreaming)void submitQuestion('Check my calendars',{action:true})};
  }else trigger.onclick=()=>watchRun('column');
  bindEvents();renderRoles();renderConversation();
  // Give restored text its final font metrics before restoring the reading position.
  const restoreY=state.scrollY, restoreThread=state.threadTop||0;
  let interacted=false;
  const skipRestore=()=>{interacted=true};
  for(const name of ['pointerdown','keydown','input','wheel'])window.addEventListener(name,skipRestore,{once:true,passive:true});
  Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,800))]).then(()=>requestAnimationFrame(()=>{if(!interacted){window.scrollTo({top:restoreY,behavior:'instant'});$('thread-scroll').scrollTop=restoreThread;}}));
  void reconnect();
}

init();
