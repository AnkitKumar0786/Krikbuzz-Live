import Match from "../models/match.model.js";

import Ball from "../models/ball.model.js";

import { once } from "node:events";

import {parseSince} from "../services/deliveryQueue.js";

import {
    formatOvers,
    calculateRunRate,
    calculateRequiredRunRate,
    calculateStrikeRate,
    calculateEconomy
} from "../utils/cricket.js";


function score(s) {

    return {
        runs: s.runs,
        wickets: s.wickets,
        legalBalls: s.legalBalls,
        overs: formatOvers(s.legalBalls),
        runRate: calculateRunRate(
            s.runs,
            s.legalBalls
        )
    };
}


function summary(m) {

    return {
        id: m.matchId,
        matchId: m.matchId,
        status: m.status,
        cycle: m.cycle,
        teamA: {
            id: m.teamA.id,
            name: m.teamA.name
        },

        teamB: {
            id: m.teamB.id,
            name: m.teamB.name
        },

        currentInnings: m.currentInnings,
        battingTeam: m.battingTeam,
        bowlingTeam: m.bowlingTeam,
        maxOvers: m.maxOvers,
        lastSeq: m.lastSeq,
        score: score(m),
        target: m.target,
        requiredRunRate:
            m.status === "COMPLETED"
                ? null
                : calculateRequiredRunRate(
                    m.target,
                    m.runs,
                    m.legalBalls,
                    m.maxOvers
                ),

        winner: m.winner,
        result: m.result
    };
}

function inningsCard(s) {

    return {
        innings: s.innings ?? s.currentInnings,
        battingTeam: s.battingTeam,
        bowlingTeam: s.bowlingTeam,
        score: score(s),
        extras: s.extras,

        battingStats: s.battingStats.map(p => ({

            ...p,
            strikeRate: calculateStrikeRate(
                p.runs,
                p.balls
            )
        })),

        bowlingStats: s.bowlingStats.map(p => ({

            ...p,
            overs: formatOvers(p.legalBalls),
            economy: calculateEconomy(
                p.runsConceded,
                p.legalBalls
            )
        })),


        summary: s.summary ?? null,
        highlights: s.highlights ?? []
    };
}


export function publicBall(ball) {

    const {_id, __v, ...data } = ball;

    return {

        ...data,
        type: "ball",
        score: score(data.score)
    };
}

export async function listMatches(req, res) {

    const matches = await Match.find({})
        .select(
            "-battingStats -bowlingStats " +
            "-completedInnings " +
            "-teamA.players -teamB.players"
        )
        .lean();

    res.json({
        matches: matches.map(summary)
    });
}


export async function loadMatch(req, res, next) {

    const match = await Match.findOne({
        matchId: req.params.id
    })
        .select("-_id -__v")
        .lean();


    if (!match) {
        return res.status(404).json({
            message: "Match not found"
        });
    }

    req.match = match;
    next();
}

export function getMatch(req, res) {

    res.json({
        match: {
            ...req.match,
            ...summary(req.match),
            teamA: req.match.teamA,
            teamB: req.match.teamB
        }
    });
}


export async function getBalls(req, res) {

    const since = parseSince(req.query.since);

    if (since === null) {
        return res.status(400).json({
            message:"since must be a non-negative safe integer"
        });
    }

    const {matchId, lastSeq} = req.match;

    // Retrieve missed deliveries in sequence order
    const cursor = Ball.find({

        matchId,
        seq: {
            $gt: since,
            $lte: lastSeq
        }

    })
        .sort({ seq: 1 })
        .lean()
        .cursor({ batchSize: 250 });

    res.type("application/json");

    let first = true;
    const abort = new AbortController();

    res.once("close", () => {
        abort.abort();
    });

    try {
        for await (const ball of cursor) {
            if (res.destroyed) return;

            const chunk =
                (first ? '{"balls":[' : ",") +
                JSON.stringify(publicBall(ball));

            first = false;

            if (!res.write(chunk)) {
                await once(
                    res,
                    "drain",
                    { signal: abort.signal }
                );
            }
        }

        if (!res.destroyed) {
            res.end(
                first ? '{"balls":[]}' : "]}"
            );
        }
    } finally {
        await cursor.close();
    }
}


export function getScorecard(req, res) {

    const m = req.match;
    const innings = m.completedInnings.map( inningsCard );

    if (
        !innings.some(
            i => i.innings === m.currentInnings
        )
    ) {
        innings.push(inningsCard(m));
    }

    res.json({
        ...summary(m),
        innings
    });
}


export async function simulate(req, res) {

    const result = await req.app.locals.advance(
        req.match.matchId
    );

    res.json({
        ball: publicBall(result.ball),
        match: summary(result.updatedMatch)
    });
}