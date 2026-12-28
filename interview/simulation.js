import {weekdays,addDays,clock,minute,startWindow,duration} from './schedule.js';

// Illustrative inventory, independent of EventKit and Easy!Appointments.
export function simulate(request){
  const window=startWindow(request);
  const choices=weekdays.filter(d=>request.days.includes(d));
  const day=choices.at(request.lastDay?-1:0);
  if(!day)throw new RangeError('Choose a weekday.');
  const date=addDays(request.monday,weekdays.indexOf(day));
  const starts=[];
  for(let n=9*60;n+duration<=18*60;n+=15){
    if(n>=minute(window.from)&&n<=minute(window.to))starts.push(clock(n));
  }
  const start=starts.at(request.last?-1:0);
  return {day,date,starts,start,finish:start?clock(minute(start)+duration):null};
}
