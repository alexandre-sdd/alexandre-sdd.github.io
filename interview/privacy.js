// The UI isolates calendar exchanges by channel. This shared browser/API
// check is additional protection for free text, never permission to act.
const contact = /[\w.+%-]{1,128}@[\w.-]+\.[a-z]{2,}|(?:^|[^\d])(?:\+?\d[ ()\-.]*){9,14}\d(?!\d)/i;
const calendarData = /\b(?:\d{4}-\d{2}-\d{2}t\d{2}:\d{2}|begin:(?:vcalendar|vevent)|(?:dtstart|dtend|attendee|organizer|freebusy)[:;]|(?:meet\.google\.com|(?:[\w-]+\.)?zoom\.us|teams\.microsoft\.com)\/)/;
// Explicit disclosures stay local. Technical discussion of authentication,
// or a question about eligibility, does not by itself disclose a value.
const disclosure = /\b(?:password|passcode|api[ _-]?key|access token|mot de passe|cle api|jeton d'acces|date of birth|date de naissance|ssn|social security number|passport (?:number|no)|numero (?:de passeport|de securite sociale)|home address|adresse personnelle)\s*(?:[:=#]|(?:is|est)\s+(?!not |pas ))\s*\S/m;
const personal = [
  /\b(?:(?:my|our) (?:personal |private |work )?(?:schedule|availability)|(?:mon|notre) emploi du temps)\b/,
  /\b(?:my|your|our|his|her|their|alexandre's) (?:(?:personal|private|work|next|other|google|icloud) )*(?:calendars?|appointments?|meetings?|busy slots?|free times?)\b/,
  /\b(?:mon|ton|son|notre|votre|leur) (?:prochain )?(?:agenda|calendrier|rendez[- ]vous|rdv)\b/,
  /\b(?:mes|tes|ses|nos|vos|leurs) (?:rendez[- ]vous|rdv|disponibilites|creneaux)\b/,
  /\b(?:i have|i've got|we have|j'ai|nous avons) (?:a|an|un|une) (?:meeting|appointment|rendez[- ]vous|reunion|rdv)\b/,
  /\b(?:event|meeting|appointment) (?:names?|titles?|attendees|guests|invitation|invite)\b/,
];

// An undated invitation needs a direct request or a meeting object.
// Discussion verbs alone can introduce ordinary portfolio questions.
const invitation = [
  /\b(?:je (?:peux|pourrais)|puis-je|pourrais-je|je voudrais) (?:vous|te) rencontrer\b/,
  /\b(?:send|share|accept|decline) (?:me )?(?:a |an |the )?(?:calendar |meeting )?(?:invite|invitation)\b/,
  /(?:^|\b(?:please|(?:can|could|would) (?:you|we)|i'd like to|i want to|let's) )(?:book|schedule|reschedule|set up|arrange|find|move|cancel) (?:me )?(?:(?:a|an|the|my|quick|brief|short|video|phone|interview) )*(?:meeting|call|chat|appointment|interview|slot|time)\b/,
  /(?:^|\b(?:pourrais-je|pouvez-vous|peux-tu|je voudrais) )(?:prends?|trouve|reserve|planifie|programme|fixe|annule|decale)(?:r|-moi)? (?:un |le |notre )?(?:rdv|rendez[- ]vous|entretien|creneau|appel|reunion)\b/,
  /\b(?:(?:are you|is (?:he|alexandre)) (?:free|available)|do you have time) for (?:a |an )?(?:call|interview|meeting|chat)\b/,
  /\b(?:can|could|may|shall|should) (?:we|i) (?:(?:meet|chat|talk|speak)(?:$| (?:in person|for (?:a |an )?(?:call|interview|meeting|coffee|lunch))\b)|have (?:a |an )?(?:call|interview|meeting)\b)/,
  /\b(?:i'd like to|i want to|let's|do you want to|would you like to|(?:available|free) to|invite me to) (?:meet|chat|talk|speak|interview (?:you|alexandre))(?:$| (?:with|if|after|before|in person|for a|for an)\b)/,
  /\b(?:invite me|invite you) to meet\b/,
  /\b(?:on (?:peut )?se (?:voit|voir|parle|parler|rencontre|rencontrer)|(?:peut-on|pourrait-on) se (?:voir|parler|rencontrer)|(?:nous|vous) rencontrer)$/,
];

// Match exact date components. A month followed only by a year is common
// in a CV. A bare day, a date paired with a time, or a proposed slot stays local.
const month = '(?:jan(?:uary|vier)?|feb(?:ruary)?|fevr?(?:ier)?|mar(?:ch|s)?|apr(?:il)?|avr(?:il)?|may|mai|jun(?:e)?|juin|jul(?:y)?|juil(?:let)?|aug(?:ust)?|aout|sep(?:t(?:ember|embre)?)?|oct(?:ober|obre)?|nov(?:ember|embre)?|dec(?:ember|embre)?)';
const day = '(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th|er)?';
const weekday = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)';
const shortDay = '(?:mon|tues?|wed|thu(?:rs?)?|fri|sat|sun|lun|mar|mer|jeu|ven|sam|dim)';
const date = `(?:${weekday}|\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{2,4}|${day}/${day}|${day} (?:of )?${month}|${month} ${day}|the \\d{1,2}(?:st|nd|rd|th))`;
const prospective = '(?:tomorrow|tonight|demain|ce soir|(?:next|this) week|la semaine prochaine|cette semaine)';
const relative = `(?:today|aujourd'hui|${prospective})`;
const period = '(?:morning|noon|afternoon|evening|lunch|matin|midi|apres-midi|soir)';
const hour = '(?:[01]?\\d|2[0-3])';
const clock = `${hour}(?::[0-5]\\d| ?h(?: ?[0-5]\\d|eures?)?| ?(?:am|pm))`;
const time = `(?:${clock}|${period}|(?:at|a|vers|after|before|apres|avant) ${hour})`;
const when = `(?:${date}|${relative}|${time})`;
const abbreviatedDate = new RegExp(`\\b${shortDay}\\.? (?=\\d{1,2} ${month}\\b)`, 'g');
const abbreviation = new RegExp(`\\b(${month}|${shortDay})\\.(?= \\d)`, 'g');
// A precise time is sensitive even inside a longer message. A broad
// period needs either a scheduling signal or a standalone slot proposal.
const dayPeriod = `(?:${date}|${relative}|${shortDay})[, ]+${period}`;
const periodReply = new RegExp(`^(?:(?:how about|what about|on|this|next|et|le|ce|plutot) )*${dayPeriod}(?:[, ]+(?:please|instead|plutot|ok))?$`);
const datedTime = new RegExp(`\\b(?:${date}|${relative}|${shortDay})[, ]+(?:${period}[, ]+)?(?:${clock}|(?:at|a|vers|after|before|apres|avant) (?:${clock}|${hour}))\\b`);
const slotReply = new RegExp(`^(?:(?:and|at|on|next|this|how about|what about|instead|try|et|a|plutot|vers|le|ce|cet) )*${when}(?:$|[, ]+(?:instead|please|with|for|utc|avec|plutot|prochain)\\b)`);
const proposal = new RegExp(`\\b${when}[, ]+(?:(?:would|could|will|does|ne|ca|cela|vous|te|me|be|is) ){0,3}(?:works?|suits?|ok|possible|good|ideal|perfect|fine|conviendrait|convient|irait|arrange|va)\\b`);

// Bind a scheduling expression to a nearby time. Generic modal verbs and
// numbers in another clause provide no evidence of an appointment.
const activity = "(?:meet|chat|talk|speak|dial|call|meeting|appointment|interview|calendar|slot|book(?:ed)?|blocked(?: time)?|schedule|confirm|can do|can make it|je peux|(?:can|could) (?:we|you) do|se voir|se voit|se parler|se parle|se rencontrer|rencontrons-nous|rappeler|appeler|ring|entretien|appel|creneau|rendez[- ]vous|rdv|reunion|disponibilite)";
const link = '(?:(?:me|you|us|him|her|it|up|for|on|at|from|this|next|until|after|before|between|de|du|le|a|ce|cet|en|pour|vers|des|apres|avant) ){0,4}';
const shortSlot = new RegExp(`\\b${activity}[, ]+${link}${shortDay}\\b`);
const scheduled = new RegExp(`\\b${activity}[, ]+${link}${when}\\b`);
// A time can qualify the act of talking, or be part of the subject.
// Accept an adjacent slot, a preposition introducing one, or a proposed
// future date after the topic. A time inside a longer noun phrase is weaker.
const discussion = /\b(?:can|could|may|shall|should) we (?:speak|chat|talk|discuss|meet) /;
const discussionSlot = new RegExp(`(?:^(?:(?:about )?(?:it|this|that|things) )?|\\b(?:on|at|around|after|before|in the) )${link}(?:${dayPeriod}|${when})(?=$|[, ]+(?:please|instead|if|for|with|to|about|utc|or|at|in)\\b)`);
const closingSlot = new RegExp(`(?<!\\bby )\\b(?:${dayPeriod}|${prospective}|${date}|${clock})(?:[, ]+(?:please|instead|utc))?$`);
const personalTime = new RegExp(`\\b(?:i|i'm|we|we're|je|j'ai|nous)\\b.*\\b(?:at|from|until|a|vers|jusqu'a) ${clock}\\b`);
const temporal = new RegExp(`\\b${when}\\b`);
const personalSlot = /(?:^|\b(?:i'm|i am|we're|we are|are you|is he|is she|i'll be|we'll be|(?:i|we) will be|(?:would|will|could) you be|serais-tu|seriez-vous|seras-tu|serez-vous|je suis|es-tu|etes-vous|tu es|vous etes|je serai|nous sommes) )(?:(?:only|not|also|still|already|pas|seulement|uniquement|aussi|encore|deja) ){0,3}(?:unavailable|available|busy|free|tied up|booked|out of office|ooo|(?:in)?dispos?(?:nibles?)?|libres?|occupees?|occupes?)\b/;
const meeting = /\b(?:meeting|interview|appointment|call|meet) with\b|\b(?:reunion|appel|rdv|rendez[- ]vous|entretien) avec\b/;
const datedPeriod = new RegExp(`\\b${dayPeriod}\\b`);
// Personal plans can give away a private engagement even without a clock time.
// Require a dated clause and a first-person activity with a personal object.
const personalPlan = /\b(?:(?:i(?:'m| am)|we(?:'re| are)) (?:seeing|visiting|meeting|taking)|(?:i|we)(?:'ll| will|(?:'m|'re| am| are) going to) (?:see|visit|meet|take)|(?:i|we) (?:see|visit)) (?:my|our) |(?:\bje (?:vois|rencontre|consulte|retrouve|vais voir)|\bnous (?:voyons|rencontrons|consultons|retrouvons)) (?:mon|ma|mes|notre|nos) /;
const meetingContext = /\b(?:meeting|appointment|call|meet|see you|free|busy|available|booked|reunion|appel|rdv|rendez[- ]vous|entretien|(?:te|vous|se) voir|disponible|libre|occupe)\b/;

export function privateInput(text) {
  if(typeof text !== 'string')return false;
  const value = text.normalize('NFKD').replace(/\p{M}|\p{Cf}/gu,'').replaceAll('’',"'")
    .toLowerCase().replace(/[^\S\n]+/g,' ').trim();
  if (disclosure.test(value) || contact.test(value) || calendarData.test(value) || personal.some(pattern=>pattern.test(value)))return true;
  return value.replace(abbreviatedDate,'').replace(abbreviation,'$1').split(/[.!?;\n]+/).some(part=>{
    const clause=part.trim();
    if(invitation.some(pattern=>pattern.test(clause)))return true;
    if(shortSlot.test(clause))return true;
    if(!temporal.test(clause))return false;
    if(personalPlan.test(clause))return true;
    const request=discussion.exec(clause);
    if(request){
      const subject=clause.slice(request.index+request[0].length);
      if(discussionSlot.test(subject)||closingSlot.test(subject))return true;
    }
    if(datedPeriod.test(clause)&&meetingContext.test(clause))return true;
    return personalSlot.test(clause) || meeting.test(clause) || personalTime.test(clause) || slotReply.test(clause) || periodReply.test(clause) || datedTime.test(clause) ||
      proposal.test(clause) || scheduled.test(clause);
  });
}
