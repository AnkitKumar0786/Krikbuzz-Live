import assert from "node:assert/strict";
import {answerMatch, refusal} from "../services/ask.service.js";
const match = {
    status:"LIVE", currentInnings:1, maxOvers:20, legalBalls:5, runs:8, wickets:0, extras:1,
    teamA:{id:"IND",name:"India"}, teamB:{id:"AUS",name:"Australia"},
    battingTeam:"IND", bowlingTeam:"AUS", currentOverRuns:8,
    currentBowlerId:"b", strikerId:"s", nonStrikerId:"n", completedInnings:[],
    battingStats:[{playerId:"s",name:"Rohit",runs:6,balls:3,hasBatted:true},
                  {playerId:"n",name:"Gill",runs:1,balls:2,hasBatted:true}],
    bowlingStats:[{playerId:"a",name:"Cummins",runsConceded:0,wickets:0},
                  {playerId:"b",name:"Starc",runsConceded:8,wickets:0}]
};
let calls=0;
const ask=(question,changes={})=>answerMatch(question,{...match,...changes},async()=>{calls++;return "score"});
for(const question of ["Who is bowling right now?", "Who’s bowling?", "current bowler","Who is currently bowling this over?"])
    assert.equal(await ask(question),"Starc is bowling over 1.");
assert.equal(await ask("Who is bowling now?",{currentBowlerId:"a",legalBalls:6}),"Cummins is bowling over 2.");
assert.equal(await ask("Who is bowling?",{status:"COMPLETED"}),refusal);
assert.equal(await ask("Who is bowling?",{currentBowlerId:"other"}),refusal);
assert.equal(await ask("Who is on strike?"),"Rohit is on strike.");
assert.match(await ask("Who is the non-striker?"),/Gill/);
assert.match(await ask("How many runs this over?"),/^8 runs/);
assert.match(await ask("Who is the top scorer?"),/6 by Rohit/);
assert.match(await ask("How many balls are left?"),/^115 /);
assert.match(await ask("How many runs are needed?",{target:21,currentInnings:2}),/13 runs from 115 balls/);
assert.equal(await ask("Who will win?"),refusal);
assert.equal(calls,0);
assert.equal(await answerMatch("Tell me about the bowler",match,async()=>"invented 900"),refusal);
console.log("PASS active players, over change, chase, missing data and unsupported answers");
