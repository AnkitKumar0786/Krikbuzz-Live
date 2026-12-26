const batRuns = {
    DOT: 0,
    SINGLE: 1,
    DOUBLE: 2,
    TRIPLE: 3,
    FOUR: 4,
    SIX: 6
};


const weights = {

    POWERPLAY: {
        DOT: 32,
        SINGLE: 27,
        DOUBLE: 10,
        TRIPLE: 2,
        FOUR: 15,
        SIX: 8,
        WICKET: 4,
        WIDE: 1,
        NO_BALL: 1
    },

    MIDDLE: {
        DOT: 30,
        SINGLE: 32,
        DOUBLE: 12,
        TRIPLE: 2,
        FOUR: 12,
        SIX: 6,
        WICKET: 4,
        WIDE: 1,
        NO_BALL: 1
    },

    DEATH: {
        DOT: 24,
        SINGLE: 25,
        DOUBLE: 12,
        TRIPLE: 2,
        FOUR: 15,
        SIX: 14,
        WICKET: 6,
        WIDE: 1,
        NO_BALL: 1
    }
};

// Determine current phase of the innings
export function getPhase(match) {

    const progress = match.legalBalls / (match.maxOvers * 6);

    if(progress < 0.30) {
        return "POWERPLAY";
    }

    if(progress < 0.75) {
        return "MIDDLE";
    }

    return "DEATH";
}

// Generate a random delivery
export function generateDelivery(match, random = Math.random) {

    const phase = getPhase(match);

    const currentWeights = weights[phase];

    const roll = Math.floor(random() * 100);

    let cumulative = 0;
    let event;


    // Weighted random selection
    for (const [name, weight] of Object.entries(currentWeights)) {

        cumulative += weight;

        if (roll < cumulative) {
            event = name;
            break;
        }
    }


    if (!event) {
        throw new Error("Invalid delivery weights or roll");
    }

    // Free hit restriction
    if (match.isFreeHit && event === "WICKET") {
        event = "DOT";
    }

    // Check whether delivery is an extra
    const extra =
        event === "WIDE" || event === "NO_BALL";

    // Calculate runs
    const runs = batRuns[event] ?? 0;

    const extras = extra ? 1 : 0;

    const totalRuns = runs + extras;

    // Return delivery information
    return {
        event,

        runs,

        extras,

        totalRuns,

        extraType: extra ? event : null,

        isLegal: !extra,

        isWicket: event === "WICKET",

        dismissal: event === "WICKET"
            ? "BOWLED"
            : null,

        isFreeHit: match.isFreeHit
    };
}