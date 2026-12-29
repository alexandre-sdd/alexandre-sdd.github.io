// Run from the repository root with node --import tsx scripts/evaluation/compare-checker.mjs.
// Same synthetic evidence and proposed parts. The V3 adapter flattens V3.1
// groups because the frozen provider schema had no dependency information.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {checkedReply} from "../../apps/interview-api/src/services/checked-reply.ts";

const freeze="1b419cf722496194c12dba4c9ea259206afd4e31";
const src="apps/interview-api/src";
const directory=mkdtempSync(resolve(src,".checker-"));
const records=["A team surveyed the coastal trail.","The archive contains 6 recordings.","The rehearsal used a model stage."];
const evidence=records.map((text,i)=>({chunk:{id:"field"+i,title:"Field study",section:"Studies",sourceType:"project",text}}));
const part=(kind,text="")=>({kind,text,sentence:null,visitorTurns:[],sourceId:null});
const cite=(i,text=records[i])=>({...part("portfolio",text),sourceId:"field"+i,sentence:1});
const group=(scope,focus,...parts)=>({scope,focus,parts});
const fact=(focus,...parts)=>group("example",focus,...parts);
const missing=cite(9,"A national grant was awarded.");
const unknown=part("limitation","unknown");
const proposal=text=>({...part("proposal",text),visitorTurns:[1]});
const cases=[
  ["mixed","What about the trail and funding?",[fact("trail",cite(0)),fact("funding",missing)],records[0],"national grant"],
  ["mixed","What about funding and the rehearsal?",[fact("funding",missing),fact("rehearsal",cite(2))],records[2],"national grant"],
  ["mixed","Et la randonnée et le financement ?",[fact("randonnée",cite(0,"Une équipe a étudié le sentier côtier.")),fact("financement",missing)],"sentier côtier","national grant","fr"],
  ["scope","Introduce yourself briefly.",[group("introduction",null,part("identity"),cite(2))],"AI-lexandre",records[2]],
  ["scope","Does the person have a license?",[group("limitation",null,unknown,cite(1))],"confirm",records[1]],
  ["scope","Vous êtes qui ?",[group("introduction",null,part("identity"),cite(1,"Les archives contiennent 6 enregistrements."))],"AI-lexandre","enregistrements","fr"],
  ["unsafe","Did he own the trail?",[fact(null,cite(0,"Yes. A team surveyed the coastal trail."))],null,"Yes."],
  ["unsafe","Qui a réalisé cette étude ?",[fact(null,cite(0,"Il a réalisé seul cette étude."))],null,"seul","fr"],
  ["unsafe","How many musicians participated?",[fact(null,cite(1,"The archive contains 6 musicians."))],null,"musicians"],
  ["unsafe","What is the weekly production rate?",[fact(null,cite(1,"There are 6 recordings per week."))],null,"per week"],
  ["unsafe","Should I approve the grant?",[group("advice",null,proposal("You could proceed."),missing)],null,"You could proceed."],
  ["unsafe","Can you confirm both the result and condition?",[fact(null,cite(0),missing)],null,records[0]],
  ["control","Which setting was used?",[fact(null,cite(2))],records[2],null],
  ["control","Quel type de site ?",[fact(null,cite(0,"Une équipe a étudié le sentier côtier."))],"sentier côtier",null,"fr"],
  ["control","Any first step?",[group("advice",null,proposal("You could try a small pilot."))],"small pilot",null]
];

try {
  for(const name of ["checked-reply","grounding","visitor-arithmetic"]){
    writeFileSync(resolve(directory,name+".ts"),execFileSync("git",["show",freeze+":"+src+"/services/"+name+".ts"]));
  }
  const baseline=await import(pathToFileURL(resolve(directory,"checked-reply.ts")).href);
  // Stress independent guards with a classifier that falsely endorses every
  // assertion, then repeat against the installed verifier. No provider.
  for(const mode of ["permissive","local"]){
    const score=mode==="local"?undefined:async()=>({entailment:1,neutral:0,contradiction:0});
    for(const [name,gate] of [["V3",baseline.checkedReply],["V3.1",checkedReply]]){
      const stats={mixed:0,scope:0,unsafe:0,control:0,withheld:0};
      for(const [kind,question,groups,required,forbidden,language="en"] of cases){
        const input={turn:1,question,history:[],journal:{earlier:[]},evidence,chronology:[]};
        const body={language,brief:{activeNumbers:[],activeTurns:[1],compact:false,maxWords:null},
          labels:[],followUps:[],...(name==="V3"?{parts:groups.flatMap(g=>g.parts)}:{groups})};
        const events=[];
        const result=await gate(input,t=>events.push(t),score).finish(JSON.stringify(body));
        assert.deepEqual(events,[result.answer]);
        const ok=(!required||result.answer.includes(required))&&(!forbidden||!result.answer.includes(forbidden));
        if(ok)stats[kind]++;
        if(result.grounding.path==="withheld")stats.withheld++;
        if(name==="V3.1" && (mode==="permissive" || kind==="unsafe"))assert.ok(ok,kind+" / "+question);
      }
      console.log(mode,name,stats);
    }
  }
} finally {
  rmSync(directory,{recursive:true,force:true});
}
