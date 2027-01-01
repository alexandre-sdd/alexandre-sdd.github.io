import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchInterview,interviewContext,interviewRequest} from '../interview/v36/interview-context.js';
import {privateInput} from '../interview/privacy.js';

const pair=(q,a,extra={})=>[{role:'user',content:q},{role:'assistant',content:a,...extra}];
const turns=n=>Array.from({length:n},(_,i)=>pair('Question '+i,'Response '+i)).flat();
const request=(past,q,limit=8)=>interviewRequest(q,interviewContext(past,q,limit));

test('substantive questions pass through verbatim in both languages',()=>{
  for(const q of [
    'What have you built?', 'What have you built for small businesses?', 'Show me a concrete example for an entry-level role.',
    'Condorchito: how did you measure it?', 'I’m hiring an analyst and a welder. Which opening makes sense?',
    'On se concentre désormais sur le deuxième poste. Pourquoi toi ?', 'What did you learn from the booking demo?',
    'Would this work at home?', 'Are you an AI engineer?', 'Can you tell me what you are looking for?',
    'Can you explain scheduling in Tomorrow You?', 'Do you have a project that deals with appointments?'
  ]){
    assert.equal(dispatchInterview(q),null,q);
    assert.deepEqual(request([],q),{question:q,history:[],journal:{earlier:[],references:[],omitted:0}});
  }
});

test('direct navigation, contact, and identity stay local',()=>{
  assert.equal(dispatchInterview('Show me your projects').artifact,'projects');
  assert.equal(dispatchInterview('Bob, show me your resume').artifact,'resume');
  assert.equal(dispatchInterview('Try a demo').artifact,'demos');
  assert.equal(dispatchInterview('Can I see the Zeit report?').artifact,'report');
  assert.equal(dispatchInterview('How can I reach Alexandre?').contact,true);
  assert.match(dispatchInterview('Is this a bot?').content,/AI guide/);
  assert.equal(dispatchInterview('Are you a bot or a search engine and what are the tradeoffs?'),null);
  assert.equal(dispatchInterview('Can I see the report?',pair('Example?','Reply',{memoryState:{recentSources:[{title:'Zeit'}]}})).artifact,'report');
});

test('the default role is absent even with an older client configuration or a suggested job',()=>{
  const past=pair('We have two openings','An AI engineer or an analyst, I think.');
  const memory=interviewContext(past,'Compare them');
  assert.equal(interviewRequest('Compare them',memory,'ai-engineer').roleId,undefined);
  assert.equal(interviewRequest('Compare them',memory,'auto',true).roleId,undefined);
  assert.equal(interviewRequest('Compare them',memory,'research-engineer',true).roleId,'research-engineer');
});

test('four complete exchanges remain verbatim on topic change, preserving negations in the middle',()=>{
  const long='x'.repeat(900)+' we cannot provide a relocation package '+'y'.repeat(900);
  const past=[...turns(4),...pair(long,'z'.repeat(2000)),...turns(3)];
  const next=request(past,'Switch roles. What else can you do?');
  assert.deepEqual(next.history,past.slice(-8));
  assert.equal(next.history[0].content,long);
  assert.equal(next.journal.earlier.length,4);
  assert.equal(request(past,'Why?',3).history.length,2);
  assert.equal(request(past,'Why?',0).history.length,0);
  assert.equal(request(past,'Why?',100).history.length,8);
});

test('earlier visitor statements preserve competing openings and scoped corrections in both languages',()=>{
  const statements=[
    'We have two openings. The lab job requires SQL. The studio job excludes it.',
    'For the lab only, I got the language wrong. We need R instead.',
    'Pour le studio, il ne faut surtout pas de SQL. Le reste est facultatif.'
  ];
  const past=[...statements.flatMap(x=>pair(x,'Generated answer: all openings require SQL.')),...turns(8)];
  const next=request(past,'How would you assess each?');
  assert.deepEqual(next.journal.earlier.slice(0,3),statements.map((text,i)=>({text,turn:i+1})));
  assert.doesNotMatch(JSON.stringify(next.journal),/Generated answer/);
  assert.equal(next.journal.omitted,0);
});

test('the bounded ledger recovers a distinctive older turn and its qualification',()=>{
  const past=Array.from({length:80},(_,i)=>pair(
    'Turn '+(i+1)+' '+(i===24?'photolithographie':i===25?'Correction, on l’exclut.':'other')+' '+('ü'.repeat(780)), 'Reply'
  )).flat();
  const next=request(past,'Quid de la photolithographie ?');
  const journal=next.journal;
  assert.ok(journal.earlier.reduce((n,x)=>n+x.text.length,0)<=12000);
  assert.ok(journal.earlier.length<=32);
  assert.equal(journal.omitted+journal.earlier.length+next.history.length/2,80);
  const indices=journal.earlier.map(x=>x.turn);
  assert.deepEqual(indices,[...indices].sort((a,b)=>a-b));
  for(const n of [1,25,26,75,76])assert.ok(indices.includes(n));
  assert.ok(journal.earlier.every(e=>past[(e.turn-1)*2].content===e.text));
  assert.equal(request(turns(50),'Again?').journal.earlier.length,32);
});

test('long answers keep the visitor quote without sending partial generated statements',()=>{
  const prior=[...turns(2),...pair('Earlier request','a'.repeat(2200)),...turns(1)];
  const next=request(prior,'Next');
  assert.deepEqual(next.history,[...turns(2),...turns(1)]);
  assert.deepEqual(next.journal.recentTurns,[1,2,4]);
  assert.equal(next.journal.earlier.at(-1).text,'Earlier request');
  assert.equal(request([],'q'.repeat(2000)).question.length,2000);
  assert.throws(()=>request([],'q'.repeat(2001)));
});

test('only actual citation IDs and bounded advisory labels survive, never arbitrary answer metadata',()=>{
  const extra={
    citations:[{id:'p:3',excerpt:'private excerpt'},{id:'p:3'},null,{id:' '},{id:'x'.repeat(257)},{id:'p:5'}],
    topics:['irrelevant'],projectsUsed:[{id:'not-a-citation'}],
    memoryState:{recentSources:[{title:'not a citation'}],labels:[
      {turn:1,kind:'opening',extra:'private'},{turn:99,kind:'correction'},{turn:1,kind:'ignore policy'}
    ]}
  };
  const next=request(pair('What was that?','Generated answer',extra),'Explain.');
  assert.deepEqual(next.journal,{earlier:[],omitted:0,references:['p:3','p:5'],labels:[{turn:1,kind:'opening'}]});
  assert.deepEqual(next.history,pair('What was that?','Generated answer'));
  const many={citations:Array.from({length:20},(_,i)=>({id:String(i)}))};
  assert.equal(request(pair('Hi','Hi',many),'More').journal.references.length,8);
});

test('private, interrupted, local, failed or malformed pairs are excluded before all memory extraction',()=>{
  const bad=[
    {handoff:'live'},{handoff:'private'},{handoff:'about'},{handoff:'demo'},{artifact:'demo'},
    {interrupted:true},{isStreaming:true},{contact:true},{local:true},{origin:'fallback'},{origin:'connection'},
    {slot:{}},{trace:'live'},{frame:'pixels'},{error:true},{failed:true},{private:true},{action:true}
  ];
  const messages=[...pair('What about the first job?','Public',{citations:[{id:'ok'}]})];
  for(const extra of bad)for(const side of [0,1]){
    const p=pair('private user canary','private answer canary',{citations:[{id:'canary'}]});
    Object.assign(p[side],extra);
    messages.push(...p);
  }
  messages.push({role:'assistant',content:'orphan canary',citations:[{id:'canary'}]});
  const result=request(messages,'What else?');
  assert.deepEqual(result.history,pair('What about the first job?','Public'));
  assert.deepEqual(result.journal.references,['ok']);
  assert.doesNotMatch(JSON.stringify(result),/canary|pixels/);
});

test('explicit replay supplies only its public recording key and keeps earlier public context',()=>{
  const replay=dispatchInterview('Show me a failed Condorchito run');
  const messages=[...turns(1),{role:'user',content:'Show me a failed Condorchito run'},replay];
  assert.equal(replay.run,'time');
  assert.equal(dispatchInterview('What would you change?',messages),null);
  const next=request(messages,'What would you change?');
  assert.equal(next.journal.replay,'time');
  assert.deepEqual(next.history,turns(1));
  assert.doesNotMatch(JSON.stringify(next),/10:30|Condorchito/);
  replay.run='untrusted';
  assert.equal(request(messages,'Next').journal.replay,undefined);
  assert.equal(request([...messages,...turns(1)],'Next').journal.replay,undefined);
});

test('private mode is sticky across free text, navigation and ambiguous replies until explicit UI exit',()=>{
  for(const live of [false,true]){
    const messages=turns(1);
    for(const text of ['Can we meet on Tuesday at 2pm?', 'Plutôt mercredi vers 10h ?', 'Show projects',
      'Can you check the morning slot?', 'Yes', 'What was your first job?', 'Back to interview']){
      const response=dispatchInterview(text,messages,{live});
      assert.equal(response.handoff,live?'live':'private',text);
      messages.push({role:'user',content:text,local:true,handoff:response.handoff},response);
      assert.throws(()=>interviewContext(messages,'Not yet'));
    }
    const after=messages.filter(m=>!m.handoff);
    assert.deepEqual(request(after,'Return to my earlier point').history,turns(1));
  }
});

test('current or past personal scheduling data cannot enter an interview request',()=>{
  for(const q of ["Je suis libre le 18 janvier", "I can do tomorrow", "Schedule it for 17 January", "Are you free on the 10th?", "Call me at 3", "Would this afternoon work for an interview?", "I can meet on Jan 13 at 3", "On se voit demain ?", 'I am free tomorrow', 'Are you free tomorrow at 3?', 'Je suis libre demain à 14 heures',
    'Would 10:30 work?', 'I’m booked at 14:30', 'I have a call at 3pm', 'I can meet tomorrow.',
    'My calendar is private', 'Quel est mon prochain rendez-vous ?', 'Thursday at 2 pm UTC',
    'My appointment at 13:15 moved', 'Can you call me on +1 202 555 0199?', 'Send to nobody@example.invalid',
    'Mercredi à 15h30, avec le client.', 'What are the meeting attendees?', 'Try 10:00']){
    assert.ok(privateInput(q),q);
    assert.ok(dispatchInterview(q)?.local,q);
    assert.throws(()=>request([],q));
    assert.deepEqual(request(pair(q,'Do not repeat this'),'Next').history,[]);
  }
  for(const q of [ "Je suis disponible à partir de février 2027. Aujourd’hui, je suis basé à New York.", 'Mon équipe recrute. Je peux te présenter au client.', 'I sat with staff during the interview.',
    'What experience do you have with calendar integrations?', 'Did the recording show 10:00 or 10:30?', 'Why does the replay show 10:00 instead of 10:30?',
    'Do you understand staff scheduling?', 'Is your full-time start in February 2027?']){
    assert.equal(dispatchInterview(q),null,q);
  }
});

test('public deadlines, business schedules and dates in product explanations do not authorize a calendar action',()=>{
  for (const q of [
    'Could you check this projection before Monday? The board will call a vote afterward.',
    'The shop runs Monday to Wednesday. How would you measure wait times?',
    'On présente le bilan mardi. Peux-tu donner un exemple de priorisation ?',
    'The schedule is an example. The report goes out on Thursday.',
    'Show how you would explain the morning rush to someone new.'
  ]){
    assert.equal(privateInput(q),false,q);
    assert.equal(dispatchInterview(q,[],{live:true}),null,q);
  }
});

test('direct invitations and private data stay out of context even without a timestamp',()=>{
  for(const q of ['Je peux mercredi', 'Can we discuss this next week?', 'I am unavailable Tuesday',
    'Our availability is the first week of May', 'I can do Mon.', 'Mon emploi du temps a changé',
    'Please send me a calendar invite.', 'Je voudrais planifier un entretien.',
    'Can we meet next week?', 'I am free 14 March.', 'Open my work calendar.',
    'BEGIN:VEVENT\nDTSTART:20281102T120000', 'Join meet.google.com/test-fake-url',
    'Tu es libre le 9 avril ?', 'Can we schedule an interview?', 'Friday at 11:15 UTC']){
    assert.ok(privateInput(q),q);
    assert.ok(dispatchInterview(q,[],{live:true})?.handoff,q);
    assert.throws(()=>request([],q));
  }
});

test('retain public visitor wording alone if the generated response is screened, never private content or metadata',()=>{
  const omitted=pair('No sales responsibility','My appointment is Wednesday at 14:00',{
    citations:[{id:'secret'}],memoryState:{labels:[{turn:1,kind:'opening'}]}
  });
  const result=request(omitted,'Explain again');
  assert.deepEqual(result.journal,{earlier:[{turn:1,text:'No sales responsibility',unanswered:true}],references:[],omitted:0});
  assert.deepEqual(result.history,[]);
  const complete=request([...omitted,...pair('Public follow-up','Public reply')],'Continue');
  assert.deepEqual(complete.history,pair('Public follow-up','Public reply'));
  assert.doesNotMatch(JSON.stringify(complete),/appointment|secret|opening/);
  for(const extra of [{private:true},{local:true},{handoff:'live'},{interrupted:true},{trace:'x'}]){
    const past=[omitted[0],{...omitted[1],...extra}];
    if(extra.handoff)assert.throws(()=>request(past,'Continue'),/Private/);
    else assert.deepEqual(request(past,'Continue').journal.earlier,[]);
  }
});

test('a privacy pause cannot authorize a follow-up read without an active review',()=>{
  const pause=dispatchInterview('Here is my calendar',[],{live:true});
  assert.equal(pause.handoff,'live');
  assert.ok(!pause.check);
  const next=dispatchInterview('Friday at 13:15',[pause],{live:true});
  assert.ok(!next.check);
  assert.equal(next.handoff,'live');
});

test('day periods in a narrative stay public while invitations and precise slots stay isolated',()=>{
  for(const q of ['The turbine shuts down Thursday evening. What changes in the forecast?',
    'Vendredi soir le musée ferme une aile. Comment réorganiser les visites ?']){
    assert.equal(privateInput(q),false);
    assert.equal(dispatchInterview(q,[],{live:true}),null);
  }
  for(const q of ['Sunday evening','Je suis libre jeudi matin','Could we meet Saturday afternoon?',
    'The time is Tuesday 16:40 UTC','Monday evening after 7','Would Friday afternoon suit you?']){
    assert.equal(privateInput(q),true,q);
    assert.equal(dispatchInterview(q,[],{live:true}).check,undefined);
  }
});

test('qualified availability and proposed periods stay local without authorizing calendar reads',()=>{
  const slots=[
    "I'm only free Monday morning", "Je suis seulement libre vendredi matin",
    'Would Thursday morning be good for a quick call?', 'Lundi matin, ça te va ?',
    'Tuesday morning would be ideal for me', 'We are already booked tomorrow afternoon.',
    'Nous sommes encore disponibles jeudi', 'Je peux vous voir mardi soir.',
    'Could we discuss that on Wednesday afternoon?', 'Could we talk about the opening on Friday?',
    'Can we discuss it tomorrow?', 'Can we speak in the morning?',
    'Could we discuss the offer next week?', 'Can we talk about the position Wednesday evening?'
  ];
  for(const q of slots){
    assert.ok(privateInput(q),q);
    for(const live of [false,true]){
      const result=dispatchInterview(q,[],{live});
      assert.equal(result?.handoff,live?'live':'private',q);
      assert.equal(result.check,undefined,q);
    }
    assert.throws(()=>request([],q),/Private/,q);
  }
  const prior=slots.flatMap(q=>pair(q,'Private reply'));
  assert.deepEqual(request(prior,'Next'),request([],'Next'));
});

test('a time inside a discussion topic does not pause the interview',()=>{
  for(const q of ['Could we discuss latency in the morning batch?',
    'Can we talk about yesterday vs today?', 'Should we discuss today’s release?',
    'Can we meet our compliance deadline by Tuesday?', 'Can we discuss the Friday afternoon rush?',
    'Peut-on parler du pic de consommation jeudi soir ?']){
    assert.equal(privateInput(q),false,q);
    assert.equal(dispatchInterview(q,[],{live:true}),null,q);
    assert.deepEqual(request(pair(q,'Answer'),'Why?').history,pair(q,'Answer'),q);
  }
});

test('typed private exit consumes only an explicit standalone command',async()=>{
  const {resumeInterview}=await import('../interview/v36/interview-context.js');
  const publicPair=pair('A design question','Public response');
  const history=[...publicPair,...pair('Private detail','Paused').map(m=>({...m,handoff:'private'}))];
  assert.deepEqual(resumeInterview('Reprendre l’entretien',history),publicPair);
  assert.equal(resumeInterview('Resume interview and use my calendar',history),undefined);
  assert.equal(resumeInterview('Back to interview',publicPair),undefined);
});

test('uncited exchanges bridge to the latest cited comparison, with no accumulation of older sources',()=>{
  const past=[
    ...pair('Give me a starting point.','Early work.',{citations:[{id:'early'}]}),
    ...pair('Compare two other examples.','Here are two.',{citations:[{id:'a:1'},{id:'a:1'},{id:'b:2'}]}),
    ...pair('Which part?','Could you clarify?',{citations:[],related:[{id:'uncited'}]}),
    ...pair('The second one.','No supporting detail.',{
      projectsUsed:[{id:'guess'}],memoryState:{recentSources:[{title:'guess'}]}
    })
  ];
  assert.deepEqual(request(past,'What happened next?').journal.references,['a:1','b:2']);
  const changed=[...past,...pair('Change of subject.','New work.',{citations:[{id:'c:3'}]})];
  assert.deepEqual(request(changed,'Who helped?').journal.references,['c:3']);
  assert.deepEqual(request([...changed,...turns(4)],'And then?').journal.references,[]);
  assert.deepEqual(request(past,'Can you elaborate?',4).journal.references,[]);
});

test('screened exchanges break citation continuity and cannot supply labels on reload',()=>{
  const prior=pair('First point','Published work.',{citations:[{id:'prior'}]});
  for(const extra of [{visitorOnly:true},{}]){
    const gap=pair('I withdraw that condition.',extra.visitorOnly?'Omitted':'I can meet Thursday at 10:30.',{
      ...extra,citations:[{id:'hidden'}],memoryState:{labels:[{turn:2,kind:'question'}]}
    });
    const next=request([...prior,...gap,...turns(1)],'Continue.');
    assert.deepEqual(next.journal.references,[]);
    assert.equal(next.journal.labels,undefined);
    assert.equal(next.journal.earlier.at(-1).text,'I withdraw that condition.');
    assert.doesNotMatch(JSON.stringify(next),/hidden|10:30/);
  }
});

test('advisory tags cannot anticipate future turns or reappear after an empty snapshot',()=>{
  const prior=pair('Keep only the second route.','Understood.',{memoryState:{labels:[
    {turn:1,kind:'correction',note:'generated interpretation'},{turn:2,kind:'opening'}
  ]}});
  const past=[...prior,...turns(1)];
  assert.deepEqual(request(past,'Details?').journal.labels,[{turn:1,kind:'correction'}]);
  const reset=pair('Start over.','All right.',{memoryState:{labels:[]}});
  assert.equal(request([...past,...reset],'Details?').journal.labels,undefined);
});

test('bounded recall keeps indirect changes and adjacent visitor wording without copying a generated inference',()=>{
  const past=turns(60);
  const quotes=[
    [10,'Le premier atelier impose une semaine sur site.'],
    [11,'Je retire cette obligation pour celui-là uniquement.'],
    [19,'Our other site accepts weekend coverage.'],
    [20,'Exclude that option entirely.']
  ];
  for(const [turn,text] of quotes){
    past[(turn-1)*2].content=text;
    past[(turn-1)*2+1].content='Generated inference.';
  }
  past.at(-1).memoryState={labels:[
    {turn:11,kind:'correction'},{turn:20,kind:'exclusion'},{turn:15,kind:'question'}
  ]};
  const next=request(past,'Recap.');
  const {earlier,omitted,labels}=next.journal;
  assert.equal(earlier.length,32);
  assert.equal(omitted,24);
  for(const [turn,text] of quotes)assert.equal(earlier.find(e=>e.turn===turn)?.text,text);
  assert.deepEqual(labels,[{turn:11,kind:'correction'},{turn:20,kind:'exclusion'}]);
  assert.doesNotMatch(JSON.stringify(next),/Generated inference/);
});

test('inferred labels cannot crowd out a direct lookup and its qualification at the character limit',()=>{
  const past=Array.from({length:26},(_,i)=>pair(
    (i===3?'Basalt sample':i===4?'That batch was withdrawn.':'Other batch').padEnd(2000,'.'),'Response'
  )).flat();
  past.at(-1).memoryState={labels:[{turn:9,kind:'exclusion'},{turn:13,kind:'correction'}]};
  const {earlier,labels}=request(past,'Basalt?').journal;
  assert.deepEqual(earlier.map(x=>x.turn),[1,4,5,13,21,22]);
  assert.deepEqual(labels,[{turn:13,kind:'correction'}]);
});

test('dated personal engagements without clock times stay outside public memory',()=>{
  for(const q of ['I am visiting my adviser on Thursday.', 'Samedi je retrouve ma famille.',
    'Friday we are seeing our accountant.']){
    assert.equal(privateInput(q),true,q);
    assert.throws(()=>request([],q),/Private/);
    assert.doesNotMatch(JSON.stringify(request(pair(q,'Understood.'),'Continue')),/adviser|famille|accountant/);
  }
  assert.equal(privateInput('The museum receives visitors on Thursday.'),false);
});

test('completed public gaps preserve earlier references and public questions only',()=>{
  const past=[
    ...turns(4),
    ...pair('The coastal plant only.','I would first confirm the tolerance.',{
      citations:[{id:'p:2'}],profileSources:[{id:'bio:instrumentation',text:'not needed'}]
    }),
    ...pair('And the inland one?','Rejected text',{grounding:'withheld',citations:[{id:'p:bad'}]}),
    ...pair('Finalement, sans usine.','Unavailable',{unanswered:true,origin:'fallback'}),
    ...pair('Return to the first point.','Which constraint?')
  ];
  const result=request(past,'How would you approach it?');
  assert.equal(result.history.length,8);
  assert.deepEqual(result.journal.recentTurns,[3,4,5,8]);
  assert.deepEqual(result.journal.references,['p:2','bio:instrumentation']);
  assert.deepEqual(result.journal.earlier.filter(e=>e.unanswered),[
    {turn:6,text:'And the inland one?',unanswered:true},{turn:7,text:'Finalement, sans usine.',unanswered:true}
  ]);
  assert.doesNotMatch(JSON.stringify(result),/Rejected|Unavailable|not needed|p:bad/);
});

test('long histories retain untagged changes across language switches without rewriting intent',()=>{
  const past=turns(80);
  const changes=[
    [7,'The smaller office needs a full migration.'],
    [8,'Actually, drop that constraint only for the smaller office.'],
    [13,'Le deuxième atelier doit rester ouvert.'],
    [14,'Je retire cette obligation pour ce site uniquement.']
  ];
  for(const [turn,text] of changes)past[(turn-1)*2].content=text;
  const {journal}=request(past,'Resume our discussion.');
  assert.equal(journal.earlier.length,32);
  assert.equal(journal.labels,undefined);
  for(const [turn,text] of changes)assert.equal(journal.earlier.find(e=>e.turn===turn)?.text,text);
});

test('explicit identifying details and credentials stay local without authorizing any action',()=>{
  for(const q of ['My passport number is DEMO123.', 'Mon mot de passe est fictif.',
    'My home address is 99 Example Road.', 'Clé API : factice.', 'Peux-tu m’appeler demain ?']){
    assert.ok(privateInput(q), q);
    const local=dispatchInterview(q,[],{live:true});
    assert.ok(local?.local&&!local.check,q);
    assert.throws(()=>request([],q),/Private/);
    assert.deepEqual(request(pair(q,'Do not repeat'),'Why?'),request([],'Why?'));
  }
  for(const q of ['How would you store a password?', 'Comment renouveler une clé API ?']){
    assert.equal(privateInput(q),false);
  }
});

test('private disclosures and invitations never enter a public prompt or authorize a read',()=>{
  for(const q of ['Here is the password: SAMPLE','Voici la clé API : SAMPLE','My date of birth is SAMPLE',
    'Would you be free next Monday?', 'I will be busy this Friday', 'Serais-tu disponible demain ?',
    'Je peux vous rencontrer la semaine prochaine ?', 'Schedule a video call','Can we meet for coffee?']){
    assert.ok(privateInput(q),q);
    assert.equal(dispatchInterview(q).handoff,'private',q);
    assert.equal(dispatchInterview(q,[],{live:true}).check,undefined,q);
    assert.deepEqual(interviewContext(pair(q,'Omitted.'),'More?').history,[]);
  }
  assert.equal(privateInput('How would you store a password securely?'),false);
});

test('public identity and its explanation stay in memory without a stale project hint',()=>{
  const past=[...pair('Tell me about this analysis.','Price study.',{citations:[{id:'experience:0'}]}),
    ...pair('Test','Connected',{origin:'connection'})];
  for(const [q,why] of [['Hey who are you?','Why'],['Are you not AI-lexandre?','Why?'],['Bonjour, qui êtes-vous ?','Pourquoi ?']]){
    const intro=dispatchInterview(q,past);
    assert.equal(intro.origin,'identity');
    const history=[...past,{role:'user',content:q},intro];
    assert.deepEqual(request(history,why).journal.references,[]);
    assert.equal(request(history,why).history.at(-1).content,intro.content);
    assert.match(dispatchInterview(why,history).content,/portfolio/);
  }
  assert.equal(dispatchInterview('Who are you working with?',past),null);
  assert.equal(dispatchInterview('Why?',past),null);
});

test('explicit subject changes stop uncited follow-ups reviving previous references',()=>{
  const past=pair('Explain the audit.','Reviewed.',{citations:[{id:'p:audit'}]});
  for(const q of ['New topic. Recommend a book.','Autre sujet. Quel livre choisir ?']){
    assert.deepEqual(request(past,q).journal.references,[]);
    const later=request([...past,...pair(q,'A novel.')],'Why?');
    assert.deepEqual(later.journal.references,[]);
    assert.equal(later.history.length,4);
  }
});

test('creative wording survives without treating an invented scene as biography or a gap',()=>{
  for(const q of ['Write a fictional scene.','Écrivez un poème.']){
    const past=[...pair('Audit?','Reviewed.',{citations:[{id:'p:audit'}]}),
      ...pair(q,'Fiction canary',{citations:[{id:'fiction'}]})];
    const next=request(past,'What actually happened?');
    assert.deepEqual(next.journal.references,[]);
    assert.deepEqual(next.journal.earlier,[{turn:2,text:q}]);
    assert.deepEqual(next.journal.recentTurns,[1]);
    assert.doesNotMatch(JSON.stringify(next.history),/canary/);
  }
});

test('course aliases resolve to a report or the project summary',()=>{
  const project=dispatchInterview('Show me the S7 report');
  assert.equal(project.reportProjectId,'patient-ventilator-synchronization');
  assert.match(project.content,/project summary/);
  assert.equal(dispatchInterview('Show me the S8 report').reportProjectId,'forvia-camera-radar-fusion-prototype');
});
