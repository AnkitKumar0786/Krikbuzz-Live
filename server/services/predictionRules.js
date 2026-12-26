export const buckets = ["0-5", "6-10", "11+"];

export function bucketFor(runs) {

    if (runs <= 5) {
        return buckets[0];
    }

    if (runs <= 10) {
        return buckets[1];
    }

    return buckets[2];
}

export function pointsFor(guess, actual) {

    const distance = Math.abs( buckets.indexOf(guess) -buckets.indexOf(actual));

    return [10, 3, 0][distance];
}


export function nextTarget(match) {

    if (match.status !== "LIVE") {
        return null;
    }

    const current = Math.floor(match.legalBalls / 6) + 1;

    const over = current + (
        match.currentOverDeliveries > 0
            ? 1
            : 0
    );

    if (over > match.maxOvers) {
        return null;
    }

    return {
        cycle: match.cycle,
        innings: match.currentInnings,
        over
    };
}