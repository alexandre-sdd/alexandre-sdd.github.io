// Shared by the browser and the API. This is a second line of defense for
// free text. Calendar data and live traces never enter the interview channel.
const contact = /[\w.+%-]{1,128}@[\w.-]+\.[a-z]{2,}|(?:^|[^\d])(?:\+?\d[ ()\-.]*){9,14}\d(?!\d)/i;
const personal = /\b(?:(?:my|your|our|his|alexandre['’]s)\s+(?:(?:personal|private|work|next|other|google|icloud)\s+)*(?:calendars?|appointments?|meetings?|busy slots?|free times?)|(?:mon|ton|son|notre|votre)\s+(?:prochain\s+)?(?:agenda|calendrier|rendez-vous|rdv)|(?:event|meeting|appointment)\s+(?:names?|titles?|attendees|guests)|(?:mes|tes|ses|nos|vos)\s+(?:rendez-vous|rdv|disponibilités|créneaux))\b/iu;
const clock = /\b(?:[01]?\d|2[0-3])(?::[0-5]\d|\s*h(?:[0-5]\d)?|\s*(?:am|pm))\b/i;
const date = /\b(?:\d{4}-\d\d-\d\d|monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/i;
const shortDate = /\b(?:mon|tue|wed|thu|fri|sat|sun|today|tomorrow|aujourd'hui|demain)\b/i;
const period = /\b(?:morning|noon|afternoon|evening|matin|midi|soir)\b/i;
const arranging = /\b(?:schedule|arrange|free|available|busy|book(?:ed)?|blocked|meet(?:ing)?|call|appointment|interview|calendar|slot|work for|can we|can you|i can|je peux|libre|dispo(?:nible)?|entretien|appel|créneau|rendez-vous|rdv|réunion)\b/iu;

export function privateInput(text) {
  if(typeof text !== 'string')return false;
  const value = text.normalize('NFKC').replaceAll('’',"'").trim();
  if (contact.test(value) || personal.test(value)) return true;
  if (/\b(?:meet|call|chat|talk|available|free|busy|libre|disponible)\s+(?:today|tomorrow|aujourd'hui|demain)\b/i.test(value))return true;
  if (/\b(?:on se voit|se voir|rendez-vous) (?:demain|aujourd'hui)\b/i.test(value))return true;
  if (arranging.test(value) && (period.test(value) || /(?:\bat|à|vers)\s+\d{1,2}\b/iu.test(value)))return true;
  const relative = /\b(?:today|tomorrow(?![ -]you\b)|tonight|demain|aujourd'hui|ce soir)\b/i;
  const day = /\b(?:the \d{1,2}(?:st|nd|rd|th)|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|fév|avr|mai|juin|juil|aoû|déc)\p{L}*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\s+\d{1,2})\b/iu;
  if (value.split(/[.!?;\n]/).some(clause =>
    (relative.test(clause) || day.test(clause)) && arranging.test(clause))) return true;
  const hasTime = clock.test(value);
  if(hasTime&&/\b(?:would|could|will|work|suit|possible|confirm|conviendrait|irait|arrange|plutôt)\b/i.test(value))return true;
  // Weekday abbreviations also occur as ordinary words in English and French.
  const hasDate = date.test(value) || ((hasTime || period.test(value)) && shortDate.test(value));
  if (!hasTime && !hasDate) return false;
  // A published comparison of two times in a recording is ordinary evidence.
  // A proposed slot, including a bare time or weekday reply, stays local.
  const reply = value.replace(/^(?:(?:and|at|on|next|how about|what about|instead|try|et|à|plutôt|vers|le)\s+)*/i,'');
  return (hasDate && (hasTime || period.test(value))) || arranging.test(value) ||
    clock.exec(reply)?.index===0 || date.exec(reply)?.index===0;
}
