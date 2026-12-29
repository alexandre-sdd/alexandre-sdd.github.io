import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openBudget} from '../scripts/evaluation/journal.mjs';

test('reserve before sending, never refund an interruption, reject repeats and cap individuals and total',t=>{
  const dir=mkdtempSync(join(tmpdir(),'interview-budget-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  let budget=openBudget(dir);
  assert.throws(()=>budget.reserve(0,1));
  assert.equal(budget.reserve(1,1),1);
  budget=openBudget(dir);
  assert.throws(()=>budget.reserve(1,1));
  for(let id=1;id<=10;id++){
    for(let n=id===1?2:1;n<=15;n++)budget.reserve(id,n);
    assert.throws(()=>budget.reserve(id,16));
  }
  assert.equal(openBudget(dir).count(),150);
});
