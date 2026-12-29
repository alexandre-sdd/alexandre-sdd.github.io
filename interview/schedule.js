// Inputs are wall times in UTC. Only the boundary adapters convert a finish
// time to the inclusive start window understood by the existing Holo runner.
export const duration = 30;
export const weekdays = ['Monday','Tuesday','Wednesday','Thursday','Friday'];
export const addDays = (date, n) => new Date(Date.parse(date+'T00:00Z')+n*86400000).toISOString().slice(0,10);
export const formatDate = (date,options) => new Date(date+'T00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',...options});
export const clock = n => [Math.floor(n/60),n%60].map(i=>String(i).padStart(2,'0')).join(':');
export function minute(time){
  if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return NaN;
  return Number(time.slice(0,2))*60+Number(time.slice(3));
}
export function timeError({from,to,exact=false}){
  if(!Number.isFinite(minute(from))||!Number.isFinite(minute(to)))return 'Enter a valid time in UTC.';
  if(exact)return from===to?'':'Choose one exact start.';
  if(minute(to)-minute(from)<duration)return 'Allow at least 30 minutes or choose an exact start.';
  return '';
}
export function startWindow(request){
  const error=timeError(request);
  if(error)throw new RangeError(error);
  const {exact,...rest}=request;
  return {...rest,to:exact?request.from:clock(minute(request.to)-duration)};
}
export function weeksAhead(today=new Date()){
  const date=today.toISOString().slice(0,10);
  return Array.from({length:8},(_,i)=>addDays(date,7*(i+1)-(today.getUTCDay()+6)%7));
}
