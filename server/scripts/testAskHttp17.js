import express from "express";
import assert from "node:assert/strict";
import {once} from "node:events";
import {ask} from "../controllers/community.controller.js";
import {createMatch,applyDelivery} from "../services/matchEngine.service.js";

const team=id=>({id,name:id,players:Array.from({length:11},(_,i)=>({
  id:id+i,name:id+i,canBowl:i>=6,role:i>=6?"BOWLER":"BATTER"
}))});
let match=createMatch(team("A"),team("B"),2);
const app=express();
app.use(express.json());
app.post("/api/matches/demo/ask",(req,res,next)=>{req.match=match;next()},ask);
const server=app.listen(0,"127.0.0.1");
await once(server,"listening");
try {
    const question="Who is bowling right now?";
    async function check(expected) {
        const response=await fetch("http://127.0.0.1:"+server.address().port+"/api/matches/demo/ask",{
            method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({question})
        });
        assert.equal(response.status,200);
        assert.deepEqual(await response.json(),{answer:expected});
    }
    await check("B6 is bowling over 1.");
    const dot={event:"DOT",runs:0,extras:0,totalRuns:0,isLegal:true,isFreeHit:false,isWicket:false,extraType:null,dismissal:null};
    for(let i=0;i<6;i++) match=applyDelivery(match,dot).updatedMatch;
    await check("B7 is bowling over 2.");
    for(let i=0;i<6;i++) match=applyDelivery(match,dot).updatedMatch;
    await check("A6 is bowling over 1.");
    console.log("PASS HTTP Ask with engine rotation and innings switch");
} finally {server.close()}
