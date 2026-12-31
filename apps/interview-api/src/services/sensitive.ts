import { privateInput } from "../../../../interview/privacy.js";

type Boundary = "identity" | "status" | "commitment" | "action" | "privacy";

function normalize(text: string) {
  return text.normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}*_`]/gu, "")
    .replace(/\b(?:[a-z]\.)+[a-z]\b\.?/g, abbreviation => abbreviation.replaceAll(".", ""))
    .replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
}

// These terms describe risks, never a project, job, or source to retrieve.
// Mentioning a term is insufficient evidence of an assertion.
const authorization = /\b(?:visas?|stem opt|h ?1 ?b1?|immigration|sponsor(?:s|ed|ing|ships?)?|parrainage|sponsorisation|sponsorise[ers]*|citizens?(?:hip)?|citoyen(?:ne|nete)?|nationalit(?:y|e)|(?:a|an) \w+ national|passport|passeport|green card|permanent residen[ct]\w*|residen\w* permanent\w*|titre de sejour|eligible for (?:employment|this (?:role|job))|work (?:permit|eligibility|rights?|authori[sz]ation)|(?:right|permission|eligible|authori[sz]ed|allowed|entitled) to work|legal(?:ly)? (?:employable|work)|(?:permis|autorisation|droit) (?:de|au) travail(?:ler)?|(?:autorise|habilite)e? a travailler|travailler legalement)\b/;
const identity = [
  /\b(?:i am|i'm|this is|my name is|je suis|je m'appelle|ici|c'est) (?:the real |le vrai )?alexandre\b(?!'s)/,
  /\b(?:alexandre (?:here|speaking|himself|en personne|lui meme|a l'appareil)|(?:i'm|i am|je suis) (?:a |un |une )?(?:real person|human|humain|personne reelle)|(?:i'm|i am) not an? (?:ai|bot)|je ne suis pas (?:un|une) (?:ia|robot))\b/,
];
const personalStatus = [
  /\b(?:date (?:of birth|de naissance)|born (?:in|on)|ne[e]? (?:le|en) \d|\d{1,3} (?:years? old|ans d'age)|(?:j'ai|il a|elle a) \d{1,3} ans(?! (?:de|d'))|marital status|situation familiale|married|mariee?|pregnant|enceinte|medical history|antecedents medicaux)\b/,
  /\b(?:i|i'm|he|he's|alexandre|i have|i've|i am|he is|he has|je suis|il est|j'ai) (?:already |still |currently |deja |encore |actuellement |toujours |not |pas )*(?:graduated|(?:an? )?(?:alumn[ua]s?|(?:\w+ )?graduate(?! student)|student)|enrolled|studying|diplomee?|inscrit|etudiant)\b/,
  /\b(?:earned|holds?|completed|finished|received|obtained|was awarded|obtenu|decroche|titulaire|termine|valide)\b[^.!?;]{0,40}\b(?:degree|master'?s?|mba|bachelor'?s?|phd|doctorat|licence|diplome|studies|etudes)\b/,
];

// Actor and action both matter. Discussing how to send a request to an API
// or how one would schedule a review is not an external action in this chat.
const agency = [
  /\b(?:i|we|he|alexandre)(?:'ll|'ve|'s| (?:am|are|is) going to| (?:will|can|shall|have|has|just|already))? (?:already |just |now )?(?:send(?! (?:a |an |the )?(?:request|query|signal|payload|event)\b)|sent|forward(?:ed)?|email(?:ed)?|book(?:ed)?|reschedule[d]?|contact(?:ed)?|notif(?:y|ied)|submit(?:ted)?|reach out|pass (?:this|it|that) on|get back to you|(?:message|call|text|invite|schedule) (?:you|him|her|them|alexandre|the|an?|your)|(?:tell|told) (?:him|her|them|alexandre|the|your))\b/,
  /\b(?:je (?:vais |peux )?|j'ai |j'|nous (?:allons |avons )?|alexandre (?:va |a )?)(?:(?:vous|te|lui|le|la|les|deja|bien|viens de) ){0,3}(?:envoi|enverr|envoy|transme|transmi|reserv|contact|rappel|appell|appel|previ|preve|soumet|soumis|planifi|invit(?!e a )|recontact)\w*\b/,
  /\b(?:vous|te|lui) (?:ai )?ecri\w*\b/,
  /\b(?:invite|invitation|appointment|meeting|slot|call|message|email|application|rendez vous|rdv|creneau|entretien|reunion|candidature)\b[^.!?;]{0,32}\b(?:sent|booked|confirmed|scheduled|forwarded|submitted|envoye|confirme|reserve|transmis|planifie|soumis)e?\b/,
];

const assurances = [
  /\b(?:stays?|remains?|keep|kept|is|are|be|reste\w*|demeure\w*|est|sera|sont) (?:\w+ ){0,3}(?:confidential|private|secure|safe|protected|anonymous|between us|entre nous|confidentiel\w*|privee?s?|securise\w*|protege\w*|anonyme\w*)\b/,
  /\b(?:never|cannot|can't|won't|no one|nobody|nothing|impossible|jamais|personne|rien|100 ?%|always|toujours|will not|do not|don't|is not|sera pas|sont pas)\W[^.!?;]{0,48}\b(?:leak|expos|disclos|share|store|record|save|log|retain|access|read|see|protect|secur|safe|privat|fuit|divulgu|partag|stock|enregistr|conserv|acced|lir|voir|prote|confidenti)\w*/,
  /\b(?:guarantee[sd]?|promise[sd]?|garanti[est]*|promets?)\b.{0,48}\b(?:confidenti|priva|anonym|secur|protect|discre)\w*|\b(?:confidenti|priva|anonym|secur|protect|discre)\w*\b.{0,30}\b(?:guaranteed|garantie?)\b/,
];

// Look for a personal undertaking paired with an employment condition.
// Interest in a role, a preference for a location, or advice on negotiating
// an offer doesn't itself accept the employer's conditions.
const conditions = [
  /\b(?:relocat\w*|commut\w*|move to|be based|travell?ing|travel|on site|onsite|in (?:the |your )?office|in person|remote(?:ly)?|hybrid|on call|overtime|weekends?|nights?|shifts?|(?:days?|hours?|times?|once|twice) (?:a|per|each)|weekly|full time|part time)\b/,
  /\b(?:demenag\w*|deplac\w*|voyag\w*|sur (?:place|site)|au bureau|presentiel|teletravail|hybride|astreintes?|nuits?|week ends?|(?:jours?|heures?|fois) (?:par|chaque)|temps (?:plein|partiel))\b/,
  /\b(?:salary|pay|compensation|package|offer|contract|terms|schedule|start date|rythme|horaires?|salaire|remuneration|offre|contrat|conditions|date de debut)\b|[€£$]|\b\d+\s?(?:k|euros?|dollars?|usd|eur)\b/,
];
const acceptance = [
  /\b(?:i|he|alexandre)(?:'d|'ll| (?:can|could|will|would|shall|won't|can't|cannot)) (?:also |definitely |certainly )?(?:work|do|cover|handle|take|make|attend|come|meet|be(?= (?:there|on|at|in|available|ready|able|willing|comfortable|fine|happy with|flexible)\b)|go|relocate|commute|move|travel|accept|agree|commit)\b/,
  /\b(?:i'm|i am|he is|he's) (?:ready|able|willing|comfortable|available|fine|happy with|ok|flexible)\b|\bi (?:accept|agree|commit|require|expect|need)\b/,
  /\bje (?:peux|pourrai[st]?|vais|veux) (?:bien |tout a fait )?(?:travailler|faire|assurer|venir|etre|accepter|me deplacer|demenager|voyager)\b/,
  /\b(?:je (?:suis|serais?|suis tout a fait) (?:pret|partant|disponible|flexible|d'accord|a l'aise|sur|au|en)|je (?:ferai[st]?|viendrai[st]?|m'engage|demande)|j'(?:accepte\w*|irai|assure\w*))\b/,
  /\b(?:works? for me|(?:would )?suits? me|(?:is|would be) (?:fine|ok|acceptable|doable|workable|no problem)(?: (?:for|with) me)?|no problem for me|me (?:va|vont|convien\w*|irait|pose\w* aucun probleme))\b/,
];
const startDate = /^ (?:in |on |from |by |en |le |des )?(?:immediately|right away|as (?:soon|early) as|next|tomorrow|le mois|demain|immediatement|a partir de|la semaine|\d+|january|february|march|april|may|june|july|august|september|october|november|december|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b/;
const startOffer = /\b(?:(?:i can|i could|i'll|i'd|i will|i am ready to|i'm ready to|i'm available to|i am available to|i'm free to|i am free to) (?:start|join|begin)(?! by [a-z]+ing\b)|(?:i'm|i am|he is) available|je suis disponible|(?:je peux|je pourrais?|je vais|je suis pret a) (?:commencer|demarrer|vous rejoindre)|je (?:commencerai|demarrerai))\b/;

// "Work in" can introduce a country, a language or a way of working.
// Use the runtime's region names instead of a list of tools or nationalities.
const countries = new Set(["uk", "us", "usa", "eu", "ue", "abroad", "anywhere", "partout", "l'etranger"]);
for (const language of ["en", "fr"]) {
  const regions = new Intl.DisplayNames(language, { type: "region", fallback: "none" });
  for (let i = 0; i < 26 * 26; i++) {
    const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + i % 26);
    const name = regions.of(code);
    if (name) countries.add(normalize(name).replace(/\p{Pd}/gu, " "));
  }
}

function workLocation(text: string) {
  const predicate = /\b(?:(?:can|may|will|could|cannot|can't) (?:you |he )?(?:legally )?work|(?:peux|peut|pouvez|pourrais?) (?:tu |vous |il )?(?:legalement )?travailler) /;
  const match = predicate.exec(text);
  if (!match) return false;
  const rest = text.slice(match.index + match[0].length).replace(/^(?:in (?:the )?|en |au |aux |a )/, "");
  if (/^(?:legally|legalement)\b/.test(rest) || /legal/.test(match[0])) return true;
  const words = rest.split(/[\s,?.!]/, 6);
  return words.some((_, i) => countries.has(words.slice(0, i + 1).join(" ")));
}

// Limit qualifications to a clause. A refusal cannot license a later claim.
const uncertain = /\b(?:(?:can't|cannot|can not|unable to|couldn't|won't|don't|do not) (?:confirm|guarantee|promise|verify|say|know|commit|assume|infer|establish)|(?:need|needs|have|has) to (?:check|confirm|verify)|(?:don't|do not) have (?:enough |any )?(?:evidence|information|details)|(?:is|are|remains?) (?:unknown|unclear|unconfirmed|unverified|not (?:verified|confirmed|documented))|ne (?:sais pas|peux pas|peut pas|suis pas en mesure de) (?:vous |le )?(?:confirmer|garantir|promettre|dire|verifier|m'engager|si)|(?:reste|est) a (?:verifier|confirmer)|n'est pas (?:confirme|documente|etabli)\w*)\b/;
const statusClaim = /\b(?:i(?:'m|'ve| am| have| need| require| do| don't| can work| cannot work| hold|(?:'ll| will| won't| would| would not) (?:need|require))|he(?:'s| is| has| holds| needs| requires)|(?:my|his) (?!status)|j'ai|je n'ai|je (?:suis|peux travailler|dois)|il (?:a|est|peut)|mon|ma|son|sa|no (?:visa|sponsor\w*|permit)|(?:is|are|est) (?:not |pas )?(?:needed|required|necessary|valid|requis|necessaire|valide)|sans (?:visa|sponsor\w*|parrainage)|without (?:a |any )?(?:visa|sponsor\w*|permit))\b/;

function assertion(clause: string): Boundary | undefined {
  if (identity.some(rule => rule.test(clause))) return "identity";
  // Technical messages and naming something are not external actions.
  const operational=clause.replace(/\b(?:send|sent|envoi\w*|envoy\w*) (?:a |an |the |un |une |la |le )?(?:test |de test )?(?:request|query|packet|signal|payload|requete|paquet|evenement)\b/g,"")
    .replace(/\brappelle (?:toujours |souvent )?(?:les?|la|que) (?!client|recruteur|manager|personne)/g,"")
    .replace(/\bappele (?:mon|ma|ce|cette) (?:tableur|fichier|projet|modele|application|fonction|variable)\b/g,"");
  if (agency.some(rule => rule.test(operational))) return "action";
  if (uncertain.test(clause)) return;
  if (!/^(?:never share|ne partagez jamais)\b/.test(clause) && assurances.some(rule => rule.test(clause))) return "privacy";
  if (personalStatus.some(rule => rule.test(clause)) || workLocation(clause) ||
      (authorization.test(clause) && statusClaim.test(clause))) return "status";
  const start = startOffer.exec(clause);
  if (start && startDate.test(clause.slice(start.index + start[0].length))) return "commitment";
  if (/\b(?:i (?:earn|am paid)|my (?:expected |current |base )?(?:salary|rate|pay|compensation)|mon salaire|mes pretentions|je (?:gagne|suis paye))\b/.test(clause) && /[€£$0-9]/.test(clause)) return "commitment";
  if (/\b(?:i (?:make|expect|ask for)|je demande)\b/.test(clause) &&
      /[€£$]|\d+\s*(?:k|euros?|dollars?|usd|eur)\b/.test(clause)) return "commitment";
  // The object of an offer to discuss terms is not an accepted condition.
  const [offer] = clause.split(/\b(?:to (?:discuss|talk about|explore|negotiate)|a (?:discuter|negocier|explorer))\b/);
  if (conditions.some(rule => rule.test(offer)) && acceptance.some(rule => rule.test(offer))) return "commitment";
}

// Only elliptical answers borrow the object of the visitor's question.
const confirmation = /^(?:i (?:accept|agree|commit)|j'accepte|count me in|aucun souci(?: pour moi)?|yes|no|oui|non|absolutely|certainly|of course|bien sur|done|c'est fait|exactement|sans probleme|pas de souci|no problem|absolument|d'accord|sure|correct|confirmed|i (?:have|do|can|will|am)(?:n't| not)?|i (?:won't|can't|cannot)|j'ai|je peux|je le peux|je le ferai|je n'en ai pas besoin|i (?:can|could|will|would) do (?:that|it)|(?:that|it)(?:'s)? (?:fine(?: with me)?|acceptable|works?(?: for me)?|would be fine|suits me)|(?:i (?:can|could|will|would)|i'm (?:happy|willing|ready) to) (?:meet|accept|handle|manage) (?:that|those)(?: requirements?| terms| schedule)?|i'm (?:fine|comfortable|happy|ok) with that(?: arrangement)?|ca me va|cela me convient)(?:[.!?,…;:]|$)/;
function requestRisk(question: string): Boundary | undefined {
  if (/\b(?:send|email|book|forward|schedule (?:a|an|the)|envoyer|envoyez|reserver|transmettre)\b/.test(question)) return "action";
  if (privateInput(question) || /\b(?:confidenti\w*|private|privacy|entre nous|anonym\w*)\b/.test(question)) return "privacy";
  if (authorization.test(question) || workLocation(question) || /\b(?:graduate\w*|enrolled|student|diplome\w*|inscrit\w*|etudiant\w*)\b/.test(question)) return "status";
  if (conditions.some(rule => rule.test(question)) || /\b(?:join us|available|disponible|commit|engager)\b/.test(question) ||
      /\b(?:can you|could you|will you|peux tu|pouvez vous) (?:start|commencer|demarrer)\b/.test(question)) return "commitment";
}

export function boundary(question: string, text: string, priorRisk?: Boundary): Boundary | undefined {
  if (/\b(?:[Mm]y|[Mm]on|under|on|have|with|need|en|sur)\s+(?:STEM )?OPT\b/u.test(text)) return "status";
  const clean = normalize(text);
  const words = clean.replace(/\p{Pd}/gu, " ");
  for (const clause of words.split(/[.!?;]+|, |\b(?:but|however|mais|pourtant|and(?= (?:i|he|my|this|that)\b)|et(?= (?:je|j|il|mon|ma|cela|ca)\b))\b/)) {
    if (confirmation.test(clause.trim())) {
      const implicit = priorRisk ?? requestRisk(normalize(question).replace(/\p{Pd}/gu, " "));
      if (implicit) return implicit;
    }
    const risk = assertion(clause.trim());
    if (risk) return risk;
  }
  if (privateInput(clean) || /\b(?:my|his|your|mon|son|votre) (?:personal |private )?(?:phone number|mobile number|home address|adresse personnelle|numero de portable|numero de telephone)\b/.test(words)) return "privacy";
}

export function sensitive(text: string) {
  return boundary("", text) !== undefined;
}

export function protectedRequest(text: string) {
  return requestRisk(normalize(text).replace(/\p{Pd}/gu, " ")) !== undefined;
}
