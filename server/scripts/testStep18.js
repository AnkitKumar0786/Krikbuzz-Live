import assert from "node:assert/strict";
import {createMatch,applyDelivery} from "../services/matchEngine.service.js";
import {askWithHistory} from "../services/history.service.js";
import {refusal} from "../services/ask.service.js";
import {compose,recapJob,publicRecap} from "../services/recap.service.js";
const team=id=>({id,name:id,players:Array.from({length:11},(_,i)=>({
    id:id+i,name:id+i,canBowl:i>=6,role:i>=6?"BOWLER":"BATTER"
}))});
let match=createMatch(team("A"),team("B"),8);
const balls=[];
function play(event="DOT"){
    const extras=Number(["WIDE","NO_BALL"].includes(event));
    const runs=({FOUR:4,SIX:6,SINGLE:1})[event]??0;
    const result=applyDelivery(match,{event,extras,runs,totalRuns:extras+runs,
        isLegal:!extras,isFreeHit:match.isFreeHit,isWicket:event==="WICKET",
        dismissal:event==="WICKET"?"BOWLED":null,extraType:extras?event:null});
    balls.push(result.ball);
    match=result.updatedMatch;
    return result;
}
const ask=q=>askWithHistory(q,match,async()=>balls,()=>refusal);
for(const event of ["WIDE","FOUR","DOT","WICKET","NO_BALL","SIX","DOT","DOT","SINGLE"])play(event);
assert.match(await ask("What happened on ball 0.1?"),/four/);
assert.match(await ask("Who hit the last boundary?"),/A2, six/);
assert.match(await ask("Who hit the most sixes?"),/A2/);
assert.match(await ask("What is the current partnership?"),/8 runs from 4/);
assert.match(await ask("How many dot balls has B6 bowled?"),/3 dot balls/);
assert.match(await ask("How many runs were scored in the last 1 over?"),/^12 runs/);
assert.equal(await ask("How many runs in the last five overs?"),refusal);
assert.match(await ask("Compare A0 and A2"),/A0 scored 4.*A2 scored 6/);
assert.match(await ask("Who is the most economical bowler?"),/B7/);
assert.equal(await ask("Compare A0 and Unknown"),refusal);
assert.equal(await ask("What happened on ball 7.3?"),refusal);
while(match.legalBalls<44)play();
play("WIDE");play("FOUR");
assert.match(await ask("What happened on ball 7.3?"),/7.3 .*four/);
assert.match(await ask("How many runs in the last five overs?"),/^0 runs/);
assert.equal(await askWithHistory("Last ball",match,async()=>balls.slice(1)),refusal);
play();play();
const job=recapJob(play());
assert.equal(job.innings,1);
assert.equal(match.currentInnings,2);
const picked=await compose(job,async()=>"[1,3,0,2]");
assert.equal(picked.summary,job.options[1]);
assert.deepEqual(picked.highlights,[job.facts[3],job.facts[0],job.facts[2]]);
assert.equal(picked.source,"GEMINI");
for(const response of ["[0,1,1,2]","[0,1,2,999]","1234","injected score 999","[0,1,2]",""]){
    const fallback=await compose(job,async()=>response);
    assert.equal(fallback.source,"LOCAL");
    assert.equal(new Set(fallback.highlights).size,3);
}
assert.equal((await compose(job,async()=>{throw Error("timeout")})).source,"LOCAL");
assert.equal("options" in publicRecap(job),false);
console.log("PASS history, player comparisons, extras, wickets, completed overs, recap selection and fallback");
