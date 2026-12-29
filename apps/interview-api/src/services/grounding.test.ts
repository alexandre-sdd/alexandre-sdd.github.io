import test from "node:test";
import assert from "node:assert/strict";
import { measurementMismatch } from "./grounding.js";

const unused=async ():Promise<never>=>assert.fail("Unexpected translation check");
const mismatch=(source:string,claim:string)=>measurementMismatch(source,claim,"en",unused);

test("quantities belong to counted nouns, including small and repeated numbers",async()=>{
  const text="We monitored 6 solar panels and 9 inverters with 6 sensors.";
  assert.equal(await mismatch(text,"9 inverters and 6 sensors."),false);
  assert.equal(await mismatch(text,"6 panels."),false);
  for(const claim of ["8 panels.","6 inverters.","9 sensors.","6 solar installations."]){
    assert.equal(await mismatch(text,claim),true,claim);
  }
});

test("per-time rates cannot be substituted for totals or other time windows",async()=>{
  const source="The archive held 1.2M daily temperature readings.";
  assert.equal(await mismatch(source,"1,200,000 readings."),false);
  assert.equal(await mismatch(source,"1.2 million readings per day."),true);
  assert.equal(await mismatch(source,"1.2 million readings daily."),true);
  assert.equal(await mismatch("6 visits a week.","6 visits/day."),true);
  assert.equal(await mismatch("6 visits per week.","6 visits weekly."),false);
  assert.equal(await mismatch("6 visits per week.","6 visits."),true);
  assert.equal(await measurementMismatch(source,"1,2 million de relevés par jour.","fr",unused),true);
});

test("local translation requires evidence in both directions, without shared digits",async()=>{
  const source="We inspected 4 sensors.";
  const ok={entailment:.99,contradiction:0,neutral:.01};
  const calls:string[][]=[];
  assert.equal(await measurementMismatch(source,"4 capteurs.","fr",async(a,b)=>{
    calls.push([a,b]);
    return ok;
  }),false);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0],calls[1].reverse());
  assert.doesNotMatch(calls.flat().join(" "),/\d/);
  assert.equal(await measurementMismatch(source,"4 appareils.","fr",async(a)=>a.includes("sensors")?ok:undefined),true);
  assert.equal(await measurementMismatch(source,"4 capteurs.","fr",async()=>undefined),true);
});

test("scores, decimal units and supported differences retain their units",async()=>{
  assert.equal(await mismatch("From 28 km to 19 km.","9 km."),false);
  assert.equal(await mismatch("From 28 km to 19 km.","9 kg."),true);
  assert.equal(await mismatch("4.1 ms.","4.1 kg."),true);
  assert.equal(await mismatch("2/3.","2/4."),true);
  assert.equal(await mismatch("5%.","5 workers."),true);
});

test("currency symbols, speed and frequency qualifiers change the measurement",async()=>{
  assert.equal(await mismatch("The fee was $7.","The fee was €7."),true);
  assert.equal(await mismatch("The fee was $7.","The fee was 7 $."),false);
  assert.equal(await mismatch("12 km.","12 km/h."),true);
  assert.equal(await mismatch("12 km per hour.","12 km/h."),false);
  assert.equal(await mismatch("8 inspections.","8 daily inspections."),true);
});
