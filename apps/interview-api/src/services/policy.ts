import { career, loadGeneratedCorpus, monthOf, ownerFacts, portfolioFacts, recentWork, type KnowledgeFact } from "@portfolio/interview-core";
import { assertion } from "./assertions.js";
import { incorrectEquality } from "./grounding.js";
import { languageOf } from "./language.js";
import { content, credential, employment, normalize, purpose, stem, type Failure } from "./claims.js";
import { suppliedRecords, visitorTurns } from "./contract.js";
import { invented } from "./degrees.js";
import { datesLine, factOf, namedPositions, recentLine, severalRecent } from "./answers.js";
import { openable } from "../../../../interview/demos.js";
import type { LlmGenerationInput } from "./interview-service.js";

// The owner's rule: a sentence passes unless it carries a serious risk. Those
// are figures, names, roles, results, use, other people's reactions and
// consequential acts that the records do not state. Rewording is never a
// reason to block. Privacy, status and commitments are judged in sensitive.ts.
export interface Risk {reason:Failure; contradicted?:boolean; foreign?:boolean; instead?:{answer:string,citationIds:string[],profileIds:string[],always?:boolean}}

interface Doc {assignment:string; text:string; figures:ReturnType<typeof figures>; stems:Set<string>; employers:string[]; status:string; id:string; date?:string}
const inWords=(s:string,w:string)=>(" "+s+" ").includes(" "+w+" ");

// Judge against everything that is published, not only what was retrieved.
let published:Doc[]|undefined;
// Reading a record is the same work for every answer, so do it once.
const read=new WeakMap<object,Doc>();
function documents(input:LlmGenerationInput):Doc[] {
  const make=(id:string,assignment:string,raw:string,status="",date?:string):Doc=>{
    const text=normalize(raw);
    return {id,assignment,text,figures:figures(raw),stems:new Set(text.split(" ").map(stem)),employers:employers.filter(e=>inWords(text,e)),status,date};
  };
  const once=(of:object,build:()=>Doc)=>{const d=read.get(of)??build();read.set(of,d);return d;};
  const passage=({chunk}:{chunk:(typeof input.evidence)[number]["chunk"]})=>
    once(chunk,()=>make(chunk.id,chunk.assignmentId??chunk.projectId??chunk.sourceId,[chunk.title,chunk.sourceId,chunk.text].join(". "),chunk.facts?.[0]?.status));
  const fact=(f:KnowledgeFact)=>once(f,()=>make(f.sourceId,f.assignmentId,[f.en,f.fr,(f.aliases??[]).join(", "),f.date??""].join(" "),f.status,f.origin==="portfolio"?f.date:undefined));
  published??=[...loadGeneratedCorpus().chunks.map(chunk=>passage({chunk})),...portfolioFacts.filter(f=>f.public).map(fact)];
  const known=new Set(published.map(d=>d.id));
  return [...published,...suppliedRecords(input).filter(m=>!known.has(m.chunk.id)).map(passage),
    ...(input.owner?.length?[...ownerFacts,...input.owner.filter(f=>!ownerFacts.includes(f))]:ownerFacts).filter(f=>f.public).map(fact)];
}

const employers=["chanel","tiffany","sigma","nantes","columbia","cuimc","forvia","centralesupelec"];
const aliasList=[...portfolioFacts,...ownerFacts].flatMap(f=>(f.aliases??[]).map(a=>[normalize(a),f.assignmentId] as const));
function subjects(docs:Doc[],t:string) {
  const direct=new Set(aliasList.filter(([a])=>inWords(t,a)&&!employers.includes(a)).map(([,id])=>id));
  const named=employers.filter(e=>inWords(t,e));
  const byEmployer=new Set(docs.filter(d=>named.some(e=>d.employers.includes(e))).map(d=>d.assignment));
  return {direct,named,byEmployer};
}

// ---- Shapes of a sentence ----
const unsure=/\b(?:can t|cannot|don t|do not|unable to|couldn t|not sure|ne peux pas|ne sais pas|n ai pas|unknown|unconfirmed|not measured|pas mesure|won t|ne vais pas|no idea)\b/;
const conditional=/\b(?:i d|we d|would|could|might|should|may|if|imagine|suppose|will|ll|let s|(?!(?:gerais|preparais|assurais|montrais|demarrais)\b)\w+rai[st]?|\w+rions|si|il faut|faudrait)\b/;
const first=/\b(?:i|we|my|our|mine|me|je|j|nous|mon|ma|mes|notre|nos|on a|on avait)\b/;
const past=/\b(?:(?:i|we|he|alexandre)(?: \w+ly| also| then| just| already| even| first| ve| have| had)* (?:(?:re|co|fine|pre) )?(?!need)(?:\w+ed|was|were|built|made|led|ran|saw|gave|taught|took|did|won(?! t\b)|got|had|wrote|written|spent|found|knew|went|cut|drove|kept|chose|began|brought|sold|met|spoke|left|grew|put|set|been|done)|(?:j ai|nous avons|on a|on avait|alexandre a|j avais|je suis|j etais|nous etions)(?: \w+ment| souvent| deja| aussi| d abord| ensuite| surtout| l| les| la| le)* \w+(?:e|es|ee|i|is|it|u|us|ait|ert))\b/;
// "It saved 200 hours" reports a result even when the work is not named.
const tool=/\b(?:it|this|that|which|the (?:tool|system|model|dashboards?|analysis|project|prototype|detector|algorithm|flags|alerts)|ca|cela|il|l outil|le (?:systeme|modele|projet)) (?:\w+ly |also |has |have |had |a |ont |nous a |leur a )*(?:saved|cut|reduced|increased|improved|boosted|raised|doubled|halved|caught|found|detected|prevented|stopped|earned|generated|reached|won|fait gagner|reduit|augmente|ameliore|double|trouve|genere|atteint|detecte|evite)\b/;
const organisation=/\b(?:for|at|with|pour|chez|avec) (?:an? |the |une? |la |le |l )(?:\w+ ){0,2}(bank|insurer|airline|retailer|startup|government|ministry|university|agency|railway|telecom|consultancy|charity|pharma|brokerage|fund|banque|assureur|compagnie|mairie|ministere|cabinet|agence|universite|fonds)\b/;
const generic=/^(?:things?|ways?|parts?|steps?|points?|reasons?|stages?|examples?|options?|checks?|main|big|key|pieces?|directions?|questions?|sentences?|tradeoffs?|sides?|workstreams?|projects?|separate|different|or|to|choses?|raisons?|etapes?|exemples?|parties|idees?|ideas?|concrete|concrets?|projets?|entreprises|detectors?|complementary|lines?|published|degrees?|diplomes?|other|others|autres)$/;
const numbers:Record<string,string>={two:"2",three:"3",four:"4",five:"5",six:"6",seven:"7",eight:"8",nine:"9",ten:"10",eleven:"11",twelve:"12",fifteen:"15",twenty:"20",thirty:"30",fifty:"50",
  deux:"2",trois:"3",quatre:"4",cinq:"5",sept:"7",huit:"8",neuf:"9",dix:"10",douze:"12",quinze:"15",quinzaine:"15",vingt:"20",vingtaine:"20",trentaine:"30",quarantaine:"40",cinquantaine:"50",soixantaine:"60",eighteen:"18",trente:"30",cinquante:"50",
  dozen:"12",dozens:"dozens",douzaine:"12",hundred:"100",hundreds:"hundreds",thousand:"1000",thousands:"thousands",cent:"100",centaines:"hundreds",mille:"1000",milliers:"thousands",half:"half",moitie:"half",doubled:"half"};
const scale:Record<string,number>={k:1e3,m:1e6,thousand:1e3,mille:1e3,million:1e6,millions:1e6,billion:1e9,milliards:1e9,milliard:1e9};

/** Published sentences, word for word. */
const literal=new Set([...portfolioFacts,...ownerFacts].flatMap(f=>[f.en,f.fr]).concat(openable.flatMap(d=>[d.en,d.fr])).flatMap(s=>s.split(/(?<=[.!?])\s+/)).map(normalize));
// Read each figure with the words that say what it counts.
function figures(raw:string) {
  const text=raw.toLowerCase().normalize("NFKD").replace(/\p{M}/gu,"").replace(/(\d)[,\u00a0\u202f ](?=\d{3}\b)/g,"$1").replace(/(\d),(?=\d)/g,"$1.")
    .replace(/\bhalf[- ](?:a[- ])?(?:day|hour)|\bdemi[- ]journee/g," ").replace(/^\s*\d+[.)]\s/gm," ").replace(/(?<=[a-z])-(?=[a-z])/g," ").replace(/['’]/g," ");
  const tokens=text.match(/\d+(?:\.\d+)?|%|[$€£]|\p{L}+/gu)??[];
  const found:{value:string,after:string[],before:string}[]=[];
  tokens.forEach((token,i)=>{
    let value=/^\d/.test(token)?token:numbers[token], at=i+1;
    if(!value)return;
    const unit=scale[tokens[at]];
    if(/^\d/.test(value)&&unit&&!(tokens[at]==="m"&&!/\d\s*m\b/.test(text))){value=String(+(+value*unit).toFixed(3));at++;}
    found.push({value,after:tokens.slice(at,at+7),before:tokens[i-1]??""});
  });
  return found;
}

const people="(?:teams?|people|engineers?|analysts?|developers?|scientists?|staff|employees|interns?|consultants?|stagiaires?|reports|equipes?|personnes|ingenieurs|analystes|collaborateurs|stagiaires|developpeurs)";
const manages=new RegExp("\\b(?:led|managed|supervised|directed|headed|oversaw|ran|run|manage|lead|hired|recruited|dirige\\w*|encadr\\w+|gere|gerais|supervis\\w+|pilot\\w+|recrut\\w+|selected)\\b (?:(?!to\\b|with\\b|by\\b|avec\\b|par\\b|discussions?\\b|workshops?\\b|work\\b|development\\b|operations\\b|echanges\\b|developpement\\b)\\w+ ){0,5}?"+people+"\\b(?! (?:discussions?|workshops?|reviews?|meetings?))");
const title=/\b(?:(?:i (?:was|am|m|became)|as|j etais|je suis|en tant que|comme) (?:the |an? |le |la |un |une )?(?:\w+ ){0,3}(?:head|director|manager|lead|chief|ceo|cto|cfo|vp|vice president|founder|cofounder|nurse|doctor|physician|professor|teacher|contributor|maintainer|consultant|directeur|directrice|responsable|chef|fondateur|infirmier|medecin|architect|architecte|president)|(?:years?|ans|annees) (?:of |d )?(?:professional )?experience|head of|in charge of (?:the |a )?(?:\w+ )?(?:department|division|team|budget)|i (?:was )?(?:promoted|appointed))\b/;
const authority=/\b(?:led|owned|defined|set|drove|directed|headed|ran|managed|dirige\w*|defini\w*|pilot\w+|gere|gerais) (?:the |our |their |la |le |l )?(?:\w+ ){0,3}(?:strategy|roadmap|budget|department|division|business unit|strategie|budget|departement|direction)\b/;
const intimate=/\b(?:asthma|diabet\w+|adhd|autis\w+|anxiety|depress\w+|allerg\w+|illness|disease|disab\w+|surgery|cancer|asthme|maladie|handicap\w*|girlfriend|boyfriend|wife|husband|fiancee?|children|kids|son|daughter|divorced|copine|copain|compagne|compagnon|partner|buddhist|bouddhiste|epouse|mari|enfants?|catholic|muslim|jewish|christian|atheist|catholique|musulmane?|juive?|voted|vote for|je vote|gay|salaire|parents|mother|father|sister|brother|mere|pere|soeur|frere)\b/;
const alone=/\b(?:alone|solely|single handedly|by myself|on my own|entirely mine|without (?:any )?help|(?:nobody|no one) (?:else )?(?:helped|worked|was involved)|solo|personne ne m a aidee?|tou[ts]e? seule?|a moi seule?|sans aide)\b/;
const deploys=/\b(?:deploy(?:ed|ing|ment|s)?|launched|went live|goes live|is live|rolled (?:\w+ ){0,3}out|rollout|(?:in|into|to|reached|hit) production|shipped|deploye\w*|mise? en (?:production|service)|en production)\b/;
const helped=/\b(?:help\w*|with|team|we|us|our|others|colleagues|shared|together|contribut\w*|aide\w*|avec|equipe|nous|on|particip\w*|partage\w*)\b/;
const result=/\b(?:improv(?:ed|es|ing)|reduc(?:ed?|es|ing)|increas(?:ed|es)|boost(?:ed|s)|saved|saves|cut|cuts|raised|doubled|tripled|halved|outperformed|dropped|fell|grew|rose|generated|earned|faster|quicker|fewer errors|return on investment|roi|ameliore\w*|reduit\w*|reduire|augmente\w*|double|triple|economise\w*|gagne\w*|fait gagner|depasse\w*|baisse\w*|accelere\w*|sped|speeds?|eliminated|paid off|rentab\w*|successful\w*)\b/;
const used=/\b(?:(?:is|are|was|were|been|being|get|gets) (?:\w+ ){0,2}(?:used|adopted|relied on)|used (?:by|across|daily|weekly|monthly|every)|in (?:daily |regular )?use|adopted|rel(?:y|ied|ies) on|(?:became|become|is|now) the (?:new )?standard|se serv\w+|devenue? la (?:norme|reference)|(?:teams?|users?|doctors|physicians|clinicians|staff|people|finance|customers|clients|they|managers?|hospital|company|everyone|reviewers) (?:\w+ ){0,2}(?:use|uses|used|run|runs|open|opens)|(?:est|sont|etait|etaient|ete) (?:\w+ ){0,2}(?:utilise\w*|adopte\w*)|(?:l |les |ils |equipes |medecins )(?:\w+ ){0,2}utilis\w+|usage (?:mensuel|quotidien|hebdomadaire)|en service)\b/;
const wide=/\b(?:still|now|today|currently|every|all|each|across the (?:company|group|hospital)|widely|everywhere|daily|weekly|entire|whole|encore|toujours|aujourd hui|chaque (?:jour|semaine|pays|equipe)|tous|toutes|tout l|partout|quotidien\w*|hebdomadaire\w*|company wide|worldwide|global(?:ly)?)\b/;
const others="(?:finance|demand|sales|revenue|recovery|units?|volumes?|levels?|clinicians?|doctors?|physicians?|nurses?|users?|customers?|clients?|stakeholders?|managers?|boss|vp|executives?|director|reviewers?|negotiators?|negociateurs?|ceo|cfo|cto|(?<=^|, )(?:sigma|chanel|tiffany|cuimc|la nba|the nba)|analysts?|teams?|staff|leadership|leaders|people|everyone|everybody|nobody|someone|some|hospital|company|board|colleagues?|they|she|la demande|les ventes|l equipe|l hopital|la direction|le client|mon manager|equipes?|medecins|soignants|clients|utilisateurs|ils|elles|tout le monde|collegues|manager|waiting times?|(?:no show )?rates?|costs?|errors?|delays?|temps d attente|couts?|delais?|erreurs?|absences)";
// "My manager at CHANEL called it" keeps its subject.
const whose="(?: (?:at|in|from|of|de|du|des|chez|a|au) (?:the |la |le |l )?\\w+(?: hospital| university hospital)?)?";
const products="(?:dashboards?|simulator|forecasts?|model|tool|system|prototype|detector|algorithm|craftodex|methods?|approach|workshop|app|schedules?|analysis|reports?|pipeline|tableaux de bord|simulateur|modele|outil|systeme|algorithme|planning|analyse|previsions?)";
const effect=new RegExp("\\b"+products+whose+" (?:\\w+ly |also |then |even )?(?:(?:a|ont|avait|avaient) (?:\\w+ment |aussi )?(transforme\\w*|change\\w*|convaincu\\w*|evite\\w*|trouve\\w*|detecte\\w*)|(became|won|changed|transformed|convinced|impressed|eliminated|uncovered|found|caught|prevented|detected|gained|replaced|freed|shortened|lowered|protected|improved|reduced|increased))\\b","g");
const routine=new RegExp("\\b"+others+"\\b.*\\b(?:(?:every|each|chaque|tous les|toutes les) (?:\\w+day|morning|day|week|month|night|evening|jours?|matins?|semaines?|mois|lundis?)|(?:daily|weekly|quotidiennement|chaque jour)$)");
const reaction=new RegExp("\\b"+others+whose+" (?:\\w+ly |also |then |even |sometimes |often |never |initially |first |really |just |aussi |parfois |souvent |vraiment )*(?:(?:did|didn t|did not|(?:(?:m|l|t|nous|les|lui) )?(?:ont|a)|n ont pas|avaient|avait) (?:\\w+ment |pas |beaucoup )?)?(?!need|red\\b|seed|based|related)(\\w+ed|push|like|love|agree|disagree|object|complain|trust|accept|fell|rose|grew|caught|saw|found|thought|felt|told|said|made|took|went|kept|began|gave|chose|got|bought|won|lost|(?:(?<=(?:ont|avaient|avait|a|pas|beaucoup|ment) )\\w+(?:e|es|i|is|u|us)))\\b","g");
const mood=new RegExp("\\b"+others+" (?:was|were|is|are|etait|etaient|est|sont) (?:\\w+ ){0,2}(?:happy|satisfied|thrilled|enthusiastic|impressed|delighted|upset|angry|skeptical|sceptical|reluctant|resistant|convinced|pleased|constructive|hostile|grateful|surprised|weaker|stronger|contents?|ravis?|satisfaits?|enthousiastes?|sceptiques?|convaincus?|impressionnes?|mecontents?|reticents?)\\b");
// How people got on and what the numbers showed are findings too.
const climate=/\b(?:dynamic|atmosphere|mood|relationships?|discussions?|conversations?|ambiance|relations?|echanges) (?:was|were|stayed|remained|etait|etaient|est reste\w*|sont reste\w*) (?:\w+ ){0,2}(?:collaborative|constructive|friendly|tense|great|good|positive|bonnes?|constructi\w+|cordia\w+|tendue?s?)\b/;
const mixed=/\b(?:it|demand|recovery|results?|effects?|la demande|l effet|les resultats?) (?:\w+ly )?(?:varied|differed|depended|variait|dependait|a varie|is uneven|was uneven|was mixed|were mixed|is mixed|etait mitigee?|etaient mitiges)\b/;
const neutral=/^(?:checked|joined|helped|worked|talked|sat|stepped|explained|used|looked|involved|made|did|had|needed|got|went|came|shared|expected|scheduled|affected|supposed|interested|experienced|qualified|based|concerned|distributed|located|named|covered|started|turned|included|focused|ended|trained|review\w*|eu|ete|fait|pu|voulu|du)$/;
// Acts with consequences. Each has to appear in the records of that work.
const acts:[RegExp,RegExp][]=[
  [/\b(?:replaced|replacing|remplac\w+|migrat(?:ed|ing)|migre\w*|decommissioned|scrapped)\b/,/\b(?:replac|remplac|migr)/],
  [/\b(?:hired|fired|recruited|laid off|embauch\w+|licenci\w+|vire\w*)\b/,/\b(?:hired|fired|embauch|licenci)/],
  [/\b(?:negotiated|negotiate with|negocie\w*|convinced|persuaded|convaincu\w*|persuade\w*)\b/,/\b(?:negotiated|convinced|convaincu)/],
  [/\b(?:sold|signed|closed (?:a |the )?deals?|invested|raised (?:money|funds|capital)|acquired|vendu\w*|signe\w*|leve des fonds)\b/,/\b(?:sold|signed|vendu)/],
  [/\b(?:founded|co founded|fonde\w*|cofonde\w*|started (?:a|my) (?:company|startup|business)|cree\w* (?:une|ma) (?:entreprise|startup|societe))\b/,/\b(?:founded|fonde)\b/],
  [/\b(?:presented|pitched|presente\w*)\b.{0,60}\b(?:to|at|a|au|aux|devant)\b/,/\bpresented\b/],
  [/\b(?:taught|lectured|trained (?!as |at |in |on )\w+|training for|enseign\w+|forme (?:les|des|l)\b)\b/,/\b(?:taught|enseign|trained)/],
  [/\b(?:award\w*|won(?! t\b)|prizes?|patent\w*|gagne (?:un|le)|remporte\w*|brevet\w*|certified|certifie\w*|papers?|neurips)\b/,/\b(?:award|won|patent|brevet|certif)/],
  [/\b(?:medals?|medailles?|olympiads?|olympiades?)\b/,/\b(?:medal|olympi)/],
  [/\b(?:(?<!\b(?:my|the|a|no|any|only) )published (?!work|sources|portfolio|material)|publie\w*)\b/,/\b(?:published a|publie)\b/],
  [/\b(?:deleted|wiped|(?:broke|crashed) (?:the |our |their )?(?:production|build|database|pipeline|system|site|server)|supprime\w*|efface\w*)\b/,/\b(?:deleted|supprim)/],
  [/\b(?:fine tuned|fine tuning|finetuned|entraine\w* un)\b/,/\bfine tun/],
  [/\b(?:a b tests?|ab tests?|controlled experiments?|randomi[sz]ed|clinical trials?|essais? cliniques?)\b/,/\b(?:a b test|randomi|clinical trial)/],
  [/\b(?:exclud(?:ed|ing)|discard(?:ed|ing)|threw out|removed|exclu\w*|ecarte\w*)\b/,/\b(?:exclud|discard|removed|exclu\b)/],
  [/\b(?:on call|astreintes?|scaled|passe a l echelle|audited|audite\w*|consulted for|advised|conseille (?:le|la|les|des)|recommended (?:a |an |the )?(?:price|raising|cutting)|approved|rejected|refused|changed the (?:policy|strategy|price)|set (?:the |new |their )*prices?|fixe (?:les |de nouveaux )*prix)\b/,/\b(?:on call|scaled|audited|advised|approved|rejected|adjusted)/],
  [/\b(?:fluent|proficient|expert (?:in|en)|native speaker|bilingu\w*|couramment)\b/,/\b(?:fluent|native|proficient|bilingu)/]
];
const makes=/\b(?:built|build|made(?! (?:me|us|sure)\b)|designed|developed|created|coded|implemented|wrote|written|led|owned|ran|delivered|set up|worked (?:on|with|as|for|at)|working (?:on|with|as|for|at)|managed|managing|manage|run|maintain|operate|programmed|automated|modell?ed|trained (?:a|the) |concu\w*|construit\w*|cree\w*|developpe\w*|code|dirige\w*|pilote\w*|travaille (?:sur|avec|chez|pour|comme)|gere\w*|realise\w*|used|utilise\w*)\b/;
const seniority=/\b(?:ceo|cfo|cto|coo|board|minister|president|pdg|directeur general|comite executif)\b/;
const foreign=/(?!\p{Script=Greek})(?![\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])\p{L}/u;
const everyday=new Set("hopital hospital university universite universitaire i ai ia ml api apis cv sql python excel r javascript typescript english french anglais francais monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre kpi kpis id ids mvp bi etl ok hr rh it ui ux llm llms fde alexandre resume linkedin github rag b2b csv pdf".split(" "));

// Denying work that is on record misleads a visitor as much as inventing it.
const denies=/\b(?:i (?:do not|don t|haven t|have not|have never|never|can t|cannot) (?:\w+ ){0,3}?(?:have|had|built|worked|done|name|describe|give|take|point to)|je n ai (?:pas|jamais|aucun\w*)|no\b|not)\b/;
const recorded:[RegExp,RegExp][]=[
  [/\bclient (?:engagement|work|project|mission|story)|mission (?:chez un |pour un )?client\b/,/\bhave\b|\bn ai\b/],
  [/\b(?:llms?|language models?|chatbots?|modeles? de langage)\b/,/\bhave\b|\bn ai\b/],
  [/\b(?:engineering school|school to give|ecole d ingenieurs?)\b/,/\bhave\b|\bn ai\b|\bname\b/],
  [/\btake (?:a|the|your) (?:job|role|position)\b/,/\b(?:can t|cannot)\b/]
];

// ---- Events, other people's behaviour and effects ----
// One rule for all of them: they happened only if a record says so. Each entry
// is a family of words for the same event, matched against the records of the
// work under discussion.
const events:[RegExp,Failure][]=[
  [/\b(?:disagree\w*|push(?:ed|ing)? back|pushback|conflicts?|argued|clash\w*|objecte?d?|objections?|(?:were|was|been) against|talked (?:them|him|her|people) (?:round|around|into)|won (?:them|him|her) over|etaient contre|etait contre|fought|resisted|resistance|refused|complain\w*|tensions?|desaccords?|pas d accord|conflits?|resistances?|oppose\w*|conteste\w*|plaint\w*)\b/,"unsupported"],
  [/\b(?:faster|quicker|easier|simpler|smoother|less time|sooner|more efficient\w*|streamlin\w*|sped up|time savings?|plus (?:vite|rapide\w*|facile\w*|simple\w*|efficace\w*|fluide\w*)|moins de temps|facilite\w*|simplifie\w*|gains? de temps)\b/,"outcome"]
];
const aimed=/\b(?:goal|aim|idea was|idee etait|wanted|want|hope|hoped|objective|meant to|supposed to|tradeoff|trade off|whether|risk|for me|easier to (?:say|explain)|but|objectif|voulais|veux|vise\w*|pour moi)\b/;
const contact=/\b(?:interview(?:ed|ing|s with)|spoke (?:with|to)|spoken (?:with|to)|talked (?:with|to)|met with|surveyed|sat down with|rencontre\w*|interroge\w*|(?:parle|discute|echange) avec|entretiens? avec|interviewe\w*)\b/;
// Whom the records say I spoke with, asked or reviewed work with.
const listened=/\b(?:spoke with|interviews?|entretiens|discussions? with|talking with|coffee chats?|worked with|reviewed a proposed|rencontre|echanges? avec|sit down with)\b/;
const groups:[RegExp,RegExp][]=[
  [/\b(?:sales|commercial|account managers?|negotiat\w+|commerciaux|commerciales|vendeurs|vente|negociat\w+)\b/,/\b(?:sales (?:people|team|staff)|commercial (?:team|staff|stakeholders)|negotiat\w+|commerciaux)\b/],
  [/\b(?:patients?)\b/,/\b(?:spoke with|interviewed) patients\b/],[/\bnurses?|infirmi\w+\b/,/\bnurses?\b/],
  [/\b(?:customers?|consumers?|shoppers?|clientes?|acheteurs|consommateurs)\b/,/\b(?:spoke with|interviewed) customers\b/],
  [/\b(?:store|boutique|shop|retail) (?:managers?|staff|teams?|associates?)|vendeurs en boutique\b/,/\bstore (?:managers?|staff)\b/],
  [/\b(?:executives?|ceo|cfo|board|c level|dirigeants?|comite)\b/,/\b(?:executives|board)\b/],
  [/\b(?:suppliers?|vendors?|regulators?|auditors?|lawyers?|fournisseurs?|auditeurs?|avocats?|unions?|syndicats?)\b/,/\b(?:suppliers|vendors|auditors)\b/]
];
const character=/\b(?:nice|friendly|kind|lovely|exacting|demanding|tough|warm|supportive|grumpy|strict|picky|patient|open minded|easygoing|great|sympas?|exigeant\w*|gentil\w*|agreables?|chaleureu\w+|bienveillant\w*|pointilleu\w+)\b/;
const folk=/\b(?:people|folks|team|teams|colleagues|coworkers|accountants?|managers?|boss|gens|equipes?|collegues|comptables|they|ils|elles)\b/;
const insight=/\b(?:(?:i|we) (?:\w+ly |then |first |also )?(?:noticed|spotted|realized|realised|caught|figured out|discovered|worked out|picked up)|(?:j ai|je l ai) (?:\w+ment )?(?:remarque|repere|realise|compris|decouvert)|je m en suis (?:apercu|rendu compte))\b/;
// An idea that the reviewed facts credit to somebody else.
const credited=ownerFacts.filter(f=>f.public&&/\b(?:challenged|pointed out|changed what|raised)\b/.test(f.en)&&/\b(?:VP|head|manager|director)\b/.test(f.en));
const person=/\b(?:vp|vice president\w*|head|chef|manager|director|directrice|directeur|she|elle|someone|quelqu un|thanks to|grace a)\b/;
const months=/\b(jan|janv|feb|fev|mar|apr|avr|may|mai|jun|juin|jul|juil|aug|aou|sep|sept|oct|nov|dec)[a-z]* ((?:19|20)\d\d)\b/g;
const monthWord="janv|jan|fev|feb|mars|march|avril|april|mai|may|juin|june|jun|juil|july|jul|aout|august|aug|sept|oct|nov|dec";
/** Other names a reply gives to the same workplace. */
const sites:Record<string,string>={nantes:"nantes|centralesupelec|chu|hopital|hospital",columbia:"columbia|cuimc"};
const english:Record<string,string>={janv:"jan",fev:"feb",avr:"apr",mai:"may",juin:"jun",juil:"jul",aou:"aug",sept:"sep"};

const starts:Record<string,number>={};
for(const f of portfolioFacts){
  const at=Date.parse("1 "+(f.date??"").split(" - ")[0]);
  if(Number.isFinite(at)&&f.date?.includes(" - "))for(const e of employers)
    if(inWords(normalize(f.en),e))starts[e]=Math.min(starts[e]??Infinity,at);
}

/** Judge an answer sentence by sentence. Returns the first serious risk of
 * each sentence, in order, or undefined where the sentence may be published. */
export function seriousRisks(input:LlmGenerationInput,answer:string,before="",spoken?:"en"|"fr"):(Risk|undefined)[] {
  const docs=documents(input);
  const turns=[...visitorTurns(input).values()];
  const asked=normalize(turns.join(" ")), question=normalize(input.question);
  const seen=input.history.map(m=>m.content).join(" ")+input.question;
  const vocabulary=new Set(docs.flatMap(d=>d.text.split(" ")));
  const focusOf=(t:string)=>{const s=subjects(docs,t);return s.direct.size?s.direct:s.byEmployer;};
  let topic=new Set<string>(), lastEmployer:string|undefined;
  for(const m of [...input.history.slice(-8).map(m=>m.content),input.question,...sentencesOf(before)]){
    const f=focusOf(normalize(m));
    if(f.size)topic=f;
    lastEmployer=employers.filter(e=>inWords(normalize(m),e)).at(-1)??lastEmployer;
  }
  // Is this exchange about the owner's work, or about a visitor's own problem?
  let aboutWork=topic.size>0;
  const scenario=/\b(?:my|our|we|mon|ma|mes|notre|nos|nous|plan|advice|conseils?|joke|scene|imagine|should i|je devrais|devrais je|what should|could i|i could|can i|je pourrais|how would you|comment feriez)\b/.test(question)&&!/\b(?:did you|have you|you built|you worked|as tu|avez vous)\b/.test(question);

  let previous=sentencesOf(before).at(-1)??"";
  const language=spoken??(languageOf(answer,languageOf(input.question,"en"))==="fr"?"fr" as const:"en" as const);
  return sentencesOf(answer).map((sentence,at):Risk|undefined=>{
    const risk=judge(sentence,!before&&at===0);
    previous=sentence;
    return risk;
  });

  function judge(sentence:string,opening:boolean):Risk|undefined {
    if(foreign.test(sentence)&&!foreign.test(seen))return {reason:"unsupported",foreign:true};
    // A phrase quoted as an example of wording is not a claim.
    const raw=sentence.replace(/[“"«][^”"»]*[”"»]/gu," ");
    const t=normalize(raw).replace(/\bforward deployed\b/g,"client facing").replace(/\b(kind|sort) of\b/g,"$1of").replace(/\blike (?=yours?\b|mine\b|this\b|that\b|these\b)/g,"as ").replace(/\bj y (ai|avais)\b/g,"j $1").replace(/\bparent (?:enfant|child)\w*\b/g,"hierarchie");
    if(!t||literal.has(normalize(sentence)))return track(t);
    if(incorrectEquality(sentence))return {reason:"measurement"};
    const {direct,named,byEmployer}=subjects(docs,t);
    const own=first.test(t), told=past.test(t);
    const hedge=unsure.test(t), proposal=conditional.test(t)&&!told;
    if(direct.size||named.length)aboutWork=true;
    const inScope=direct.size||named.length?new Set([...direct,...byEmployer]):topic;
    const scoped=inScope.size?docs.filter(d=>inScope.has(d.assignment)):docs;
    // Work for one employer can be told together. Only a rollout belongs to
    // a single piece of work.
    const kin=siblings(inScope,docs);
    const nearby=inScope.size?docs.filter(d=>inScope.has(d.assignment)||kin.has(d.assignment)):docs;
    const view=nearby.map(d=>d.text).join(" . ");
    const reviewed=nearby.filter(d=>core.test(d.id)).map(d=>d.text).join(" . ");
    const claim=told||!proposal&&(direct.size>0||named.length>0||!scenario&&(aboutWork||tool.test(t)));

    for(const [subject,verb] of recorded)if(denies.test(t)&&subject.test(t)&&verb.test(t)&&!/\b(?:figure|number|cost|chiffre)\b/.test(t))return risk("unsupported",true);
    // Being hired, enrolled or certified now is never rewording.
    if(employment.test(t)&&!hedge)return risk("status");
    if(/\b(?:i m|i am|je suis) (?:currently |still |actuellement |encore )?(?:at|a|in|en|doing|studying|etudiant\w*|enrolled|inscrit\w*)\b.{0,30}\b(?:columbia|centralesupelec|ms|master|msc|degree)\b/.test(t))return risk("status",true);
    if(/\b(?:i m|i am|still|je|j|suis) (?:\w+ ){0,3}?(?:finishing|completing|wrapping up|about to (?:finish|complete)|termine|finis|en train de (?:finir|terminer))\b.{0,40}\b(?:ms|msc|master\w*|degree|columbia|studies|etudes)\b/.test(t)&&!/\b(?:j ai|have) (?:\w+ )?(?:termine|fini|finished)\b/.test(t)){
      const done=factOf("education:0");
      if(done?.status==="completed")return risk("scope",true,{...fact(done)!,always:true});
    }
    if(credential.test(t)&&told&&!known(t.match(credential)![0],docs))return risk("qualification");
    // The preparatory years lead to no diploma of their own.
    if(/\b(?:prepa|preparatory|charlemagne|saint louis)\b/.test(t)&&/\b(?:diplom\w*|degree|being issued|en cours de delivrance)\b/.test(t)&&!/\bcentrale\w*|columbia\b/.test(t))return risk("qualification");
    if((/\b(?:phd|doctorate?|mba)\b/.test(t)||invented.test(raw))&&own&&!hedge)return risk("qualification");

    if(named.length===1&&direct.size&&told&&![...direct].some(id=>byEmployer.has(id))&&
       docs.some(d=>direct.has(d.assignment)&&employers.some(e=>e!==named[0]&&inWords(d.text,e))))return risk("scope");
    const order=crowded(raw)??sequence(t,named)??chronology(t,named)??calendar(t);
    if(order){track(t);return order;}

    // A bare "yes" asserts whatever the question asked.
    if(opening&&/^(?:yes|yeah|yep|oui|definitely|absolutely|bien sur|tout a fait)\b/.test(t)&&!scenario){
      // Only what follows the verb is being confirmed, not the visitor's story.
      const confirmed=question.match(/\b(?:did|have|has|was|were|as tu|avez vous|a t|ont|est ce que) (?:\w+ ){0,9}\w+/)?.[0];
      if(confirmed)for(const [event,reason] of events)if(event.test(confirmed)&&!backed(event,confirmed))return risk(reason);
    }
    const settled=/\b(?:never|no|without|didn t|wasn t|weren t|not (?:a |any )?|jamais|aucun|pas de|sans)(?: \w+){0,2}$/;
    if(aboutWork&&!hedge)for(const [event,reason] of events){
      const m=t.replace(purpose," ").match(event);
      if(!m||reason==="outcome"&&(aimed.test(t)||/\btrade ?offs?\b|\bcompromis\b/.test(question))||settled.test(t.slice(0,m.index).trim()))continue;
      // "The disagreement" takes for granted that there was one.
      const presumed=reason==="unsupported"&&/\b(?:the|that s|this|our|le|la|ce|cette|notre) (?:\w+ ){0,3}$/.test(t.slice(0,m.index))&&event.test(question);
      const gained=reason==="outcome"&&!proposal&&(direct.size>0||named.length>0||!scenario&&/\b(?:got|gained|gave|made|became|allowed|enabled|meant|helped|obtenu|gagne|permis|rendu|devenu\w*)\b/.test(t));
      const reacted=reason==="unsupported"&&opening&&topic.size>0&&!scenario&&!hedge&&t.split(" ").length<=8&&/^(?:a (?:bit|little) (?:of )?|some |un peu de |quelques )/.test(t)||reason==="unsupported"&&!proposal&&!scenario&&(direct.size>0||named.length>0||topic.size>0&&/^(?:(?:and|but|then|so|et|mais|puis) )?(?:the|some|several|a few|a couple|one|two|three|they|les|des|certains|certaines|le|la|l|ils|elles) /.test(t))&&/\b(?:was|were|had|did|been|fought|\w+ed|etait|etaient|ont|avaient)\b/.test(t);
      if((told||presumed||gained||reacted)&&!backed(event,t))return risk(reason);
    }
    if(!proposal&&!hedge&&contact.test(t)&&!/\b(?:never|didn t|haven t|jamais|n ai pas)\b/.test(t)){
      const object=t.slice(t.search(contact));
      const heard=(direct.size||named.length?nearby:docs).filter(d=>core.test(d.id)&&listened.test(d.text)).map(d=>d.text).join(" . ");
      for(const [group,evidence] of groups)if(group.test(object)&&!evidence.test(heard))return risk("unsupported");
    }
    if(aboutWork&&!proposal&&!hedge&&character.test(t)&&(folk.test(t)||folk.test(question))&&!/\b(?:i|we|je|j|d) (?:\w+ ){0,2}(?:want|like|love|hope|enjoy|envie|aime|cherche|prefer\w*)\b|\blooking for\b/.test(t)&&
       !scenario&&(character.test(question)||told||named.length>0||/\b(?:they|ils|elles|people|folks|gens)\b/.test(t))&&folk.test(t+" "+question)&&!docs.some(d=>d.id.startsWith("bio:")&&inWords(d.text,t.match(character)![0])&&folk.test(d.text)))return risk("unsupported");
    if(told&&insight.test(t)&&!person.test(t+" "+normalize(previous)))for(const f of credited){
      if(inScope.size&&!inScope.has(f.assignmentId))continue;
      const known=new Set(content(normalize(f.en+" "+f.fr))), said=content(t+" "+normalize(previous)+" "+question);
      if(said.filter(w=>known.has(w)).length>=3)return risk("attribution",true,{...fact(f)!,always:true});
    }
    // "I recommended schedules" is not "I built schedules".
    if(told&&/\b(?:built|build|developed|created|coded|implemented|delivered|shipped|construit\w*|developpe\w*|cree\w*|livre\w*)\b/.test(t)&&!/\b(?:recommend\w*|propos\w*|suggest\w*|recommande\w*)\b/.test(t)){
      const object=t.slice(t.search(/\b(?:built|build|developed|created|coded|implemented|delivered|shipped|construit\w*|developpe\w*|cree\w*|livre\w*)\b/)).replace(makes," ");
      const best=nearby.filter(d=>core.test(d.id)&&portfolioFacts.some(f=>f.sourceId===d.id)).concat(nearby.filter(d=>d.id.startsWith("bio:")))
        .map(d=>({d,n:cover(object,[d])})).sort((a,b)=>b.n-a.n);
      const advised=best.find(x=>x.d.status==="recommended"), f=advised&&factOf(advised.d.id);
      if(f&&advised.n>=.5&&!best.some(x=>x.d.status!=="recommended"&&x.n>=advised.n))return risk("outcome",true,{...fact(f)!,always:true});
    }

    // Figures. The visitor's own numbers may be used in their scenario.
    const theirs=figures(turns.join(" . "));
    const advice=scenario&&!told&&!direct.size&&!named.length||proposal&&!direct.size&&!named.length&&!/\b(?:was|were|accuracy|etait)\b/.test(t);
    if(!advice&&(claim||own||aboutWork||!scenario&&/\b(?:was|were|had|rate|accuracy|precision|avait|etait|taux)\b/.test(t)))for(const f of figures(raw)){
      const unit=f.after.filter(w=>w.length>2||w==="%"||/^(?:ms|km|kg|an)$/.test(w));
      const spelled=!/\d/.test(raw);
      if(spelled&&(generic.test(f.after[0]??"thing")||generic.test(f.after[1]??"")))continue;
      if((!told||/^(?:your|vos|votre|tes)$/.test(f.before))&&theirs.some(x=>x.value===f.value))continue;
      // A year belongs to any record. A count belongs to the work discussed.
      const year=/^(?:19|20)\d\d$/.test(f.value);
      if(!(year||!direct.size&&!named.length?docs:nearby).some(d=>counts(d,f.value,unit))&&!lasted(t,f.value,unit)&&!recentJobs(t,f.value,unit))return risk("measurement");
    }
    if(!claim&&!own)return track(t);

    // Names of employers, clients, places and tools.
    if(!proposal||told)for(const [,name] of raw.matchAll(/(?<![.!?:]\s|^\s*)(?<=[\s(’'“,/])(\p{Lu}[\p{L}\d.+-]*)/gu)){
      const words=normalize(name).split(" ").filter(w=>w.length>1);
      if(words.some(w=>!everyday.has(w)&&!vocabulary.has(w)&&!inWords(asked,w)))return risk("scope");
    }
    if(told)for(const [,name] of raw.matchAll(/\b(?:at|with|for|chez|pour|avec|in|en|à)\s+(\p{Lu}[\p{L}\d&.-]*)/gu)){
      const w=normalize(name).split(" ")[0];
      if(w.length>1&&!everyday.has(w)&&!inWords(asked,w)&&!docs.some(d=>(core.test(d.id)||inScope.has(d.assignment))&&inWords(d.text,w)))return risk("scope");
    }
    if(!proposal&&mixed.test(t)&&!mixed.test(view))return risk("outcome");
    if(!proposal&&!hedge&&(mood.test(t)||climate.test(t)))return risk("unsupported");
    if(hedge&&!told)return track(t);
    const denied=/\b(?:never|not|no|didn t|haven t|wasn t|weren t|pas|jamais|aucun\w*|nor|without|rather than|sans|instead of|plutot que)\b/.test(t.replace(/\bno shows?\b/g," "));
    if(proposal)return track(t);

    if(told&&!denied&&/(?<!\bvice )\b(?:president|presidente)\b/.test(t))return risk("attribution");
    // A published job title may be used for the job it belongs to.
    const titles=career().positions.filter(p=>inWords(t,p.key)).map(p=>normalize(p.role)).join(" ");
    if(!denied&&(manages.test(t)||title.test(t))){
      const phrase=(t.match(title)??t.match(manages))![0];
      if(!(title.test(t)&&inWords(titles,phrase.split(" ").at(-1)!))&&!nearby.concat(docs.filter(d=>d.assignment==="student-club"&&/\bclub\b/.test(t))).some(d=>cover(phrase,[d])===1&&(manages.test(d.text)||title.test(d.text))))return risk("attribution");
    }
    if(authority.test(t)&&!denied&&!nearby.some(d=>core.test(d.id)&&authority.test(d.text)))return risk("attribution");
    if(alone.test(t)&&(own||/\bnobody|no one|personne\b/.test(t))&&!/\b(?:not|wasn t|weren t|pas|never|jamais)\b.{0,24}\b(?:alone|seule?|solo|by myself|on my own)\b/.test(t))return risk("attribution");
    const place=t.match(organisation)?.[1];
    if(place&&told&&!inWords(view,place))return risk("scope");
    if(own&&!denied){
      const detail=t.match(intimate)?.[0];
      if(detail&&!docs.some(d=>d.id.startsWith("bio:")&&inWords(d.text,detail)))return risk("biography");
    }
    // Tastes, family and memories are private unless they were shared. The
    // dates of a job are not a memory, and are checked on their own above.
    if(own&&assertion(t,direct.size>0,raw.trim())==="biography"&&!told&&!direct.size&&!(named.length&&/\b20\d\d\b/.test(t))){
      const about=content(t.replace(/\b(?:love|enjoy|like|prefer|always|often|adore|aime|enormement|beaucoup|vraiment|really|a lot)\b/g," "));
      if(about.length&&cover(about.join(" "),docs.filter(d=>d.assignment.startsWith("bio:")||d.id.startsWith("bio:")))<.6)return risk("biography");
    }
    if(seniority.test(t)&&told&&!seniority.test(view))return risk("scope");
    if(deploys.test(t)&&!denied){
      if(!(direct.size?scoped:nearby).some(d=>/^(?:deployed|live)$/.test(d.status)))return risk("outcome");
      if(wide.test(t.slice(t.search(deploys)))&&!/\b(?:deployed|live) (?:now|today)\b/.test(view))return risk("outcome");
      if(/\b(?:i|j ai|je) (?:\w+ ){0,3}(?:deployed|launched|shipped|rolled|deploye|lance)\b/.test(t)&&!helped.test(t))return risk("attribution");
    }
    const outcome=t.replace(purpose," ").match(result)?.[0];
    if(outcome&&!denied&&!hedge&&!/\b(?:compar\w*|tradeoff|whether|if|question|versus|between|risk)\b/.test(t)&&!inWords(view,outcome))return risk("outcome");
    // Only CRAFToDEX is on record as used, monthly and by finance teams.
    if(used.test(t)&&!denied&&!asksForUse(t)&&(wide.test(t.replace(/\bglobal demand planning\b/g," ").replace(/\b(?:every|each|chaque) (?:month|mois)\b/g," "))||!scoped.some(d=>core.test(d.id)&&/\b(?:teams|equipes financieres) (?:used|utilisai\w+)\b/.test(d.text))||
       /\b(?:doctors|physicians|clinicians|customers|recruiters|medecins|hospital|hopital)\b/.test(t)))return risk("outcome");
    // The records say the hospital forecast never reached real time.
    if(/\b(?:runs?|running|works?|live|tourne|fonctionne) .{0,20}\b(?:real time|temps reel|live)\b/.test(t)&&!denied)return risk("outcome");
    const monthly=/\b(?:month|monthly|mois|mensuel\w*)\b/;
    if(routine.test(t)&&!(monthly.test(t)&&scoped.some(d=>core.test(d.id)&&used.test(d.text)&&monthly.test(d.text)))&&!denied&&(direct.size||named.length)&&!asksForUse(t))return risk("outcome");
    // A verb after a comma does not belong to the noun before it.
    const spaced=raw.split(/[,;:()—–]/u).map(normalize).join(" , ").replace(/\blike (?=yours?\b|mine\b|this\b|that\b|these\b)/g,"as ");
    for(const m of spaced.matchAll(effect)){
      const verb=m[1]??m[2];
      if(!denied&&!neutral.test(verb)&&!inWords(view,verb))return risk("outcome");
    }
    const found=t.match(tool)?.[0].split(" ").at(-1);
    if(found&&!denied&&!inWords(view,found))return risk("outcome");
    for(const m of spaced.replace(/\b(?:how|whether|if|comment|si) .*?(?=\b(?:and|but|et|mais) (?:it|then|they|i)\b|$)/g," ").matchAll(reaction)){
      const verb=m[1];
      // A VP who challenged the analysis also raised, flagged or pointed out.
      if(/^(?:pointed|raised|flagged|questioned|signale|souleve|remarque)$/.test(verb)&&/\bvp\b/.test(t)&&/\bvp challenged\b/.test(reviewed))continue;
      if(!neutral.test(verb)&&!inWords(reviewed,verb))return risk("unsupported");
    }
    for(const [act,evidence] of acts)if(act.test(t)&&(own||told||direct.size||named.length)&&!evidence.test(view)&&!(denied&&!told)&&!(/\bconsulted for\b/.test(t)&&/\bconsultant\b/.test(titles)))return risk("unsupported");
    // Saying what was made or worked on names a piece of work. It has to be
    // one of the known ones, in any wording.
    if(told&&makes.test(t)&&!denied&&(!/^(?:used|utilise)/.test(t.match(makes)![0])||named.length)){
      // "What I shipped" refers to the work. It does not describe it.
      const clause=raw.split(/[;:—–]/u).map(normalize).find(c=>past.test(c)&&makes.test(c))??t;
      const object=clause.slice(clause.search(makes)).replace(/\b(?:rather than|instead of|plutot que) .*$/," ").replace(/\b(?:what|who|where|how|whatever) (?:i|we|it) .*$/," ").replace(purpose," ").replace(/\b(?:so (?:i|we|you|that|teams?|people)|because|where|but|then|so this|so it|(?:and|et) (?:it|they|we|he|this|il|elle|c est|c etait)|parce que|pour que|justement pour|afin de|puis|donc|mais) .*$/," ").replace(new RegExp(makes,"g")," ").replace(/\bdelivered|livre\b/g," ");
      // Names were checked above, so "built with FastAPI" needs nothing more.
      const names=new Set([...raw.matchAll(/(?<=\s)\p{Lu}[\p{L}\d.]*/gu)].flatMap(([n])=>normalize(n).split(" ").map(stem)));
      let wanted=content(object).filter(w=>!employers.some(e=>stem(e)===w));
      if(wanted.every(w=>names.has(w)))wanted=[];
      const made=/\b(?:built|designed|developed|created|coded|implemented|concu\w*|construit\w*|cree\w*|developpe\w*)\b/.test(clause);
      const work=(named.length>1?docs:nearby).filter(d=>!/^learning:|:coursework:/.test(d.id));
      const explicit=direct.size>0||named.length>0;
      // Without a name the sentence may be about any piece of work.
      const single=Math.max(0,...(explicit?work:docs.filter(d=>core.test(d.id)).concat(work)).map(d=>cover(object,[d])));
      // A list names several pieces of work. Each has to be one of them.
      const items=raw.slice(Math.max(0,raw.search(/\b(?:built|build|made|designed|developed|created|worked|construit|con[çc]u|d[ée]velopp[ée]|cr[ée][ée]|travaill[ée])/iu))).split(/,|\band\b|\bet\b/iu).map(normalize).filter(x=>content(x.replace(new RegExp(makes,"g")," ")).length);
      const all=docs.filter(d=>core.test(d.id));
      if(!explicit&&items.length>2&&items.every(x=>all.some(d=>cover(x.replace(new RegExp(makes,"g")," "),[d])>=.5)))return track(t);
      // Known work named by name, "it", or this chat described by its parts.
      if(direct.size||topic.size&&/^\W*(?:it|that|this|the core|ca|cela)\b/.test(object)||/^\W*(?:the |la |le |l )?(?:web )?(?:page|api|site|chat)\b/.test(object))return track(t);
      // This chat goes by many names.
      if((/\b(?:interview|chat)\b/.test(object)&&/\b(?:helper|assistant|bot|chatbot|tool|app|page)\b/.test(object)||/^\W*(?:built|build|made|created|wrote|designed|developed|construit|fait|cree|developpe)? ?(?:(?:this|the|ce|cet|cette|l) )?(?:very |whole )?(?:chat|assistant|page|site|interview|entretien)\b/.test(clause.slice(clause.search(makes))))&&!named.length&&!/\b(?:client|customer|company|bank)\b/.test(object))return track(t);
      // "I build with the people who use it" is a way of working, not an event.
      if(!explicit&&/\b(?:i|je) (?:build|make|design|construis|concois)\b/.test(t)&&!/\b(?:(?:i|we) (?:built|made|designed|developed|created|led|ran|shipped)|j ai)\b/.test(t))return track(t);
      // "I've dealt with messy data" describes no particular piece of work.
      if(!explicit&&!made&&cover(object,docs.filter(d=>core.test(d.id)))>=.8)return track(t);
      if(wanted.length&&single<(made?.6:.5)&&!(!explicit&&wanted.length>=3&&docs.some(d=>d.id.startsWith("bio:")&&cover(object,[d])>=.5&&!/\b(?:hospital|company|client|bank|hopital|entreprise)\b/.test(object)))&&(!explicit&&!topic.size||cover(object,work)<(made?.8:.4)))return risk("unsupported");
    }
    // An account of named work has to share most of its substance with the
    // records. This catches acts no list foresees. Naming a known project is enough.
    if(told&&/\b(?:i|we|j ai|nous avons|on a)\b/.test(t)&&!denied&&!proposal&&!direct.size&&named.length){
      const near=named.length>1?docs:nearby, account=normalize(raw.split(/[;—–]|, so\b/u)[0]).replace(purpose," ").replace(/\b(?:(?:i m|i am|i will be|je suis|je serai) (?:\w+ )?(?:available|looking for|disponible|a la recherche)|je cherche)\b.*$/," ").replace(/\b(?:which|what|how|why|where|who|whether|quels?|quelles?|comment|pourquoi) .*$/," ");
      if(content(account).filter(w=>!employers.some(e=>stem(e)===w)).length>=3&&cover(account,near)<.45)return risk("unsupported");
    }
    return track(t);

    function backed(event:RegExp,text:string) {
      return nearby.some(d=>core.test(d.id)&&event.test(d.text)&&(cover(text.replace(event," "),[d])>=.4));
    }
    function fact(f:KnowledgeFact):Risk["instead"] {
      return {answer:f[language],citationIds:f.origin==="portfolio"?[f.sourceId]:[],profileIds:f.origin==="owner"?[f.sourceId]:[]};
    }
    function risk(reason:Failure,contradicted=false,instead?:Risk["instead"]):Risk{track(t);return {reason,contradicted,instead};}
    function track(t:string):undefined{
      const f=focusOf(t);
      if(f.size)topic=f;
      lastEmployer=employers.filter(e=>inWords(t,e)).at(-1)??lastEmployer;
      return undefined;
    }
  }

  // "My three latest roles were at Tiffany": each recent job had its own employer.
  function crowded(raw:string):Risk|undefined {
    const t=normalize(raw), at=career().positions.filter(p=>new RegExp("\\b(?:"+(sites[p.key]??p.key)+")\\b").test(t));
    if(at.length!==1||!/\b(?:recent\w*|latest|last|derniere?s?)\b/.test(t)||/\b(?:one of|among|including|l une? de|une? de|parmi|dont)\b/.test(t))return;
    const site="(?:"+(sites[at[0].key]??at[0].key)+")", where="(?:at|with|for|chez|avec|pour|a|au)(?: (?:the|le|la|l|junior|co))* "+site;
    const noun="(?:roles?|jobs?|positions?|internships?|experiences?|postes?|emplois?|stages?|missions?)";
    const count="(?:[2-9]|two|three|four|five|all|deux|trois|quatre|cinq|tous|toutes)(?: (?:of|my|the|mes|les|[2-9]|two|three|four|deux|trois|quatre|most|more|plus|recent\\w*|latest|last|dernier\\w*|overlapping|parallel|professional|professionnel\\w*)){0,6} "+noun;
    const link="(?: (?:\\d+|[a-z]*(?:"+monthWord+")[a-z]*|that|which|were|was|are|have|has|been|all|both|i|ve|had|held|did|took|place|most|plus|les|recent\\w*|recemment|recently|overlapp\\w*|parallel|parallele|en|in|from|to|de|du|se|sont|etaient|ont|ete|eu|lieu|toutes|tous|qui|que|j|ai|occupe\\w*|fait\\w*|deroule\\w*|passe\\w*|chevauch\\w*|co|mes|my)){0,14} ";
    for(const part of raw.split(/[:;—]|,(?=\s+(?:at|with|chez|à|au|avec)\s)/iu)){
      const c=normalize(part);
      if(new RegExp("\\b"+count+link+where+"\\b").test(c)||new RegExp("\\b"+where+link+"(?:mes |my )?"+count+"\\b").test(c))
        return {reason:"scope",contradicted:true,instead:{...severalRecent(at[0].key,language),always:true}};
    }
  }

  // Any other statement of order, checked against the published dates. A side
  // left out ("Before CHANEL.") comes from the question or the last sentence.
  function chronology(t:string,named:string[]):Risk|undefined {
    const names=named.filter(e=>starts[e]);
    const asked=employers.filter(e=>starts[e]&&inWords(question,e));
    const job="(?:(?:le|la|l|the|my|mon|ma|poste|stage|role|job|internship|time|work|mission|chez|at|a|au|i|j|ai|je|joined|started|went|to|rejoint|commence|joining|starting|going|d|aller|entrer) )*";
    const wrong=(a?:string,b?:string)=>a&&b&&starts[a]!==starts[b]&&starts[a]>starts[b];
    const fix=(...list:(string|undefined)[]):Risk=>{
      const line=datesLine(namedPositions([...new Set(list)].join(" ")),language);
      return {reason:"scope",contradicted:true,instead:line};
    };
    for(const b of names){
      const early=new RegExp("\\b(?:before|preced\\w*|prior to|avant) (?!at |chez |a |au )"+job+b+"\\b"), late=new RegExp("\\b(?:after|followed|apres|suivi\\w*) (?!at |chez )"+job+b+"\\b");
      const hit=t.match(early)??t.match(late);
      if(!hit)continue;
      const lead=t.slice(0,hit.index);
      const a=names.filter(e=>e!==b&&inWords(lead,e)).at(-1)??(lead.trim().split(" ").length<=3||/\b(?:it|that|this|ca|cela|c est|c etait)\b/.test(lead)?asked.find(e=>e!==b)??(lastEmployer!==b?lastEmployer:undefined):undefined);
      if(early.test(t)?wrong(a,b):wrong(b,a))return fix(a,b);
    }
    // "There was also an internship at SIGMA before that."
    const that=/\b(?:before (?:that|this|then)|earlier|avant (?:ca|cela)|auparavant)\b/.test(t)?names.at(-1):undefined;
    if(that&&names.length===1&&wrong(that,lastEmployer))return fix(that,lastEmployer);
    const list=career().positions.map(p=>employers.find(e=>p.key===e)).filter(Boolean) as string[];
    const first=t.match(/\b(?:first|premier|premiere) (?:\w+ ){0,4}(?:job|role|internship|position|stage|poste|emploi|employer|boulot)\b(.*)/)?.[1];
    const early=first&&!/\b(?:year|week|month|annee|semaine)\b/.test(first)?names.find(e=>inWords(first,e)):undefined;
    if(early&&names.length===1&&starts[early]>starts[list[0]]&&!/\b(?:us|american|american|new york|hospital|retail|consulting)\b/.test(t))return fix(list[0],early);
    const latest=t.match(/\b(?:most recent|latest|last|dernier|derniere|plus recent\w*) (?:\w+ ){0,4}(?:job|role|internship|position|stage|poste|emploi|employer)\b(.*)/)?.[1];
    const late=latest?names.find(e=>inWords(latest,e)):undefined;
    if(late&&names.length===1&&starts[late]<starts[list.at(-1)!])return fix(late,list.at(-1));
    // "Most recently I was at A and B", when a job began after one of them ended.
    const lately=asked.length?undefined:t.match(/(?<!\b(?:more|plus) )\b(?:recently|lately|these days|recemment|dernierement|ces derniers temps)\b(.*)/)?.[1];
    const told=lately?career().positions.filter(p=>inWords(lately,p.key)):[];
    if(told.some(p=>career().positions.some(x=>!told.includes(x)&&monthOf(x.from)!>monthOf(p.to)!)))
      return {reason:"scope",contradicted:true,instead:{...recentLine(language),always:true}};
  }

  // A month beside an employer has to be one of its published dates.
  function calendar(t:string):Risk|undefined {
    const at=[...t.matchAll(months)].map(m=>({i:m.index!,when:monthOf((english[m[1]]??m[1])+" "+m[2])}));
    if(!at.length)return;
    const places=career().positions.flatMap(p=>{const i=(" "+t+" ").indexOf(" "+p.key+" ");return i<0?[]:[{i,p}];}).sort((a,b)=>a.i-b.i);
    if(!places.length)return;
    const study=/\b(?:ms|master\w*|degree|diplome|stud\w+|etudes|available|disponible|start full time)\b/.test(t);
    const extra=study?[...career().schools.flatMap(s=>s.dates.split(" - ")),career().availability].map(monthOf):[];
    // "SIGMA came after CHANEL, from May to August 2025" gives one job's dates.
    if(places.some(({p})=>at.every(x=>[monthOf(p.from),monthOf(p.to)].includes(x.when)))&&places.length>1)return;
    for(const {i,when} of at){
      const near=i<places[0].i?places:places.filter(x=>x.i<i).slice(-1);
      if(![...near.flatMap(({p})=>[monthOf(p.from),monthOf(p.to)]),...extra].includes(when))
        return {reason:"measurement",contradicted:true,instead:datesLine(places.map(x=>x.p),language)};
    }
  }

  // "Before that, at SIGMA" puts two employers in an order the dates settle.
  function sequence(t:string,named:string[]):Risk|undefined{
    const dated=named.filter(e=>starts[e]);
    if(/^(?:before that|earlier|previously|avant (?:ca|cela))\b/.test(t)&&dated[0]&&lastEmployer&&starts[lastEmployer]&&starts[dated[0]]>=starts[lastEmployer])return {reason:"scope",contradicted:true};
    if(dated.length>=2&&/\b(?:first|d abord|started (?:at|with))\b.*\b(?:then|puis|ensuite|before)\b/.test(t)){
      const at=dated.slice().sort((a,b)=>t.indexOf(a)-t.indexOf(b));
      if(starts[at[0]]>starts[at[1]])return {reason:"scope",contradicted:true};
    }
  }
}

/** Work done for the same employers as any of these. */
function siblings(ids:Set<string>,docs:Doc[]) {
  const named=new Set(docs.filter(d=>ids.has(d.assignment)).flatMap(d=>d.employers));
  return new Set(docs.filter(d=>d.employers.some(e=>named.has(e))).map(d=>d.assignment));
}
const core=/^(?:(?:experience|education|skills|overview|bio):[\w-]+|[\w-]+:[\w-]+:summary)$/;
const asksForUse=(t:string)=>/\b(?:something|things?|products?|tools?|systems?|quelque chose) (?:that |que )?(?:people|teams?|users|they|les gens|les equipes) (?:can|could|will|peuvent|puissent) (?:\w+ly )?(?:use|utiliser)\b|\b(?:chat|entretien|interview|page) (?:you re|you are|que vous|vous) \w+|\byou (?:are |re )?(?:using|use)\b|\bvous utilisez\b|\btools? (?:that )?(?:\w+ ){0,2}(?:can |could |actually )?use\b/.test(t);
// The same thing can be counted under another name.
const same:[RegExp,string][]=[[/^(?:entr(?:y|ies)|records?|lines|rows|ecritures?|releves|lignes|enregistrements|transactions)$/,"entry"],
  [/^(?:physicians?|doctors?|medecins?)$/,"doctor"],[/^(?:countr(?:y|ies)|markets?|pays|marches)$/,"country"],[/^(?:resellers?|distributors?|revendeurs?|distributeurs?)$/,"reseller"],
  [/^(?:dashboards?|tableaux?)$/,"dashboard"],[/^(?:members?|membres?)$/,"member"],[/^(?:series|histories)$/,"series"],[/^(?:compan(?:y|ies)|startups?|entreprises?)$/,"company"],
  [/^(?:prices?|prix)$/,"price"],[/^(?:sales|ventes)$/,"sales"]];
const joining=new Set("and the for with across over about that from per each des les sur dans pour avec chez more than plus roughly around une was were".split(" "));
const kind=(w:string)=>same.find(([p])=>p.test(w))?.[1]??stem(w);
function counts(d:Doc,value:string,unit:string[]) {
  const wanted=unit.filter(w=>!joining.has(w)).map(kind);
  return d.figures.some(f=>f.value===value&&(/^(?:19|20)\d\d$/.test(value)||!wanted.length||
    f.after.map(kind).some(w=>wanted.slice(0,4).includes(w))));
}
// "May to August, about four months" adds nothing to the published dates.
// Count with or without the last month, for the one job the sentence names.
function lasted(t:string,value:string,unit:string[]) {
  if(!unit.some(w=>/^(?:months?|mois)$/.test(w)))return false;
  const jobs=career().positions.filter(p=>(" "+t+" ").includes(" "+p.key+" "));
  if(jobs.length!==1)return false;
  const [a,b]=[jobs[0].from,jobs[0].to].map(d=>new Date(monthOf(d)!));
  const span=(b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth();
  return span>0&&(+value===span||+value===span+1);
}
// "My recent work is three overlapping roles" counts the jobs on the sheet.
const recentJobs=(t:string,value:string,unit:string[])=>+value===recentWork().length&&unit.some(w=>/^(?:roles?|jobs?|positions?|internships?|postes?|missions?|stages?|experiences?)$/.test(w))&&
  /\b(?:recent\w*|latest|lately|derniere?s?|dernierement)\b/.test(t);
function known(phrase:string,docs:Doc[]) {
  const words=phrase.split(" ").filter(w=>/^(?:ms|msc|mba|bsc|master\w*|bachelor|degree|diplome|phd|doctorat)$/.test(w));
  return words.length>0&&words.every(w=>/^(?:ms|msc|master\w*|degree|diplome)$/.test(w))&&docs.some(d=>d.id==="education:0");
}
function cover(t:string,docs:Doc[]) {
  const wanted=content(t).filter(w=>!employers.some(e=>stem(e)===w));
  if(!wanted.length)return 1;
  return wanted.filter(w=>docs.some(d=>d.stems.has(w)||w.length>=5&&[...d.stems].some(x=>x.startsWith(w.slice(0,5))))).length/wanted.length;
}
export function sentencesOf(text:string) {
  return text.split(/(?<=[.!?…])(?<!& Co\.(?=\s+\())\s+(?=[^\s\p{Ll}])/u).filter(s=>s.trim());
}
/** Records that a published sentence visibly draws on, for its citations. */
export function sourcesOf(input:LlmGenerationInput,answer:string) {
  const docs=documents(input);
  const supplied=new Set([...suppliedRecords(input).map(m=>m.chunk.id),...(input.owner??ownerFacts).map(f=>f.sourceId)]);
  const ids=new Set<string>();
  for(const sentence of sentencesOf(answer)){
    const t=normalize(sentence);
    const {direct,byEmployer}=subjects(docs,t);
    const scope=direct.size?direct:byEmployer;
    if(!scope.size)continue;
    const best=docs.filter(d=>scope.has(d.assignment)&&supplied.has(d.id)).map(d=>({id:d.id,n:cover(t,[d])})).sort((a,b)=>b.n-a.n)[0];
    if(best&&best.n>=.4)ids.add(best.id);
  }
  return [...ids];
}
