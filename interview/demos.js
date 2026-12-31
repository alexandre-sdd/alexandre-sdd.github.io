// What a visitor can really open, in the order to offer it. Shared by the page
// and the API, so a request that also asks something else gets the same list.
// Everything else in the portfolio is described, never offered as a demo.
export const openable=[
  {id:'tomorrow-you-demo',projectId:'tomorrow-you',title:'Tomorrow You',source:'project:tomorrow-you:summary',
    url:'https://tomorrow-you-production.up.railway.app/',
    en:'Tomorrow You is a live app. An AI interviews you about a choice you’re facing, then you talk with possible future versions of yourself. It also has a guided demo that asks for no personal information.',
    fr:'Tomorrow You est une application en ligne. Une IA vous interroge sur un choix que vous avez à faire, puis vous discutez avec des versions possibles de vous dans le futur. Il y a aussi une démo guidée, sans information personnelle.'},
  {id:'condorchito-demo',projectId:'condorchito',title:'Condorchito',source:'project:condorchito:replay-and-calendar-privacy',
    url:'https://alexandre-sdd.github.io/condorchito.html',
    en:'Condorchito is a recorded run. You watch my browser agent fill in a booking form step by step, you don’t control it.',
    fr:'Condorchito est un enregistrement. Vous regardez mon agent remplir un formulaire de réservation étape par étape, sans le piloter.'},
  {id:'zeit-demo',projectId:'zeit-project',title:'Zeit',source:'project:zeit-project:summary',
    url:'https://zeit-project-production.up.railway.app/',
    en:'Zeit is a live demo. You add tasks to a sample week and it builds the schedule around the fixed events.',
    fr:'Zeit est une démo en ligne. Vous ajoutez des tâches à une semaine d’exemple et l’outil construit le planning autour des événements fixes.'}
];

const fold=text=>text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const det='(?:(?:the|a|an|any|some|one|another|other|others|more|different|second|third|next|new|of|your|his|alexandre|s|those|these|live|working|interactive|public|real|un|une|des|les|la|le|l|de|d|du|tes|vos|ses|ton|votre|son|autre|autres|encore|nouvelle|nouveau) )*';
const thing='(?:demos?|projects?|projets?|(?:your|his|tes|vos|ses) (?:\\w+ )?(?:apps?|applications?|prototypes?|tools?|outils?|creations?|realisations?|work|stuff|things?)|prototypes?|apps?|one)';
const loose='(?:something|anything|things?|stuff|quelque chose|un truc|des trucs)';
const verb='(?:try|test|play with|play around with|use|open|essayer|tester|jouer avec|utiliser|ouvrir|manipuler)(?: out)?';
const may='(?:(?:can|could|may|might) (?:i|we)|(?:i|we) (?:can|could|may)|let me|is it possible to|(?:je|on) (?:peux|peut|pourrais|pourrait)|puis je|peut on|pourrais je|pourrait on|est ce (?:que (?:je|on)|qu on) (?:peux|peut)|c est possible d|possible d(?:e)?)';
const want='(?:(?:i|we) (?:want to|wanna|would (?:like|love) to|d (?:like|love) to)|j aimerais|je voudrais|je veux|j ai envie d(?:e)?)';
const soft='(?: (?:actually|maybe|just|also|please|then|aussi|bien|donc|alors))?';
const tail='(?: (?:(?:that |which )?you (?:have )?(?:built|made|have)|(?:that |which )?(?:i|we) (?:can|could) '+verb+'|else|to '+verb+'|online|live|que (?:tu as|vous avez) (?:faite?s?|construite?s?)|(?:a|que je peux|qu on peut) '+verb+'|(?:of|from|for|de|d|sur) '+det+'(?:projects?|projets?|yours|work)))*';
const requests=[
  may+soft+' '+verb+' '+det+'(?:'+thing+'|'+loose+')'+tail,
  want+soft+' '+verb+' '+det+thing+tail,
  '(?:what|which)(?: '+det+thing+')? (?:can|could) (?:i|we)'+soft+' '+verb,
  '(?:qu est ce que |que |quoi )?(?:je peux|puis je|on peut|peut on) '+verb+' quoi|(?:qu est ce que|que) (?:je peux|puis je|on peut|peut on) '+verb+'|quel(?:le)?s? '+det+thing+' (?:je peux|puis je|on peut|peut on|est ce que je peux) '+verb,
  '(?:(?:can|could|may) (?:i|we) (?:see|get|have|watch)|show me|give me|send me|is there|are there|do you have|have you got|you have|got|what about|how about|montre(?:z)?(?: moi)?|donne(?:z)?(?: moi)?|tu as|vous avez|as tu|avez vous|y a t il|il y a|je peux voir|puis je voir|on peut voir) '+det+'demos?'+tail,
  '(?:is there |do you have |have you got |got |y a t il |il y a |tu as |vous avez |as tu |avez vous )?'+det+'(?:'+thing+'|'+loose+') (?:(?:that |which )?(?:i|we) (?:can|could) (?:actually )?|to |a |que je (?:peux|puisse) |qu on peut )'+verb
].map(s=>new RegExp('\\b(?:'+s+')\\b','g'));
// These are requests only when nothing stands before them.
const whole=[new RegExp('^'+det+'demos?'+tail+'$'),new RegExp('^'+verb+' '+det+'(?:'+thing+'|'+loose+')'+tail+'$'),
  new RegExp('^(?:show|see|voir) '+det+'demos?'+tail+'$')];
const again=/^(?:(?:and|et|ok|show me|do you have|you have|got|is there|tu as|vous avez|il y a|y a t il) )*(?:another(?: one)?|(?:any |some )?others?(?: ones?)?|(?:any|some)thing else|one more|the next one|next(?: one)?|what else|any more|une autre|un autre|d autres|autre chose|encore une?|la suivante|le suivant)$/;
const other=/\b(?:questions?|examples?|exemples?|how|comment|solve|resoudre|like yours|similar|as an?|comme|my|our|mon|ma|mes|notre|nos|approach|method|methode|idea|idee|job|interview you)\b/;
const courtesy=/\b(?:please|thanks|thank you|hey|hi|hello|ok|okay|cool|great|nice|so|and|then|too|also|now|here|myself|directly|online|right now|bonjour|salut|merci|super|stp|svp|s il (?:te|vous) plait|alors|donc|et|moi meme|ici|directement|maintenant|en ligne|aussi)\b/g;
const parts=text=>text.split(/[.!?;,:]+|\b(?:and|et)\b(?=\s+(?:what|which|how|why|when|where|who|tell|quel|comment|pourquoi|dis|parle))/iu).map(fold).filter(Boolean);
const asks=part=>{
  const p=part.replace(/^(?:(?:please|hey|hi|hello|ok|okay|cool|great|nice|thanks|so|and|bonjour|salut|merci|super|alors|et) )+/,'').replace(/ (?:please|too|now|stp|svp|s il (?:te|vous) plait)$/,'');
  return !other.test(p)&&(whole.some(r=>r.test(p))||requests.some(r=>p.search(r)>=0));
};

/** Does any part of this message ask for something to try? */
export function wantsDemo(text,previous) {
  return parts(text).some(asks)||again.test(fold(text))&&typeof previous==='string'&&wantsDemo(previous,undefined);
}
/** The same, with nothing else asked. */
export function onlyWantsDemo(text,previous) {
  if(!wantsDemo(text,previous))return false;
  return again.test(fold(text))||parts(text).every(p=>{
    if(asks(p)&&whole.some(r=>r.test(p)))return true;
    let rest=p;
    if(asks(p))for(const r of requests)rest=rest.replace(r,' ');
    return !rest.replace(courtesy,' ').trim();
  });
}
/** A message that touches on trying things, for sending the list along. */
export const mentionsTrying=text=>/\b(?:demos?|try|essay\w+|tester|play with|hands on|prototypes?|live|en ligne)\b/.test(fold(text));
export const frenchText=text=>/\b(?:je|tu|vous|puis|peux|peut|on|une?|des|les|la|le|autres?|projets?|essayer|tester|voir|quelque|encore|montre\w*|merci|bonjour)\b/.test(fold(text));

const names={'tomorrow you':0,'tomorrow s you':0,'tomorrows you':0,condorchito:1,zeit:2};
const named=new RegExp('^(?:(?:'+may+'|'+want+')'+soft+' )?(?:(?:'+verb+'|see|voir|watch|regarder|show me|montre(?:z)?(?: moi)?) )?'+det+'(?:demo '+det+')?('+Object.keys(names).join('|')+')(?: demo)?(?: (?:please|stp|svp|s il (?:te|vous) plait))?$');
/** One of them asked for by name. The name alone is a topic, not a request. */
export function namedDemo(text) {
  const q=fold(text).replace(courtesy,m=>/^(?:hey|hi|hello|ok|okay|bonjour|salut|merci|thanks|alors|et|and|so)$/.test(m)?'':m).trim(), m=q.match(named);
  return m&&q!==m[1]?openable[names[m[1]]]:undefined;
}
/** Titles already offered: named in a reply to an earlier request to try one. */
export function offered(turns) {
  const seen=new Set();
  turns.forEach((turn,i)=>{
    if(turn.role!=='assistant')return;
    const asked=turns[i-1]?.content??'', before=turns.slice(0,Math.max(0,i-1)).findLast(t=>t.role==='user')?.content;
    if(turn.handoff==='replay')seen.add('condorchito-demo');
    if(turn.artifact==='zeit-demo'||turn.artifact==='tomorrow-you-demo')seen.add(turn.artifact);
    if(turn.demos||wantsDemo(asked,before))
      for(const d of openable)if(turn.demos?turn.demos.includes(d.id):turn.content.includes(d.title))seen.add(d.id);
  });
  return seen;
}
const single=/\b(?:one of|another|un de|une? de|autre|encore une?|next|suivante?|one more|one)\b/;
/** The reply to such a request, with the demos it offers. */
export function demoReply(question,turns=[],french=frenchText(question)) {
  const seen=offered(turns), left=openable.filter(d=>!seen.has(d.id)), lang=french?'fr':'en';
  const list=(left.length?left:openable).slice(0,left.length&&single.test(fold(question))?1:undefined);
  const lead=!left.length?(french?'C’est tout, il n’y en a que trois à ouvrir. Les revoici :':'That’s all of them. There are only three to open. Here they are again:'):
    list.length===1?(seen.size?(french?'Oui, il y en a une autre.':'Yes, here’s another one.'):(french?'Oui, essayez celui-ci.':'Yes, try this one.')):
    french?'Oui, vous pouvez en ouvrir '+(list.length===3?'trois':'deux')+' :':'Yes, there are '+(list.length===3?'three':'two')+' you can open:';
  return {demos:list.map(d=>d.id),language:lang,content:[lead,...list.map(d=>d[lang])].join('\n\n')};
}
