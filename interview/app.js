import {reviewClaims} from './checks.js';
import {buildIndex} from './evidence.js';
let portfolioDocs=[];
const portfolioIndex=Promise.all(['/content.json','/assets/condorchito/scores.json'].map(async url=>{
  const response=await fetch(url);
  if(!response.ok)throw Error('Missing portfolio data');
  return response.json();
})).then(([content,scores])=>{portfolioDocs=buildIndex(content,scores)}).catch(()=>{});
import {profileReply,interviewContext,modelQuestion,interviewRequest} from './interview-context.js';
import {liveView,runLive} from './live-review.js';
import {weeksAhead} from './schedule.js';
import {mountBob, addressedToBob, labLink} from './mini-bob.js';
import {conversationTurn} from './condorchito-chat.js';
import { evidenceUrl } from './urls.js';
import { portfolioDemos, recruiterReplies, requestedArtifact } from './recruiter-replies.js';
import { projectResources } from './project-resources.js';

const MAX_HISTORY_MESSAGES = 8;
const localRailway = window.INTERVIEW_CONFIG?.apiBaseUrl === '/railway';
const STORAGE_KEY = 'ai-lexandre-conversation-v1' + (localRailway ? '-railway' : '');
const params = new URLSearchParams(location.search);
const privateReview=location.hostname==='127.0.0.1'&&window.INTERVIEW_CONFIG?.privateReview===true;
let navigating=false;
const loopback = ['localhost','127.0.0.1'].includes(location.hostname);
const localRoles = [
  {id:'ai-engineer',label:'AI Engineer',summary:'Architecture, shipping, and reliable AI systems.'},
  {id:'ml-engineer',label:'ML Engineer',summary:'Data decisions, evaluation, and operational constraints.'},
  {id:'optimization-analytics',label:'Optimization / Analytics',summary:'Formulations, constraints, scheduling, and policy tradeoffs.'},
  {id:'research-engineer',label:'Research Engineer',summary:'Experiments, methodology, and research implementation.'},
  {id:'product-data-scientist',label:'Product / Data Scientist',summary:'User needs, stakeholder decisions, and product tradeoffs.'}
];
const state = {apiBaseUrl:'',apiOverride:'',mode:'unknown',roles:localRoles,selectedRoleId:'ai-engineer',manualRole:false,messages:[],isStreaming:false,isConnected:false,messageCounter:0,scrollY:0,details:[],undo:null};
const $ = (id) => document.getElementById(id);
const els = Object.fromEntries(['interview','conversation','interview-form','question-input','question-label','submit-status','submit-button','submit-label','clear-thread','undo-clear','suggest-reply','suggested-replies','role-picker','role-summary','role-description','composer-tools','starter-prompts','service-notice','reconnect','dev-panel','dev-status'].map(id=>[id,$(id)]));
const devMode = loopback && (params.has('dev') || Boolean(window.INTERVIEW_CONFIG?.showDevControls));
let bob;
let streamRender = 0;
let visibleCharacters = 0;

function storeSession() {
  try {
    sessionStorage.setItem('ai-lexandre-return-url',location.pathname+location.search);
    state.details=[...els.conversation.querySelectorAll('details[id][open]')].map(el=>el.id);
    sessionStorage.setItem(STORAGE_KEY,JSON.stringify({version:1,messages:state.messages.filter(m=>m.handoff!=='live'),selectedRoleId:state.selectedRoleId,manualRole:state.manualRole,messageCounter:state.messageCounter,draft:els['question-input'].value,scrollY:window.scrollY,threadTop:$('thread-scroll').scrollTop,apiOverride:state.apiOverride,details:state.details}));
  } catch { /* The interview still works with storage blocked or full. */ }
}

function restoreSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    if (saved?.version !== 1 || !Array.isArray(saved.messages)) return;
    state.messages = saved.messages.filter(m=>m && ['user','assistant'].includes(m.role) && typeof m.content==='string' && typeof m.id==='string').map(m=>({...m,isStreaming:false,interrupted:m.isStreaming || m.interrupted}));
    state.selectedRoleId = saved.selectedRoleId || state.selectedRoleId;
    state.manualRole = saved.manualRole === true;
    state.messageCounter = Number(saved.messageCounter) || state.messages.length;
    state.scrollY = Number(saved.scrollY) || 0;
    state.threadTop = Number(saved.threadTop) || 0;
    state.details = Array.isArray(saved.details) ? saved.details : [];
    state.apiOverride = saved.apiOverride || '';
    els['question-input'].value = typeof saved.draft==='string' ? saved.draft : '';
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
  els['question-input'].placeholder = ['demo','live'].includes(last?.handoff) ? 'Suggest a time or ask a question…' : inChat ? 'Reply to AI-lexandre…' : 'Ask AI‑lexandre…';
  els['question-label'].textContent = inChat ? 'Your reply' : 'Your question';
  els['submit-button'].disabled = state.isStreaming;
  els['submit-button'].setAttribute('aria-busy',String(state.isStreaming));
  els['submit-label'].textContent = state.isStreaming ? 'Answering' : 'Send';
  els['clear-thread'].disabled = state.isStreaming;
  els['clear-thread'].hidden = state.messages.length===0;
  els['undo-clear'].hidden = !state.undo;
  els['role-picker'].disabled = state.isStreaming;
  els['starter-prompts'].hidden = state.messages.length>0;
  $('recruiter-actions').hidden = inChat;
  els['service-notice'].hidden = state.isConnected || state.mode==='unknown';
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
  if (!state.roles.some(r=>r.id===state.selectedRoleId)) state.selectedRoleId=state.roles[0]?.id || 'ai-engineer';
  els['role-picker'].value=state.selectedRoleId;
  const role=state.roles.find(r=>r.id===state.selectedRoleId);
  els['role-summary'].textContent=`Role focus: ${role?.label || 'AI Engineer'}`;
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

function projectForReportRequest(question, titles) {
  const text = question.toLowerCase().trim().replace(/[?.!]+$/, '').trim();
  const request = text.match(/^(?:(?:can|could) (?:i (?:see|read|get)|you (?:show|send|give)(?: me)?) |(?:show|send|give)(?: me)? |is there )?(?:the |a )?(?:(.+?) )?report(?: (?:for|on|about|of) (.+))?$/);
  if (!request) return undefined;
  const subject = request[2] ?? request[1];
  if (!subject) return titles.length === 1 ? projectResources.find(project => project.title === titles[0]) : undefined;
  const matches = projectResources.filter(({title, id, report}) => {
    const name = title.toLowerCase();
    return subject === name || (subject.length >= 3 && name.startsWith(subject + ' ')) ||
      subject === id || subject === report?.title.toLowerCase();
  });
  if (matches.length === 1) return matches[0];
}

function evidenceFor(message) {
  const entries=[];
  for(const source of message.projectsUsed || []) {
    const url=evidenceUrl(source.publicUrl);if(!url)continue;
    entries.push({url,title:source.title,description:source.why || 'Published portfolio evidence'});
  }
  for(const citation of message.citations || []) {
    const url=evidenceUrl(citation.publicUrl);if(!url)continue;
    const existing=entries.find(e=>e.url===url);
    if(existing) {if(!existing.excerpt)existing.excerpt=citation.excerpt;continue;}
    entries.push({url,title:citation.citationLabel || 'Published evidence',excerpt:citation.excerpt});
  }
  const chanel=entries.find(e=>/case-study-chanel|Combination_Outlier_Detection/.test(e.url));
  if(chanel) {
    // This is the public method document behind the cited CHANEL case study.
    const note={url:'/assets/projects/Combination_Outlier_Detection.pdf',title:'Combination Outlier Detection',description:'CHANEL · public method note. Company data and code are confidential.'};
    if(/chanel|craft|combination_outlier/i.test(`${entries[0].title} ${entries[0].url}`)) entries.unshift(note);
    else entries.push(note);
  }
  const seen=new Set();
  return entries.filter(e=>{if(seen.has(e.url))return false;seen.add(e.url);return true;});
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
    const scheduling=answer.handoff==='demo';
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
  for(const issue of answer.checks||[])article.append(element('p','reply-note',issue));
  if(answer.origin==='fallback')article.append(element('p','reply-note','The model was unavailable. This reply uses a local portfolio summary.'));
  if (answer.interrupted) {
    article.append(element('p', 'reply-note', 'Reply interrupted. You can send the question again.'));
  }
  appendReplyDetails(article, answer);
}

function watchRun(run){
  if(state.isStreaming)return;
  const question={column:'Watch Condorchito',time:'Show me a failed Condorchito run',demo:'Try a time'}[run];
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
  if(answer.handoff==='live'&&privateReview){
    label.append(element('span','','Local · Read only'));
    card.append(label,body,actions);
    article.append(card);
    liveView(card,body,actions,answer,choice=>{
      if(navigating||state.isStreaming)return;
      if(choice.monday)void submitQuestion('Check my calendars',{action:true,week:choice.monday});
      else void submitQuestion('Can we meet on '+choice.date+' at '+choice.time+' UTC?');
    });
    return;
  }
  if(answer.handoff==='demo'||answer.handoff==='live'){
    label.append(element('span','','Demo calendar'));
    card.append(label,body);
    if(answer.proposal){
      const [date,time]=answer.proposal.split(' · ');
      const line=element('strong','bob-time',date);
      line.append(element('span','',time));
      body.prepend(line);
    }
    link('Edit in calendar',labLink(answer.slot));
    const email=document.querySelector('.identity-contact a[href^="mailto:"]');
    if(email){
      const mail=new URL(email.href);
      if(answer.proposal){
        mail.searchParams.set('subject','Interview request');
        mail.searchParams.set('body','Hi Alexandre,\n\nWould '+answer.proposal+' work for a 30-minute conversation?');
        // Mail clients expect percent-encoded spaces in mailto URIs.
        mail.search=mail.search.replaceAll('+','%20');
      }
      link(answer.proposal?'Draft an email':'Email Alexandre',mail.href);
    }
    if(!answer.proposal&&!answer.slot?.days?.length)button('Try Tuesday at 2 pm',()=>fillQuestion('Tuesday at 2 pm UTC'));
  }else if(answer.handoff==='about'){
    if(privateReview)button('Check my calendars',()=>{if(!state.isStreaming&&!navigating)void submitQuestion('Check my calendars',{action:true})});
    if(!answer.replay)button('Watch a missed time',()=>watchRun('time'));
    link('How I built it','/condorchito.html');
  }else{
    label.append(element('span','','Recorded run'));
    card.append(label,element('div','bob-media'));
    button('Play here',()=>bob.inline(card,answer.run),'bob-resume');
    button('Full replay',()=>bob.expand(answer.run),'bob-full').setAttribute('aria-haspopup','dialog');
    button('Try your own time',()=>watchRun('demo'),'bob-try');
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

async function reconnect() {
  els.reconnect.disabled=true;
  try {
    const [healthResponse,configResponse]=await Promise.all([
      fetch(`${state.apiBaseUrl}/v1/health`,{signal:AbortSignal.timeout(6000)}),
      fetch(`${state.apiBaseUrl}/v1/config`,{signal:AbortSignal.timeout(6000)})
    ]);
    if(!healthResponse.ok || !configResponse.ok)throw new Error('Interview unavailable');
    const [health,config]=await Promise.all([healthResponse.json(),configResponse.json()]);
    state.mode=health.mode;
    if(config.roles?.length)state.roles=config.roles;
    state.isConnected=true;
    if(!state.isStreaming)status();
  } catch {
    state.isConnected=false;state.mode='unreachable';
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
  if(typeof payload?.answer!=='string')throw new Error('Incomplete interview answer');
  Object.assign(message,{origin:payload.origin,content:payload.answer,citations:payload.citations || [],projectsUsed:payload.projectsUsed || [],followUps:payload.followUps || [],memoryState:payload.memoryState,isStreaming:false,interrupted:false});
  state.mode=payload.mode;state.isConnected=true;
}

async function streamQuestion(question,message,memory) {
  const response=await fetch(`${state.apiBaseUrl}/v1/interview/stream`,{method:'POST',headers:{'Content-Type':'application/json',...(localRailway?{'x-approve-generation':'once'}:{})},body:requestBody(question,memory),signal:AbortSignal.timeout(90000)});
  if(!response.ok || !response.body)throw new Error('Streaming unavailable');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='',finished=false;
  function handleFrame(frame) {
    const data=frame.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
    if(!data)return;
    const event=JSON.parse(data);
    if(event.type==='meta') {message.projectsUsed=event.projectsUsed || [];message.citations=event.citations || [];}
    if(event.type==='token') {message.content+=event.text || '';renderStream(message);}
    if(event.type==='done') {finishAnswer(message,event.payload);finished=true;}
    if(event.type==='error')throw new Error('Stream failed');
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
  const original=question;
  question=addressedToBob(question)||question;
  const memory=buildConversationMemory(question,portfolioDocs);
  const user={id:nextMessageId(),role:'user',content:original,action};
  const assistant={id:nextMessageId(),role:'assistant',content:'',citations:[],projectsUsed:[],followUps:[],isStreaming:true};
  const lastAnswer = state.messages.findLast(m=>m.role==='assistant'&&!m.handoff);
  const recentSources = lastAnswer?.memoryState?.recentSources ?? lastAnswer?.projectsUsed ?? [];
  const titles = [...new Set(recentSources.map(source => source.title))];
  const artifact = requestedArtifact(question, titles.length === 1 ? titles[0] : undefined, {
    question: memory.history.findLast(t=>t.role==='user')?.content,
    answer: lastAnswer?.content
  });
  const reportProject = artifact ? undefined : projectForReportRequest(question, titles);
  const profile=original===question?profileReply(question):null;
  const handoff=profile||artifact||reportProject?null:conversationTurn(original,state.messages.at(-1),new Date(),privateReview);
  if(handoff?.check){
    if(week&&weeksAhead().includes(week))handoff.slot={monday:week,days:[]};
    if(navigating){
      handoff.check=false;
      handoff.content='I’m still checking the previous request. Try again when it finishes.';
    }
  }
  // An unrecognized agent command must not fall through to a paid chat request.
  if(original!==question && !artifact && !reportProject && !handoff){
    els['question-input'].value=original;
    status('Condorchito handles scheduling. To ask AI-lexandre instead, remove the name and send again.', 'danger');
    els['question-input'].focus();
    return;
  }
  if (profile || artifact || reportProject || handoff) {
    const demo = portfolioDemos[artifact];
    if (profile) {
      Object.assign(assistant,profile,{isStreaming:false});
    } else if (handoff) {
      Object.assign(assistant,handoff,{isStreaming:false});
      user.handoff=assistant.handoff;
    } else if (reportProject) {
      assistant.artifact = 'report';
      assistant.reportProjectId = reportProject.id;
      assistant.content = reportProject.report
        ? `Here’s the published report for ${reportProject.title}.`
        : `There’s no standalone public report for ${reportProject.title}. You can ${reportProject.repository ? 'visit the repository' : 'read the project summary'} below.`;
      assistant.isStreaming = false;
      assistant.memoryState = {
        activeTopic:'projects', lastIntent:'project-specific', askedEntities:memory.memoryState?.askedEntities || [],
        recentSources:[{title:reportProject.title,sourceType:'project'}]
      };
    } else {
      Object.assign(assistant, recruiterReplies[artifact], {artifact, isStreaming:false});
    }
    if (artifact === 'projects') {
      assistant.memoryState = {
        activeTopic:'projects', lastIntent:'project-list', askedEntities:memory.memoryState?.askedEntities || [],
        recentSources:[{title:'Chanel Europe Analytics Pipeline',sourceType:'case-study'},{title:'Zeit',sourceType:'project'},{title:'Tomorrow You',sourceType:'project'}]
      };
    } else if (demo || artifact === 'demos') {
      assistant.memoryState = {
        activeTopic:'projects', lastIntent:demo ? 'project-specific' : 'project-list', askedEntities:memory.memoryState?.askedEntities || [],
        recentSources:(demo ? [demo] : Object.values(portfolioDemos)).map(({title}) => ({title,sourceType:'project'}))
      };
    }
    state.messages.push(user,assistant);
    state.undo=null;
    appendExchange(user,assistant);renderSuggestedReplies();renderControls();
    status('Answer ready.');
    restoreReplay(true);
    if(assistant.check){
      navigating=true;
      void runLive(assistant).finally(()=>{navigating=false});
    }
    focusReply(user);
    storeSession();
    return;
  }
  assistant.topics=memory.topics;
  if(assistant.topics.includes('condorchito')){
    const prior=state.messages.at(-1);
    assistant.replay=prior?.run||prior?.replay;
  }
  const prompt=modelQuestion(question,memory);
  if(localRailway&&!window.confirm('Send this question and prior interview context to Railway for one potentially billable OpenAI reply? No automatic retry.\n\n'+prompt)){
    els['question-input'].value=original;
    status('Question kept as a draft. Nothing sent.');
    storeSession();
    return;
  }
  visibleCharacters = 0;
  state.messages.push(user,assistant);state.isStreaming=true;state.undo=null;
  appendExchange(user,assistant);renderSuggestedReplies();renderControls();status('Answering…');storeSession();
  focusReply(user);
  try {
    try {await streamQuestion(prompt,assistant,memory);}
    catch {
      if(localRailway)throw new Error('Railway stream interrupted. Automatic retry disabled.');
      status('Trying the standard response…');
      const response=await fetch(`${state.apiBaseUrl}/v1/interview/respond`,{method:'POST',headers:{'Content-Type':'application/json'},body:requestBody(prompt,memory),signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw new Error('Interview unavailable');
      finishAnswer(assistant,await response.json());
    }
    assistant.checks=reviewClaims(assistant.content,memory.scope);
    if(memory.scope.length){
      const ids=new Set(memory.scope.map(d=>d.id));
      const matched=item=>ids.has(item.projectId)||memory.scope.some(d=>d.title===item.title);
      assistant.citations=assistant.citations.filter(matched);
      assistant.projectsUsed=memory.scope.map(d=>({title:d.title,projectId:d.id,publicUrl:d.page,why:'Portfolio context supplied for this answer'}));
    }
    status('Answer ready.');
  } catch {
    assistant.isStreaming=false;assistant.interrupted=true;
    if(!assistant.content)assistant.content='The interview service couldn’t answer right now. Your question is saved; try again or browse the published work.';
    state.isConnected=false;state.mode='unreachable';
    if(!els['question-input'].value)els['question-input'].value=question;
    status('The service is unavailable. Try your question again or browse my work.','danger');
  } finally {
    if(streamRender){cancelAnimationFrame(streamRender);streamRender=0;}
    const article = $(assistant.id);
    // Offer concrete evidence alongside relevant answers, without interrupting chat.
    assistant.offerReplay=assistant.topics.includes('condorchito')||Boolean(state.isConnected&&/\b(?:agents?|agentic|computer[- ]use|browser automation|playwright|holo)\b/i.test(question));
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
  els['role-picker'].addEventListener('change',()=>{state.selectedRoleId=els['role-picker'].value;state.manualRole=true;renderRoles();storeSession();});
  document.querySelectorAll('.starter-button').forEach(button=>{button.disabled=false;button.addEventListener('click',()=>fillQuestion(button.textContent));});
  els.reconnect.addEventListener('click',reconnect);
  els['suggest-reply'].addEventListener('click', () => {
    const list = els['suggested-replies'];
    list.hidden = !list.hidden;
    els['suggest-reply'].setAttribute('aria-expanded', String(!list.hidden));
  });
  els['clear-thread'].addEventListener('click',()=>{
    if(state.isStreaming)return;
    state.undo=state.messages;state.messages=[];state.details=[];renderConversation();status('New conversation. You can undo this.');storeSession();els['question-input'].focus();
  });
  els['undo-clear'].addEventListener('click',()=>{if(!state.undo)return;state.messages=state.undo;state.undo=null;renderConversation();status('Conversation restored.');storeSession();});
  window.addEventListener('pagehide',storeSession);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)storeSession();});
  let savingScroll=false;
  for(const target of [window,$('thread-scroll')]) target.addEventListener('scroll',()=>{if(savingScroll)return;savingScroll=true;requestAnimationFrame(()=>{storeSession();savingScroll=false;});},{passive:true});
}

function init() {
  restoreSession();
  // Local QA may select a loopback fixture. Public URLs cannot redirect chat.
  const override=params.get('api') || state.apiOverride;
  state.apiOverride=!privateReview && loopback &&
    /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(override) ? override : '';
  state.apiBaseUrl=(state.apiOverride || window.INTERVIEW_CONFIG?.apiBaseUrl || window.INTERVIEW_CONFIG?.localApiBaseUrl || '').trim().replace(/\/+$/,'');
  if('scrollRestoration' in history)history.scrollRestoration='manual';
  els['question-input'].disabled=false;els['composer-tools'].hidden=false;
  bob=mountBob();
  const trigger=document.querySelector('.bob-open');
  if(privateReview){
    document.title=localRailway?'Railway · AI-lexandre + Condorchito':'Local · Condorchito + AI-lexandre';
    const note=element('small','private-mode',localRailway?'Railway · Approval per reply · No booking':'Private · Live Holo 4B · No booking');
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

function buildConversationMemory(question,docs) {
  return interviewContext(state.messages,question,MAX_HISTORY_MESSAGES,docs);
}

void portfolioIndex.then(init);
