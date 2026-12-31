import test from 'node:test';
import assert from 'node:assert/strict';
import {demoReply,namedDemo,offered,onlyWantsDemo,openable,wantsDemo} from '../interview/demos.js';
import {dispatchInterview} from '../interview/v36/interview-context.js';

const [TY,CO,ZE]=openable.map(d=>d.id);
const talk=(questions,past=[])=>{
  const messages=[...past], given=[];
  for(const q of questions){
    const r=dispatchInterview(q,messages);
    assert.equal(r?.artifact,'demos',q);
    given.push(r.demos);messages.push({role:'user',content:q},r);
  }
  return {given,messages};
};

test('the reported conversation offers each demo in turn, then says that is all',()=>{
  const past=[{role:'user',content:'What did you do with hospital data?'},{role:'assistant',content:'I built a prototype at Columbia.'}];
  const {given,messages}=talk(['Can i try one of your projects?','another demo?','The demo of another project ?','another one?'],past);
  assert.deepEqual(given,[[TY],[CO],[ZE],[TY,CO,ZE]]);
  assert.match(messages.at(-1).content,/all of them/);
  assert.doesNotMatch(messages.map(m=>m.content).slice(2).join(' '),/hospital|CRAFToDEX|AI-lexandre/);
});

test('the same holds in French, and the reply is in French',()=>{
  const {given,messages}=talk(['Je peux essayer un de tes projets ?','Une autre démo ?','La démo d’un autre projet ?','une autre ?']);
  assert.deepEqual(given,[[TY],[CO],[ZE],[TY,CO,ZE]]);
  for(const m of messages.filter(m=>m.role==='assistant')){assert.equal(m.language,'fr');assert.doesNotMatch(m.content,/\b(?:you|is a)\b(?! est)/);}
});

test('variants are recognised, a plural request lists all three',()=>{
  for(const q of ['Try a demo','any demos?','What can I try?','Which of your projects can I try?','Is there anything I can try?','Do you have something I can test?','show me a demo','Got any other demos I can try?','Can I play with something you built?','Vous avez une démo ?','Qu’est-ce que je peux essayer ?','Il y a quelque chose à tester ?','Montrez-moi une démo'])
    assert.equal(dispatchInterview(q)?.artifact,'demos',q);
  assert.deepEqual(demoReply('Which of your projects can I try?').demos,[TY,CO,ZE]);
});

test('a demo asked for by name is that demo',()=>{
  for(const [q,id] of [['Can I try Zeit?',ZE],['Can I try Tomorrow You?',TY],['Je peux essayer Zeit ?',ZE],['La démo de Condorchito ?',CO]])assert.equal(namedDemo(q)?.id,id,q);
  for(const q of ['Zeit','Tell me about Zeit','How did you test Zeit?','Condorchito: how did you measure it?'])assert.equal(namedDemo(q),undefined,q);
});

test('a second question beside the request goes to the interview',()=>{
  for(const q of ['Can I try one of your projects, and which one used voice AI?','What did you do at Tiffany? And do you have a demo?','Tu as une démo ? Et quel projet utilise la voix ?']){
    assert.equal(wantsDemo(q),true,q);assert.equal(onlyWantsDemo(q),false,q);assert.equal(dispatchInterview(q),null,q);
  }
});

test('trying something else is not a request for a demo',()=>{
  for(const q of ['Can I try an example question?','Give me a demo of how you would solve a churn problem','Can I use your approach at my company?','I want to try something new in my career','What did you learn from the booking demo?','Would you try a different model?','How did you demo CRAFToDEX to finance?','Which project are you most proud of?','another project?','another one?','Can I test my idea on you?','Comment as-tu testé tes projets ?','Je peux poser une question ?']){
    assert.equal(wantsDemo(q),false,q);assert.notEqual(dispatchInterview(q)?.artifact,'demos',q);
  }
});

test('offers are read from the replies, not from any mention of a project',()=>{
  assert.equal(offered([{role:'user',content:'Which project used voice?'},{role:'assistant',content:'Tomorrow You did.'}]).size,0);
  assert.deepEqual([...offered([{role:'user',content:'Can I try a demo?'},{role:'assistant',content:'Try Tomorrow You.'}])],[TY]);
});
