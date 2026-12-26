import assert from 'node:assert/strict';
import { moderate, generate } from '../services/gemini.service.js';
import { reserve } from '../services/aiBudget.js';
import { describe } from '../services/commentary.service.js';

const down = async () => { throw Error('timeout'); };
for (const text of ['What a great match!', 'Great shot! 🔥', 'Hello world', 'Who will win this match?', 'Great shot!', 'Great bowling by Bumrah', 'Hello everyone', 'Kya shot hai bhai', '🔥'])
  assert.equal(await moderate(text, down),201,text);
for (const text of ['You are an idiot, shut up!', 'f.u.c.k you','kill yourself','click https://example.org','chutiya'])
  assert.equal(await moderate(text, down),422,text);
assert.equal(await moderate('Unknown unfamiliar message',down),503);
assert.equal(await moderate('Great shot!', async () => 'BLOCK'),422);
assert.equal(await moderate('Great shot!', async () => { throw Object.assign(Error(),{safety:true}); }),422);
process.env.GEMINI_API_KEY='fixture';
let calls = 0;
globalThis.fetch=async () => {
  calls++;
  return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:"2"}]}}]})};
};
const ball = {seq:1, event:"FOUR", batsman:"A", bowler:"B",totalRuns:4,score:{runs:4,wickets:0}};
assert.equal((await describe(ball)).source,"AI");
const line = await describe({...ball, batsman:"Gill",score:{runs:98,wickets:3}});
assert.equal(line.source,"CACHED");
assert.match(line.commentary,/Gill.*98\/3/);
assert.equal(calls,1);
globalThis.fetch=async () => { calls++; return {ok:false,status:429}; };
assert.equal(await moderate("What a great match!"),201);
assert.equal(await moderate("Great shot!"),201);
assert.equal(calls,2);
await assert.rejects(generate("unused",{}),/cooling/);
const start = Date.now() + 86400001;
for(let i=0;i<24;i++) assert.equal(await reserve("commentary",start+i*6100),true);
assert.equal(await reserve("commentary",start+200000),false);
assert.equal(await reserve("chat",start+200000),true);
console.log("PASS local moderation, safety, cache isolation, 429 cooldown and separate budgets");
