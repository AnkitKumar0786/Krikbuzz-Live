import assert from "node:assert/strict";

import Match from "../models/match.model.js";
import Ball from "../models/ball.model.js";

import {
    india,
    australia
} from "../data/teams.js";


const testModels = async () => {

    try {

        // Create initial batting statistics
        const battingStats = india.players.map(
            (player, index) => ({
                playerId: player.id,
                name: player.name,
                hasBatted: index < 2
            })
        );


        // Create initial bowling statistics
        const bowlingStats = australia.players
            .filter((player) => player.canBowl)
            .map((player) => ({
                playerId: player.id,
                name: player.name
            }));


        // Create a match document
        const match = new Match({
            matchId: "demo",

            teamA: india,
            teamB: australia,

            battingTeam: india.id,
            bowlingTeam: australia.id,

            strikerId: india.players[0].id,
            nonStrikerId: india.players[1].id,

            currentBowlerId: "AUS_09",

            battingStats,
            bowlingStats
        });


        // Validate match document
        await match.validate();

        assert.equal(match.runs, 0);
        assert.equal(match.wickets, 0);
        assert.equal(match.legalBalls, 0);
        assert.equal(match.lastSeq, 0);
        assert.equal(match.cycle, 1);
        assert.equal(match.currentInnings, 1);
        assert.equal(match.battingStats.length, 11);

        console.log("Match model validation successful");

        console.log({
            matchId: match.matchId,
            runs: match.runs,
            wickets: match.wickets,
            legalBalls: match.legalBalls,
            cycle: match.cycle,
            status: match.status,
            strikerId: match.strikerId
        });


        // Create a sample ball document
        const ball = new Ball({
            matchId: "demo",
            cycle: 1,
            seq: 1,

            innings: 1,
            over: 1,
            deliveryInOver: 1,

            battingTeam: "IND",
            bowlingTeam: "AUS",

            batsmanId: "IND_01",
            batsman: "Rohit Sharma",

            bowlerId: "AUS_09",
            bowler: "Mitchell Starc",

            event: "FOUR",

            runs: 4,
            extras: 0,
            totalRuns: 4,

            isLegal: true,
            isWicket: false,

            score: {
                runs: 4,
                wickets: 0,
                legalBalls: 1
            }
        });


        // Validate ball document
        await ball.validate();

        assert.equal(ball.seq, 1);
        assert.equal(ball.totalRuns, 4);
        assert.equal(ball.score.runs, 4);
        assert.equal(ball.commentaryStatus, "PENDING");

        console.log("Ball model validation successful");

        console.log({
            seq: ball.seq,
            event: ball.event,
            runs: ball.runs,
            score: ball.score,
            commentaryStatus: ball.commentaryStatus
        });


        // Test invalid event
        ball.event = "INVALID_EVENT";

        await assert.rejects(
            () => ball.validate(),
            { name: "ValidationError" }
        );

        console.log("Invalid delivery correctly rejected");


        // Test invalid team size
        match.teamA.players.pop();

        await assert.rejects(
            () => match.validate(),
            { name: "ValidationError" }
        );

        console.log("Invalid team size correctly rejected");


        console.log("All model tests passed");

    } catch (error) {

        console.error("Test failed:", error.message);

        process.exitCode = 1;
    }
};


testModels();