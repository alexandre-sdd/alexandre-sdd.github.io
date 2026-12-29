import test from "node:test";
import assert from "node:assert/strict";
import {quantities,expandAmounts} from "./visitor-arithmetic.js";

test("grouping, sign and identifiers cannot silently change the available operands",()=>{
  const numbers=quantities(new Map([[1,"P-401, batch 1,234,567 at −25°C."],[2,"1 200,50 euros. 1,125 euros."]]));
  assert.deepEqual([...numbers.values()].map(q=>q.value),[1234567,-25,1200.5]);
});

test("a numeric placeholder cannot change sign or join adjacent digits",()=>{
  const expand=(text:string)=>expandAmounts(text,new Map([["t1n1",50]]),[{result:"25",equation:"50 / 2 = 25"}],false);
  assert.equal(expand("Allow {{r1}} units."),"Allow 25 units.");
  for(const invalid of ["-{{r1}}","− {{r1}}","{{r1}}{{t1n1}}","{{r1}}.{{r1}}","{{t2n1}}","{{r1}}0","{{r1}}e3"]){
    assert.equal(expand(invalid),undefined,invalid);
  }
});
