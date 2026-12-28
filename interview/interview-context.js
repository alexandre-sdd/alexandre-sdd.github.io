import {availability,projectResources} from './project-resources.js';

// Fixed facts from the public profile and project pages. These are rendered
// locally, never passed off as evidence retrieved by the deployed API.
export function profileReply(text, previous=''){
  if(/^(?:what|how) can i try (?:on this site|here)[?.!]*$/i.test(text)){
    return {offerReplay:true,content:'You can ask about Alexandre’s work, watch Condorchito fill a form, or type “Try a demo” to explore Zeit and Tomorrow You.'};
  }
  if(/\b(?:what am i looking at|what is this (?:site|page|website)|what does this (?:site|page) do)\b/i.test(text)){
    return {content:'This is Alexandre’s interactive portfolio. I’m AI-lexandre, an AI guide. Ask me about his work, then open a source to see what he built.'};
  }
  if(/\b(?:are you (?:an? )?(?:ai|bot|chatbot|real person)|is this (?:an? )?(?:bot|chatbot|ai)|making (?:things|this) up)\b/i.test(text)){
    return {content:'I’m an AI, and I can make mistakes. Some answers come straight from the site. Others are generated from Alexandre’s project notes and résumé. Check the linked sources for anything important.'};
  }
  if(/\b(?:where|how).*(?:get|find|source).*(?:information|facts|answers).*(?:about you|alexandre|about him)/i.test(text)){
    return {content:'The site searches Alexandre’s résumé and project write-ups for passages related to your question. You can open the sources under a generated answer to check it.'};
  }
  const french=/\b(?:quand|disponible|entretien|pourquoi|comment|commencer|poste)\b/i.test(text);
  if(/\b(?:when (?:can|could|would) (?:you|he|alexandre) start|(?:start|starting) date|(?:month|date).{0,35}start|available (?:for (?:a )?(?:full.time|work|a role)|to start)|disponible pour un poste|quand .{0,30}commencer)\b/i.test(text)){
    if(/\b(?:call|meeting|interview|appointment|entretien|project|internship|did|calendar)\b/i.test(text))return null;
    const intro=/what do you do|introduce yourself|tell me about yourself/i.test(text);
    const month=new Date(availability.replace(' ',' 1, ')).toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
    return {content:french?'Je suis disponible à temps plein à partir de '+month+'.':
      intro?'I’m a data scientist. At Tiffany, I studied how demand changed after 68 price changes. I can start full-time in '+availability+'.':availability+'.'};
  }
  if(/(?:contact|reach|email|joindre|écrire).*(?:interview|entretien|meeting|call)|(?:interview|entretien).*(?:contact|reach|email|joindre)/i.test(text)){
    return {contact:true,content:french?'Écris à Alexandre en proposant deux créneaux et ton fuseau horaire. Tu pourras confirmer l’entretien avec lui par e-mail.':
      'Email Alexandre two possible times and your time zone so you can agree on a slot.'};
  }
  if(/(?:why|pourquoi).*(?:new york|paris).*(?:new york|paris)/i.test(text)){
    return {content:french?'Alexandre indique New York et Paris sur son profil. Il n’a pas précisé ce qui a motivé ce choix.':
      'Alexandre lists New York and Paris on his profile. He hasn’t shared his reasons for choosing them here.'};
  }
  const selected=mentionedProject(text)||mentionedProject(previous);
  const project=projectResources.find(p=>p.title===selected);
  if(project?.role&&!/\b(?:chanel|tiffany|forvia|different|another|other)\b/i.test(text)){
    const evidence={projectsUsed:[{title:project.title,publicUrl:project.page,why:project.role}]};
    if(project.id==='tomorrow-you'&&/voice|elevenlabs/i.test(text)&&/yourself|personally|own|alone|from scratch|build|built/i.test(text)){
      return {...evidence,content:'I built the voice interaction into Tomorrow You, connecting the interview and generated scenarios to ElevenLabs. ElevenLabs supplied the voice model.'};
    }
    if(/\b(?:what (?:did you (?:personally |actually |yourself )?(?:build|own|contribute)|was your (?:own |personal )?(?:role|contribution))|which part did you build)\b/i.test(text)&&
       !/\b(?:why|compare|before|after|how|where|when|stack|technologies|else)\b/i.test(text)){
      const role=project.role.replace(/^(Built|Designed|Implemented|Formulated|Collaborated)\b/,v=>'I '+v.toLowerCase());
      return {...evidence,content:project.title+' — '+role};
    }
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
  const named=mentionedProject(question);
  // A list of demos must not steer retrieval to the first item when the
  // visitor explicitly selects a different one.
  if(named&&turns.at(-1)?.artifact==='demos'){
    memoryState={activeTopic:'projects',lastIntent:'project-specific',recentSources:[{title:named,sourceType:'project'}],askedEntities:[named]};
  }
  // The assistant often says “it”. Prefer the last explicitly selected
  // project over an incidental mention, and skip menus and handoffs.
  const last=turns.findLast(m=>m.role==='assistant'&&!m.artifact);
  const preceding=turns[turns.lastIndexOf(last)-1];
  const subject=mentionedProject(preceding?.content||'')||mentionedProject(last?.content||'')||
    (last?.projectsUsed?.length===1?mentionedProject(last.projectsUsed[0].title||''):undefined);
  let focus;
  const summary=['The visitor prefers plain language, two or three short sentences and one concrete example unless they ask for more. Answer in their language. Distinguish personal contributions from third-party tools. Never promise scheduling actions or invent personal motives.'];
  if(/which project|one project|recommend a project/i.test(question))summary.push('Recommend one project only. Name it first.');
  if(/back to|project you recommended|that project|what did you (?:personally )?build/i.test(question)&&!mentionedProject(question)){
    focus=subject;
    if(focus){
      memoryState={activeTopic:'projects',lastIntent:'project-specific',recentSources:[{title:focus,sourceType:'project'}],askedEntities:[focus]};
      const result=projectResources.find(p=>p.title===focus)?.result;
      summary.push('The visitor is returning to '+focus+'. Discuss that project only.');
      if(result)summary.push('Published project result for '+focus+' — '+result.slice(0,800));
    }
  }
  return {history,memoryState,subject,focus,conversationSummary:summary.join(' ')};
}

// The hosted interview API has no verbosity setting. Show the complete
// outgoing question before approval. Keep the original in chat and history.
export function modelQuestion(question,memory){
  const preferences=[];
  if(/\b(?:français|peux|présenter|pourquoi|comment)\b/i.test(question)){
    preferences.push('Réponds en français simple et naturel, sans jargon ni anglicismes.');
  }else if(!/\b(?:long|thorough|detailed|in depth|in detail|step.by.step|deep dive|détail|paragraphs?|words?|sentences?|phrases?)\b/i.test(question)){
    preferences.push('Use plain language. Answer in at most 45 words, with no recap.');
  }
  if(/which (?:other )?project|one project|recommend a project/i.test(question))preferences.push('Name just one project.');
  if(memory.focus){
    const project=projectResources.find(p=>p.title===memory.focus);
    if(project)preferences.push('Use only the evidence for '+project.title+'.');
  }
  const prompt=question+'\n\n'+preferences.join(' ');
  return preferences.length&&prompt.length<=2000?prompt:question;
}
