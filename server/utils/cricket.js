const round = (value) => Number(value.toFixed(2));

export function formatOvers(legalBalls){

    const overs = Math.floor(legalBalls / 6);
    const balls = legalBalls % 6;

    return `${overs}.${balls}`;
}


export function calculateRunRate(runs, legalBalls){

    if(legalBalls === 0) return 0;
    return round((runs * 6) / legalBalls);
}


export function calculateRequiredRunRate(
    target,
    runs,
    legalBalls,
    maxOvers
) {

    if (target == null) return null;
    if (runs >= target) return 0;

    const remainingRuns = target - runs;
    const remainingBalls = maxOvers * 6 - legalBalls;

    if (remainingBalls <= 0) return null;

    return round(
        (remainingRuns * 6) / remainingBalls
    );
}


export function calculateStrikeRate(runs, balls) {

    if (balls === 0) return 0;

    return round((runs * 100) / balls);
}


// Calculate bowler's economy
export function calculateEconomy(
    runsConceded,
    legalBalls
) {

    return calculateRunRate(
        runsConceded,
        legalBalls
    );
}


// Determine prediction bucket
export function getRunBucket(runs){

    if (runs <= 5) return "0-5";
    if (runs <= 10) return "6-10";

    return "11+";
}


export function isInningsComplete(match) {

    if(match.wickets >= 10){
        return true;
    }

    if (match.legalBalls >= match.maxOvers * 6) {
        return true;
    }

    if (
        match.currentInnings === 2 &&
        match.target != null &&
        match.runs >= match.target
    ) {
        return true;
    }

    return false;
}