import { isInningsComplete } from "../utils/cricket.js";

function startInnings(
    match,
    batting,
    bowling,
    innings,
    target
) {

    // Initialize batting statistics
    const battingStats = batting.players.map(
        (p, index) => ({
            playerId: p.id,
            name: p.name,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            isOut: false,
            dismissal: null,
            hasBatted: index < 2
        })
    );


    // Initialize bowling statistics
    const bowlingStats = bowling.players
        .filter(p => p.canBowl)
        .map(p => ({
            playerId: p.id,
            name: p.name,
            legalBalls: 0,
            runsConceded: 0,
            wickets: 0,
            wides: 0,
            noBalls: 0,
            maidens: 0
        }));


    // Initialize innings state
    Object.assign(match, {

        currentInnings: innings,
        target: target,
        status: "LIVE",

        battingTeam: batting.id,
        bowlingTeam: bowling.id,

        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: 0,

        currentOverRuns: 0,
        currentOverDeliveries: 0,

        strikerId: battingStats[0].playerId,
        nonStrikerId: battingStats[1].playerId,

        nextBatterIndex: 2,

        currentBowlerId: bowlingStats[0].playerId,
        previousBowlerId: null,

        isFreeHit: false,

        battingStats,
        bowlingStats
    });
}

export function createMatch(
    teamA,
    teamB,
    maxOvers = 20,
    matchId = "demo"
) {

    if (
        !Number.isInteger(maxOvers) ||
        maxOvers < 1 ||
        maxOvers > 20
    ) {
        throw new Error("Expected 1 to 20 overs");
    }


    // Check unique player IDs
    const ids = new Set(
        [...teamA.players, ...teamB.players]
            .map(p => p.id)
    );


    if (teamA.id === teamB.id || ids.size !== 22) {
        throw new Error("Use distinct team and player IDs");
    }


    // Validate teams
    for (const team of [teamA, teamB]) {

        if (
            team.players.length !== 11 ||
            team.players.filter(p => p.canBowl).length
                < Math.min(5, maxOvers)
        ) {
            throw new Error(
                "Check playing XI and eligible bowlers"
            );
        }
    }


    // Initial match state
    const match = {

        matchId,
        cycle: 1,
        lastSeq: 0,

        maxOvers,

        teamA,
        teamB,

        completedInnings: [],

        winner: null,
        result: null
    };


    startInnings(match, teamA, teamB, 1, null);


    return structuredClone(match);
}

function swapStrike(match) {

    [match.strikerId, match.nonStrikerId] = [
        match.nonStrikerId,
        match.strikerId
    ];
}

function finishInnings(m) {

    // Preserve the completed innings
    m.completedInnings.push({

        innings: m.currentInnings,

        battingTeam: m.battingTeam,

        bowlingTeam: m.bowlingTeam,

        runs: m.runs,

        wickets: m.wickets,

        legalBalls: m.legalBalls,

        extras: m.extras,

        battingStats: structuredClone(m.battingStats),

        bowlingStats: structuredClone(m.bowlingStats),

        summary: null,

        highlights: []
    });


    // First innings completed
    if (m.currentInnings === 1) {

        startInnings(
            m,
            m.teamB,
            m.teamA,
            2,
            m.runs + 1
        );

        return;
    }


    // Second innings completed
    m.status = "COMPLETED";


    // Chasing team wins
    if (m.runs >= m.target) {

        m.winner = m.battingTeam;

        m.result =
            m.winner +
            " won by " +
            (10 - m.wickets) +
            " wicket(s)";
    }


    // Match tied
    else if (m.runs === m.target - 1) {

        m.winner = null;

        m.result = "Match tied";
    }


    // Defending team wins
    else {

        m.winner = m.bowlingTeam;

        m.result =
            m.winner +
            " won by " +
            (m.target - 1 - m.runs) +
            " run(s)";
    }
}

export function applyDelivery(previous, d) {

    // Check match state
    if(previous.status !== "LIVE" || isInningsComplete(previous)) {
        throw new Error("No live innings");
    }

    // Validate free-hit outcome
    if (previous.isFreeHit !== d.isFreeHit || (d.isFreeHit && d.isWicket)) {
        throw new Error("Invalid free-hit outcome");
    }


    // Deep copy current state
    const m = structuredClone(previous);

    // Find current batter
    const batter = m.battingStats.find(
        p => p.playerId === m.strikerId
    );


    // Find current bowler
    const bowler = m.bowlingStats.find(
        p => p.playerId === m.currentBowlerId
    );


    if (!batter || !bowler || batter.isOut) {
        throw new Error("Invalid active players");
    }


    // Create ball information before changing strike

    const ball = {

        matchId: m.matchId,

        cycle: m.cycle,

        seq: m.lastSeq + 1,

        innings: m.currentInnings,

        over: Math.floor(m.legalBalls / 6) + 1,

        deliveryInOver: m.currentOverDeliveries + 1,

        battingTeam: m.battingTeam,

        bowlingTeam: m.bowlingTeam,

        batsmanId: batter.playerId,

        batsman: batter.name,

        bowlerId: bowler.playerId,

        bowler: bowler.name,

        ...d,

        commentary: null,

        commentaryStatus: "PENDING"
    };


    // Update match statistics

    m.lastSeq = ball.seq;

    m.currentOverDeliveries++;

    m.currentOverRuns += d.totalRuns;

    m.runs += d.totalRuns;

    m.extras += d.extras;


    // Update batting statistics

    batter.runs += d.runs;

    if (d.event !== "WIDE") {
        batter.balls++;
    }

    if (d.event === "FOUR") {
        batter.fours++;
    }

    if (d.event === "SIX") {
        batter.sixes++;
    }


    // Update bowling statistics

    bowler.runsConceded += d.totalRuns;

    if (d.event === "WIDE") {
        bowler.wides++;
    }

    if (d.event === "NO_BALL") {
        bowler.noBalls++;
    }


    // Legal delivery and free-hit handling

    if (d.isLegal) {

        m.legalBalls++;

        bowler.legalBalls++;

        m.isFreeHit = false;
    }

    else if (d.event === "NO_BALL") {

        m.isFreeHit = true;
    }


    // Handle wicket

    if (d.isWicket) {

        m.wickets++;

        bowler.wickets++;

        batter.isOut = true;

        batter.dismissal = d.dismissal;
    }


    // Store score after this delivery

    ball.score = {
        runs: m.runs,
        wickets: m.wickets,
        legalBalls: m.legalBalls
    };


    // Determine match events

    const overCompleted =
        d.isLegal && m.legalBalls % 6 === 0;

    const inningsCompleted = isInningsComplete(m);

    const overRuns = m.currentOverRuns;


    // Check maiden over

    if (overCompleted && overRuns === 0) {
        bowler.maidens++;
    }


    // Handle innings completion

    if (inningsCompleted) {

        finishInnings(m);
    }

    else {

        // Introduce new batter

        if (d.isWicket) {

            const incoming =
                m.battingStats[m.nextBatterIndex++];

            incoming.hasBatted = true;

            m.strikerId = incoming.playerId;
        }


        // Rotate strike for odd runs

        if (d.runs % 2 === 1) {

            swapStrike(m);
        }


        // Handle over completion

        if (overCompleted) {

            swapStrike(m);

            m.previousBowlerId = m.currentBowlerId;

            const nextIndex =
                ball.over % m.bowlingStats.length;

            m.currentBowlerId =
                m.bowlingStats[nextIndex].playerId;

            m.currentOverRuns = 0;

            m.currentOverDeliveries = 0;
        }
    }


    return {

        updatedMatch: m,

        ball,

        overRuns,

        overCompleted,

        inningsCompleted,

        matchCompleted: m.status === "COMPLETED"
    };
}


export function restartMatch(previous) {

    if (previous.status !== "COMPLETED") {
        throw new Error("Match still live");
    }


    const next = createMatch(
        previous.teamA,
        previous.teamB,
        previous.maxOvers,
        previous.matchId
    );


    next.cycle = previous.cycle + 1;

    next.lastSeq = previous.lastSeq;


    return next;
}