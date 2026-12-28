import {projectResources} from './project-resources.js';

// Fixed facts from the public profile and project pages. These are rendered
// locally, never passed off as evidence retrieved by the deployed API.
export function profileReply(text, previous=''){
  const french=/\b(?:quand|disponible|entretien|pourquoi|comment|commencer|poste)\b/i.test(text);
  if(/\b(?:when (?:can|could|would) (?:you|he|alexandre) start|(?:start|starting) date|(?:month|date).{0,35}start|available (?:for (?:a )?(?:full.time|work|a role)|to start)|disponible pour un poste|quand .{0,30}commencer)\b/i.test(text)){
    if(/\b(?:call|meeting|interview|appointment|entretien|project|internship|did|calendar)\b/i.test(text))return null;
    const intro=/what do you do|introduce yourself|tell me about yourself/i.test(text);
    return {content:french?'Je suis disponible à temps plein à partir de février 2027.':
      intro?'I’m a data scientist. At Tiffany, I studied how demand changed after 68 price changes. I can start full-time in February 2027.':'February 2027.'};
  }
  if(/(?:contact|reach|email|joindre|écrire).*(?:interview|entretien|meeting|call)|(?:interview|entretien).*(?:contact|reach|email|joindre)/i.test(text)){
    return {contact:true,content:french?'Écris-moi avec deux créneaux et ton fuseau horaire. Tu pourras confirmer directement avec Alexandre.':
      'Email me a couple of times that work for you, with your time zone. You can confirm the details with Alexandre directly.'};
  }
  if(/(?:why|pourquoi).*(?:new york|paris).*(?:new york|paris)/i.test(text)){
    return {content:french?'Mon profil indique New York et Paris. Alexandre n’a pas précisé pourquoi il a choisi ces deux villes.':
      'Alexandre lists New York and Paris on his profile. He hasn’t shared his reasons for choosing them here.'};
  }
  if(/voice|elevenlabs/i.test(text)&&/yourself|personally|own|alone|from scratch/i.test(text)&&
    (/tomorrow you/i.test(text)||(!/zeit|chanel|tiffany/i.test(text)&&/tomorrow you/i.test(previous)))){
    return {content:'I built the voice interaction into Tomorrow You, connecting the interview and generated scenarios to ElevenLabs. ElevenLabs supplied the voice model.'};
  }
  return null;
}

function mentionedProject(answer){
  const text=answer.toLowerCase();
  return projectResources.map(({title})=>({title,index:text.indexOf(title.toLowerCase())}))
    .filter(p=>p.index>=0).sort((a,b)=>a.index-b.index)[0]?.title;
}

export function interviewContext(messages,question,limit=8){
  // No slot, free/busy result, frame, or text from either side of a handoff.
  const turns=messages.filter(m=>m.content&&!m.isStreaming&&!m.interrupted&&!m.handoff);
  const history=turns.slice(-limit).map(({role,content})=>({role,content:content.slice(0,2000)}));
  let memoryState=turns.findLast(m=>m.role==='assistant'&&m.memoryState)?.memoryState;
  const summary=['The visitor prefers plain language, two or three short sentences and one concrete example unless they ask for more. Answer in their language. Distinguish personal contributions from third-party tools. Never promise scheduling actions or invent personal motives.'];
  if(/which project|one project|recommend a project/i.test(question))summary.push('Recommend one project only. Name it first.');
  if(/back to|project you recommended|that project|what did you (?:personally )?build/i.test(question)&&!mentionedProject(question)){
    const focus=turns.filter(m=>m.role==='assistant'&&!m.artifact).reverse().map(m=>mentionedProject(m.content)).find(Boolean);
    if(focus){
      memoryState={activeTopic:'projects',lastIntent:'project-specific',recentSources:[{title:focus,sourceType:'project'}],askedEntities:[focus]};
      summary.push('The visitor is returning to '+focus+'. Discuss that project only.');
    }
  }
  return {history,memoryState,conversationSummary:summary.join(' ')};
}
