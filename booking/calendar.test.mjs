import assert from 'node:assert/strict';
import test from 'node:test';
import {decideVisible,score,minutes,label} from './calendar.mjs';
test('convert noon, midnight, UTC afternoon',()=>{
 assert.equal(minutes('12:00 PM'),720);
 assert.equal(minutes('12:00 AM'),0);
 assert.equal(label('16:45'),'4:45 PM')
});
test('range boundaries and missing times',()=>{
 const slots=['11:45 AM','12:00 PM','12:15 PM','1:00 PM'];
 const c={from:'11:45',to:'12:15'};
 assert.equal(score(c,slots),'11:45 AM');
 assert.equal(score({...c,last:true},slots),'12:15 PM');
 assert.equal(decideVisible({from:'12:20',to:'12:40'},slots).action,'NONE');
 assert.equal(decideVisible({from:'13:30',to:'14:30'},slots).action,'DOWN');
 assert.equal(decideVisible({from:'09:30',to:'10:30'},slots).action,'UP');
 assert.equal(decideVisible(c,slots.slice().reverse()).action,'INVALID');
});
