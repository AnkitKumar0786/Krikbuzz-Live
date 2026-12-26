import assert from "node:assert/strict";
import { createMatch, applyDelivery, restartMatch } from "../services/matchEngine.service.js";

// Small fixtures make the tests independent of the real players' names.
function team(id) {
    const players = Array.from({ length: 11 }, (_, i) => ({
        id: id + i, name: id + i, canBowl: i >= 6,
        role: i >= 6 ? "BOWLER" : "BATTER"
    }));
    return { id, name: id, players };
}
const fresh = (overs = 20) => createMatch(team("A"), team("B"), overs);
let m;
function play(event = "DOT") {
    const runs = ({ SINGLE: 1, FOUR: 4, SIX: 6 })[event] ?? 0;
    const extras = Number(event === "WIDE" || event === "NO_BALL");
    const r = applyDelivery(m, {
        event, runs, extras, totalRuns: runs + extras, isLegal: !extras,
        extraType: extras ? event : null, isFreeHit: m.isFreeHit,
        isWicket: event === "WICKET", dismissal: event === "WICKET" ? "BOWLED" : null
    });
    m = r.updatedMatch;
    return r;
}
function repeat(n, event) {
    let last;
    for (let i = 0; i < n; i++) last = play(event);
    return last;
}

m = fresh();
const original = m;
play("FOUR");
assert.equal(original.battingStats[0].runs, 0);
assert.equal(m.battingStats[0].fours, 1);
play("NO_BALL");
play("WIDE");
assert.equal(m.isFreeHit, true);
assert.equal(m.legalBalls, 1);
assert.equal(m.battingStats[0].balls, 2);
assert.throws(() => play("WICKET"), /free-hit/);
play("SIX");
assert.equal(m.isFreeHit, false);
repeat(3);
const single = play("SINGLE");
assert.equal(single.overRuns, 13);
assert.equal(single.ball.deliveryInOver, 8);
assert.equal(m.strikerId, "A0");
assert.equal(m.currentOverRuns, 0);
assert.notEqual(m.currentBowlerId, m.previousBowlerId);

m = fresh();
repeat(5);
const wicket = play("WICKET");
assert.equal(wicket.ball.batsmanId, "A0");
assert.equal(m.strikerId, "A1");
assert.equal(m.nonStrikerId, "A2");
assert.equal(m.bowlingStats[0].maidens, 1);
assert.equal(m.bowlingStats[0].wickets, 1);
repeat(9, "WICKET");
assert.equal(m.completedInnings[0].wickets, 10);
assert.equal(m.currentInnings, 2);

m = fresh(1);
play("FOUR");
const end = repeat(5);
assert.equal(end.ball.score.runs, 4);
assert.equal(end.ball.innings, 1);
assert.equal(m.runs, 0);
assert.equal(m.target, 5);
play("FOUR");
const win = play("WIDE");
assert.equal(win.matchCompleted, true);
assert.equal(win.overCompleted, false);
assert.equal(m.winner, "B");
assert.equal(m.legalBalls, 1);
assert.throws(() => play(), /live innings/);
m = restartMatch(m);
assert.equal(m.cycle, 2);
assert.equal(play().ball.seq, 9);

m = fresh(1);
repeat(12);
assert.equal(m.result, "Match tied");

m = fresh();
play("SIX");
repeat(119);
assert.ok(m.completedInnings[0].bowlingStats.every(b => b.legalBalls === 24));
repeat(120);
assert.equal(m.winner, "A");
assert.equal(m.lastSeq, 240);
console.log("All match engine tests passed");
