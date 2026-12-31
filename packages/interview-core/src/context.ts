import { ownerFacts, portfolioFacts } from "./knowledge.js";
import type { KnowledgeFact, RetrievalMatch } from "./types.js";

interface ContextOptions {
  previousQuestion?: string;
  referenceIds: string[];
  history?: { role: string; content: string }[];
}

// Additional search terms for topics often expressed differently from the
// approved narrative. Never include these terms in the evidence itself.
const topics: Record<string, string> = {
  "bio:career": "career careers carriere metier poste postes emplois emploi job aspirations fde",
  "bio:environment": "environment environnement culture coworkers colleagues collegues mentors",
  "bio:locations": "relocation relocate mobilite demenager hybrid hybride onsite boston",
  "bio:management": "managed managing manage subordinates encadrement encadre hierarchique manager recrutement",
  "bio:columbia": "college university universite",
  "bio:working-style": "strengths weaknesses weakness defauts qualites personality personnalite",
  "bio:outside-work": "hobbies hobby spare leisure weekends loisirs passions libre passe cooking cook cuisine cuisiner travel voyages jazz musique music rap techno",
  "bio:curiosity": "childhood enfance enfant astronaut astronaute",
  "bio:fair": "fail failed failure conflict disagreement disagreed deadline setback echec conflit desaccord",
  "bio:pivot": "reorientation reconversion switch pivot",
  "bio:feedback": "criticism feedback critique remarque",
  "bio:ratatouille": "dish plat ratatouille cooking cuisine food",
  "bio:ai-outlook": "oracle agents",
  "overview:availability": "available availability join disponible disponibilite",
  "overview:profile": "background parcours yourself profil profile"
};

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"")
  .replace(/[^a-z0-9]+/g," ").trim();
const ignored = new Set((
  "the for what where when how did from they your you about that this who was have could would tell " +
  "avec dans les des est sont pour quel quels quelle quelles comment avez vous toi ton mon tes mes " +
  "why can any and are been were work worked projects project projet projets experience " +
  "sur que quoi par pas fait chez une son ses plus faire parle moi next like want really tell now here then there still need just more"
).split(" "));
const words = (s: string) => new Set(normalize(s).split(" ").filter(t => t.length >= 3 && !ignored.has(t)));
const factTerms = new Map(ownerFacts.map(f => [f, words([f.en,f.fr,f.id.slice(4)].join(" "))]));

export function namedAssignments(query: string) {
  const result = new Set<string>();
  for (const f of [...portfolioFacts, ...ownerFacts]) {
    if (f.aliases?.some(a => (" "+query+" ").includes(" "+normalize(a)+" "))) result.add(f.assignmentId);
  }
  return result;
}

/** "What can you tell me?" and "tell me about yourself" open a conversation.
 * They want a short answer, where a career overview wants all of it. */
export function broadOpener(question: string) {
  const q = normalize(question).replace(/\b(alexandre|alex) s\b/g,"alexandre")
    .replace(/^(?:(?:hey|hi|hello|ok|okay|so|well|and|then|please|bonjour|salut|bonsoir|alors|et|bon) )+/,"")
    .replace(/(?: (?:please|then|now|first|exactly|here|today|a bit|a little|briefly|quickly|in a few (?:lines|words)|s il (?:te|vous) plait|stp|svp|alors|un peu|rapidement|en (?:quelques|deux) mots|d abord))+$/,"");
  const who = "(?:yourself|you|him|alexandre|alex|toi|vous|lui)";
  return new RegExp("^(?:(?:(?:so )?what (?:can|could|would|do) you (?:tell|say|share)(?: (?:me|us))?|(?:can|could) you tell (?:me|us)(?: (?:something|more|a bit|a little))?|tell (?:me|us)(?: (?:something|more|everything|a bit|a little|a few things))?|what should (?:i|we) know|i (?:want|would like|d like) to know (?:more )?)(?: about "+who+")?)$").test(q)
      && !/^(?:(?:can|could) you tell|tell) (?:me|us)(?: (?:something|more|everything))?$/.test(q) ||
    /^(?:(?:can|could|would) you )?(?:describe|introduce|present) yourself$|^who is alexandre$|^(?:what|where) (?:can|should|could) (?:i|we) (?:ask(?: you)?|start)$|^what (?:can|do) you (?:know|talk) about$/.test(q) ||
    /^(?:(?:qu est ce que |que |quoi )?(?:tu peux|vous pouvez|peux tu|pouvez vous|pourriez vous|pourrais tu) (?:me|nous) (?:dire|raconter|apprendre)(?: quoi)?(?: (?:sur|de|a propos d[e]?) (?:toi|vous|lui|alexandre))?|(?:parle(?:z)?|raconte(?:z)?|dis|dites)(?: (?:moi|nous|m))?(?: (?:en plus|quelque chose|tout))? (?:de|sur) (?:toi|vous|lui|alexandre)|(?:(?:peux tu|pouvez vous|tu peux|vous pouvez) (?:te|vous) )?presente[rz]?(?: (?:toi|vous))?|qui est alexandre|que (?:dois je|faut il) savoir(?: sur (?:toi|vous|alexandre))?|par (?:ou|quoi) commencer)$/.test(q);
}

/** Open invitations have no named subject, so ranking alone cannot decide
 * which work answers them. Mentions of the visitor's own project stay out. */
export function openRequest(question: string): "fit" | "profile" | "project" | undefined {
  const q = normalize(question).replace(/\b(alexandre|alex) s\b/g,"alexandre");
  if (broadOpener(question)) return "profile";
  const speaker = /\b(you|your|yours|yourself|alexandre|alex|tu|te|t|toi|ton|ta|tes|vous|votre|vos)\b/;
  if (!speaker.test(q)) return;
  if (/\b(good|great|strong|right|better|best) (fit|match|candidate|hire)\b|\b(role fit|fit for|hire you|consider you|pick you|choose you|(?:should|would) (?:we|i|anyone) (?:talk to|speak (?:to|with)|meet|interview|call|contact) you|vous recruter|te recruter|vous embaucher|t embaucher|(bon|bonne) candidate?|corresponds? (a|au) (ce |notre )?poste)\b/.test(q) ||
      /\b(what (would|do|could|can) you bring|(que|qu est ce que) (vous|tu) (nous )?(apport\w+|apporterai\w*)|qu (apporteriez|apporterais) (vous|tu)|pourquoi (vous|toi|seriez vous|serais tu)|(vous|tu) (seriez|serais) (un |une )?(bon|bonne))\b/.test(q)) return "fit";
  if (/\b(describe yourself|introduce yourself|tell (me|us) (more )?about (yourself|you|alexandre)|what do you do|what does alexandre do|parle(z)? (moi|nous) de (toi|vous)|presente(z)? (toi|vous)|que fais tu|que faites vous)$/.test(q) ||
      /\b((professional|work|career|technical) (background|experience|history)|(your|alexandre) (background|resume|cv|experience|work)|(ton|votre) (parcours|experience|cv)|parcours (professionnel|d alexandre))$/.test(q) &&
      !/\b(with|in|avec|dans) \w+$/.test(q)) return "profile";
  // The same requests in the words visitors actually used.
  if (/\bwould you (fit|be (a )?(good|great|right|strong)\b)|\b(feriez|ferais) (vous|tu) l affaire\b/.test(q)) return "fit";
  if (/\b(introduce|describe|present) yourself\b|\b(te|vous) presenter\b|\bpresente[rz]? (toi|vous)\b|\b(short|quick|brief) version of (your|alexandre) (career|path|story)\b|\b(quel est|quel) (ton|votre) profil$/.test(q) ||
      /\b(summari[sz]e|sum up|resume[rz]?) (?:\w+ ){0,3}(path|journey|profile|profil)\b/.test(q)) return "profile";
  if (/\b(summari[sz]e|sum up|walk (me|us) through|overview of|resume[rz]?|presente[rz]?) (?:\w+ ){0,3}(background|experience|career|parcours|experience)\b/.test(q) ||
      /\bwhat did you study\b.*\bwork|\bwhere have you worked\b|\bou (avez vous|as tu) travaille\b/.test(q) ||
      /\bwhat (do|does) (you|alexandre) (actually|really) do\b|\b(your|ton|votre) (job|work|metier|travail)\b.*\b(one|une) (sentence|line|phrase)\b|\bwhat s your (job|work)\b/.test(q)) return "profile";
  if (/\bwhat (do|does) (you|alexandre) (actually |really )?do (exactly|all day|for a living|at work|day to day)\b|\bwhat (is )?your job( is)?$|\b(tu fais|vous faites) quoi (dans la vie|exactement)\b/.test(q)) return "profile";
  if (/\b(second|another|other|different|autre|deuxieme) (project|projet)\b|\bwhat else (have|did) you (built|build|made|make|done|do)\b|\b(which|lequel|quel|laquelle) (one )?(of|de|d) (your|vos|tes) (projects?|projets?|work)\b/.test(q)) return "project";
  const work = "(projects?|projets?|realisations?|piece of work|pieces of work|work|travail|travaux)";
  if (new RegExp("\\b"+work+"\\b").test(q) &&
      (/\b(proud|proudest|fiere?|fierte|favou?rite|prefere\w*)\b/.test(q) ||
       new RegExp(work+" (that |which |que |qu |dont )?(you|tu|vous|alexandre|t|as)\\b.*\\b(did|done|built|made|led|worked|work|shipped|completed|enjoyed|liked|have|fait|faits|realise\\w*|mene\\w*|construit\\w*|travaille|avez|as)\\b").test(q) ||
       new RegExp("\\b(your|tes|vos|un de tes|un de vos|one of your|some of your|alexandre) (own |best |recent |past |latest |main |biggest |strongest )?"+work+"$").test(q))) return "project";
  if (/\b(what (have|did) you (built|build|made|make|shipped|ship|done|worked on|work on)|qu (as tu|avez vous) (fait|construit|realise))( (so far|recently|before|lately|recemment))?$/.test(q)) return "project";
}

interface Group {
  matches: RetrievalMatch[];
  owners: KnowledgeFact[];
  score: number;
}

/** Questions about how the speaker works need the career record even when no
 * single project stands out. Personal topics and requests for advice do not. */
export function experienceRequest(question: string) {
  const q = normalize(question);
  if (/^(?:(?:and|so|ok|okay|now|please|can you|could you|peux tu|pouvez vous) )*(tell (me|us) about|describe|give (me|us) an example of|parle(z)? (moi|nous) d|racontez? (moi|nous)) (a|an|un|une) (time|situation|moment|fois|client|customer|project|conflict|disagreement|failure|mistake)\b/.test(q) && !/\b(my|our|mon|notre)\b/.test(q)) return true;
  return /\b(you|your|tu|toi|vous|tes|ton|ta|vos|votre)\b/.test(q) &&
    /\b(work|worked|working|built|build|used|use|deal|handle|handled|manage|managed|experience|experienced|lead|led|team|teams|stakeholders?|clients?|customers?|data|model|models|deploy|deployed|production|challenge|challenging|hardest|difficult|mistake|fail|failed|failure|conflict|achievement|accomplishment|impact|learned|strengths?|skills?|code|coding|program|python|sql|stack|tools|technologies|prod|coder|programm\w*|outils|travaill\w*|construit|experience|equipe|clients|donnees|deploye|defi|difficile|erreur|echec|reussite|competences?|apport\w*)\b/.test(q) &&
    !/\b(should i|my (project|team|resume|cv|career|data|company)|our|mon projet|notre|write|poem|joke|imagine|ecris|blague)\b/.test(q);
}

/** Where and what the speaker studied. */
export function studyQuestion(question: string) {
  const q = normalize(question);
  return /\b((start|begin) with your studies|your (stud(y|ies)|education|degrees?|schooling|school|university)|(which|what) (engineering |business )?(school|university|college|degrees?)|(where|what) did (you|alexandre) study|(tes|vos) (etudes|diplomes?)|(your|alexandre) (academic|educational) background|quelles etudes (as tu|avez vous)|(tu as|vous avez) etudie (ou|quoi)|(ta|votre) formation$|(quelle|dans quelle) (ecole|universite)|formation (scolaire|academique)|ou (as tu|avez vous) etudie)\b/.test(q) &&
    !/\b(why|pourquoi|my (school|studies)|mon ecole)\b/.test(q);
}

/** Any other question put to the speaker. Without the approved accounts the
 * model can only be vague or invent, so give it all of them. */
export function speakerRequest(question: string) {
  const q = normalize(question);
  return experienceRequest(question) || /\b(you|your|tu|toi|vous|tes|ton|ta|vos|votre)\b/.test(q) &&
    !/\b(would you|(can|could) you (please )?(help|explain|write|give|tell|show|draft|list|compare|turn|make|rewrite|summari\w+|translate)|should|my|our|mon|ma|mes|notre|nos|write|poem|joke|imagine|invent|fiction|suggest|advice|advise|explain|ecris|ecrivez|blague|poeme|conseil\w*|pouvez vous|pourriez vous|peux tu|feriez|ferais|expliqu\w+)\b/.test(q);
}

/** Is this about the speaker at all? Also true of the third person, of this
 * chat, and of a short follow-up to such a question. Advice, explanations and
 * creative requests are not, whatever came before. */
export function aboutSpeaker(question: string, earlier: string[] = []): boolean {
  if (openRequest(question) || speakerRequest(question) || studyQuestion(question)) return true;
  const q = normalize(question);
  const task = /\b(should i|(can|could) you|would you|write|poem|joke|imagine|invent|fiction|scene|advice|advise|explain|suggest|recommend|(give|make|draft) (me |us )?(a|an|some|the)|idea|ecris|ecrivez|blague|poeme|conseil\w*|expliqu\w+|my|our|mon|ma|mes|notre|nos)\b/;
  if (/\b(alexandre|alex|he|his|him)\b/.test(q) || /\b(this|the|ce|cet|cette) (chat|page|site|website|assistant|bot|tool|interview|entretien|outil)\b/.test(q) && /\b(who|built|build|made|make|wrote|work|works|qui|fait|construit|marche|fonctionne)\b/.test(q))
    return !/\b(write|poem|joke|imagine|invent|scene|ecris|blague|poeme)\b/.test(q);
  if (task.test(q) || !earlier.length || q.split(" ").length > 14) return false;
  // "What is a random forest?" brings its own subject. "And the dates?" does not.
  if (/^(what (is|are) (a|an) |what does \w+ mean|define |qu est ce qu (un|une) )/.test(q)) return false;
  return aboutSpeaker(earlier.at(-1)!, earlier.slice(0,-1).slice(-3));
}

/** Select from trusted records only. A fused rank is relative even when
 * nothing answers the visitor, and zero-score chronology is only a candidate. */
export function selectContext(matches: RetrievalMatch[], question: string, options: ContextOptions):
    {evidence: RetrievalMatch[]; owner: KnowledgeFact[]; named?: boolean} {
  const query = normalize(question);
  const empty = { evidence: [], owner: [] };
  if (!query) return empty;
  const named = namedAssignments(query);
  for (const {chunk} of matches) {
    const title = normalize(chunk.title);
    if (chunk.projectId && title.length >= 3 && (" "+query+" ").includes(" "+title+" "))
      named.add(chunk.assignmentId ?? chunk.sourceId);
  }
  const employed = new Map<string,string>();
  const open = named.size ? undefined : openRequest(question);
  // An employer covers several distinct assignments. Naming it asks for them
  // all, and the answer still keeps their figures apart.
  for (const {chunk} of matches) {
    const employer = chunk.sourceType === "experience" && normalize(chunk.sourceId.split(/[,:]/)[0]).split(" ")
      .find(w => w.length >= 4 && !/^(junior|centralesupelec|columbia|university|hospital|group|business|school|europe)$/.test(w));
    if (employer && (" "+query+" ").includes(" "+employer+" ") && chunk.facts?.length && ![...named].some(id => id === chunk.assignmentId))
      employed.set(chunk.assignmentId ?? chunk.sourceId, employer);
  }
  // Naming one project narrows its own employer only. A second employer in the
  // same question still needs its records.
  const narrowed = new Set(matches.filter(({chunk}) => named.has(chunk.assignmentId ?? chunk.sourceId)).map(({chunk}) => normalize(chunk.sourceId)));
  for (const [id,employer] of employed)
    if (![...narrowed].some(source => source.split(" ").includes(employer))) named.add(id);
  const profile = openRequest(question) === "profile" || /\b(describe yourself|tell (me|us) about yourself|what do you do|parle(z)? (moi|nous) de (toi|vous)|presente(z)? (toi|vous)|que fais tu|que faites vous|ton parcours|votre parcours|your background)$/.test(query);
  const fit = open === "fit" || /\b(role fit|good fit|fit for|hire you|vous recruter|te recruter|corresponds? (a|au) (ce |notre )?poste)\b/.test(query);
  const availability = /\b(when|how soon|quand|quel mois|quelle date)\b/.test(query) &&
    /\b(start|join|available|begin|commencer|debuter|disponible)\b/.test(query) ||
    /\b(notice period|start date|preavis|date de debut)\b/.test(query);
  const personal = /\b(did you|have you|your|you worked|you built|you personally|do you|are you|can you work|experience|tes|ton|ta|vos|votre|as tu|avez vous|tu as|vous avez|tu fais|vous faites)\b/.test(query);
  const proposal = /\b(should|would you|could we|how can|advice|advise|suggest|imagine|invent|write|joke|poem|fiction|conseil\w*|propose|suggere|ecris|blague|poeme|ferais|feriez|devrais|comment faire)\b/.test(query);
  if (!named.size && !open && !fit && !profile && proposal && !/\b(did you|have you|you worked|you built|your experience|your career|as tu|avez vous|tu as|vous avez|ton experience|votre experience|your childhood|your own|ton enfance|votre enfance)\b/.test(query)) return empty;

  const groups = new Map<string,Group>();
  function group(id: string) {
    let g = groups.get(id);
    if (!g) {
      g = {matches:[], owners:[], score:0};
      groups.set(id,g);
    }
    return g;
  }
  const scope = (m: RetrievalMatch) => m.chunk.assignmentId ?? m.chunk.sourceId;
  for (const match of matches) group(scope(match)).matches.push(match);
  for (const fact of ownerFacts) if (fact.public) group(fact.assignmentId).owners.push(fact);

  const terms = words(query);
  const overlap = (set: Set<string>) => [...terms].filter(t => set.has(t)).length;
  const references = new Set(options.referenceIds.slice(0,2));
  const implicit = !named.size && !proposal && (terms.size <= 2 ||
    /\b(it|there|that project|this project|ce projet|la bas|celui ci|cette mission)\b/.test(query));
  const previous = implicit ? namedAssignments(normalize(options.previousQuestion ?? "")) : new Set<string>();
  const graduation = /\b(graduat\w*|diplom\w*|master|degrees?|ms)\b/.test(query);
  const studies = studyQuestion(question);
  // Only visitor wording can restore the subject. Assistant replies can
  // contain an earlier mistake or a fictional example.
  const prior = options.previousQuestion ?? options.history?.slice().reverse().find(t => t.role === "user")?.content;
  const intro = /\b(who are you|introduce yourself|tell me about yourself|qui es tu|qui etes vous|presente toi|presentez vous|parle moi de toi|parlez moi de vous)\b/.test(normalize(prior ?? ""));
  const careerFollowUp = (!prior || intro || references.has("bio:career")) &&
    /\b(your next (step|move|chapter)|next for you|want to do next|tes projets|ta prochaine etape|votre prochaine etape|la suite pour (toi|vous))$/.test(query);
  const career = careerFollowUp || /\b(next (role|job|position)|next (step|chapter|move) in life|prochaine etape dans (ta|votre) vie|career|carriere|forward deployed|fde|prochain poste|quel poste|looking for (next|in a job)|professional goals|projets professionnels)\b/.test(query);
  const technicalNext = !career && /\b(next step|prochaine etape)\b/.test(query);
  const informative = /\b(you|your|tu|toi|vous|tes|ton|ta|vos|votre|experience|projets?|portfolio|cv|resume)\b/.test(query);
  const ownerScore = (fact: KnowledgeFact) =>
    overlap(factTerms.get(fact)!) + 4 * overlap(words(topics[fact.id] ?? ""));
  for (const [id,g] of groups) {
    const direct = g.matches.some(m => references.has(m.chunk.id)) ||
      g.owners.some(f => references.has(f.sourceId));
    const completed = g.matches.some(m => m.chunk.sourceType === "education" &&
      m.chunk.facts?.some(f => f.status === "completed"));
    const topic = overlap(words(topics[id] ?? ""));
    const best = g.matches.find(m => m.score > 0);
    const rank = best ? matches.indexOf(best) : -1;
    const owner = Math.max(0,...g.owners.map(ownerScore));
    const exact = best && overlap(words(best.chunk.text));
    const title = Math.max(0,...g.matches.map(m => overlap(words(m.chunk.title))));
    // Only positive ranked hits can contribute semantic similarity. Never
    // expand an assignment via an employer or a shared source URL.
    g.score = Math.max(
      named.has(id) ? 20 : 0,
      graduation && completed ? 18 : 0,
      studies && g.matches.some(m => /^education:\d+$/.test(m.chunk.id)) ? 18 : 0,
      availability && id === "overview:availability" ? 16 : 0,
      career && id === "bio:career" ? 16 : 0,
      (profile || fit) && ["overview:profile","bio:career"].includes(id) ? 12 : 0,
      profile && (completed || id === "bio:working-style") ? 9 : 0,
      fit && rank >= 0 && rank < 2 ? 9 : 0,
      implicit && !intro && (previous.has(id) || (!previous.size && direct)) ? 8 : 0,
      topic ? 10 : 0,
      owner >= 2 ? Math.min(9,owner * 2 + 1) : 0,
      title && (personal || rank >= 0) ? Math.min(7,3+title) : 0,
      rank >= 0 && !proposal && !technicalNext && (informative || (exact && exact >= 2)) ? 4 - rank : 0
    );
  }
  const ranked = [...groups.values()].sort((a,b) => b.score-a.score);
  const threshold = Math.max(3, (ranked[0]?.score ?? 0)*0.65);
  const selected = ranked.filter(g => g.score >= threshold).slice(0,Math.max(4,named.size));
  if (open) {
    // A recruiter asks about the person, not about whichever record shares
    // the most words. Supply the reviewed work and let the model choose.
    const work = (g: Group) => g.matches.some(({chunk}) => chunk.facts?.some(f => f.public && f.origin === "portfolio") &&
      chunk.sourceType !== "education");
    const skills = (g: Group) => open !== "project" && g.matches.some(m => m.chunk.id.startsWith("skills:"));
    for (const g of [...groups.values()].filter(work).concat([...groups.values()].filter(skills)))
      if (!selected.includes(g)) selected.push(g);
  }
  const evidence: RetrievalMatch[] = [];
  const owner: KnowledgeFact[] = [];
  for (const g of selected) {
    const primary = g.matches.find(m => m.chunk.facts?.length) ??
      g.matches.find(m => m.chunk.id.endsWith(":summary"));
    const lead = (open ? primary : undefined) ?? g.matches.find(m => m.score > 0) ?? primary ?? g.matches[0];
    if (lead) evidence.push(lead);
    if (primary && primary !== lead) evidence.push(primary);
    // Tools and design choices live beside the reviewed project summary.
    const detail = open && g.matches.find(m => m.chunk.id.endsWith(":highlights"));
    if (detail && primary?.chunk.facts?.length && detail !== lead) evidence.push(detail);
    // Keep dated changes of maturity alongside the original stage even on
    // turns where the visitor did not use the words in the update.
    owner.push(...g.owners.sort((a,b) => ownerScore(b)-ownerScore(a)));
  }
  return named.size ? {evidence,owner,named:true} : {evidence,owner};
}
