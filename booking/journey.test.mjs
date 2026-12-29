import test from 'node:test';
import assert from 'node:assert/strict';
import {week,requested,fieldMap,validPoint,values} from './journey.mjs';
import {input} from './journey-api.mjs';

test('UTC week crosses year, independent of weekday input order',()=>{
 const c={monday:'2026-12-28',days:['Friday','Tuesday']};
 assert.equal(week(c.monday).at(-1).date,'2027-01-03');
 assert.equal(requested(c),'2026-12-29');
 assert.equal(requested({...c,lastDay:true}),'2027-01-01');
 for(const d of ['2026-12-29','2026-02-30','xxx'])assert.throws(()=>week(d));
});
test('synthetic identity must match all fields',()=>{
 const v=values({first:'Alex',family:'Doe'},'abcdef12-0000-0000-0000-000000000123');
 const raw={'First Name':v.first,'Last Name':v.last,Email:v.email,'Phone Number':v.phone,Notes:v.notes};
 assert.deepEqual(fieldMap(raw,v),v);
 for(const changed of [{Notes:undefined},{Email:'other'},{submit:'yes'}])assert.equal(fieldMap({...raw,...changed},v),null);
});
test('reject offscreen and ambiguous coordinates',()=>{
 assert.ok(validPoint([0,999]));
 for(const p of [[0,1000],[-1,0],[1.5,2],null,[1,2,3]])assert.ok(!validPoint(p));
});
test('only future display weeks, synthetic profiles and valid intervals',()=>{
 const now=new Date();
 const monday=new Date(+now+(7-(now.getUTCDay()+6)%7)*86400000).toISOString().slice(0,10);
 const c={monday,days:['Friday'],lastDay:true,from:'10:00',to:'10:30',last:false,profile:0};
 assert.ok(input.safeParse(c).success);
 for(const x of [{days:['Sunday']},{days:[]},{days:['Friday','Friday']},{monday:'2020-01-06'},{email:'someone'},{profile:4},{from:'24:00'},{to:'09:00'},{confirm:true}])assert.ok(!input.safeParse({...c,...x}).success);
});
