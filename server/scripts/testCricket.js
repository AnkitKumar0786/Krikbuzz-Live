import assert from "node:assert/strict";

import {
    formatOvers,
    calculateRunRate,
    calculateRequiredRunRate,
    calculateStrikeRate,
    calculateEconomy,
    getRunBucket,
    isInningsComplete
} from "../utils/cricket.js";

import {
    generateDelivery,
    getPhase
} from "../utils/deliveryGenerator.js";


const testCricket = () => {

    // ---------------------------------
    // Overs calculation
    // ---------------------------------

    assert.equal(formatOvers(0), "0.0");
    assert.equal(formatOvers(5), "0.5");
    assert.equal(formatOvers(6), "1.0");
    assert.equal(formatOvers(51), "8.3");
    assert.equal(formatOvers(120), "20.0");

    console.log("Overs tests passed");


    // ---------------------------------
    // Run rate
    // ---------------------------------

    assert.equal(calculateRunRate(86, 51), 10.12);
    assert.equal(calculateRunRate(100, 60), 10);
    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(1, 0), 0);

    console.log("Run rate tests passed");


    // ---------------------------------
    // Required run rate
    // ---------------------------------

    assert.equal(
        calculateRequiredRunRate(181, 120, 90, 20),
        12.2
    );

    assert.equal(
        calculateRequiredRunRate(181, 181, 110, 20),
        0
    );

    assert.equal(
        calculateRequiredRunRate(181, 170, 120, 20),
        null
    );

    assert.equal(
        calculateRequiredRunRate(null, 50, 30, 20),
        null
    );

    console.log("Required run rate tests passed");


    // ---------------------------------
    // Batting and bowling statistics
    // ---------------------------------

    assert.equal(calculateStrikeRate(42, 25), 168);
    assert.equal(calculateStrikeRate(0, 0), 0);

    assert.equal(calculateEconomy(22, 15), 8.8);
    assert.equal(calculateEconomy(0, 0), 0);

    console.log("Player statistics tests passed");


    // ---------------------------------
    // Prediction buckets
    // ---------------------------------

    assert.equal(getRunBucket(0), "0-5");
    assert.equal(getRunBucket(5), "0-5");
    assert.equal(getRunBucket(6), "6-10");
    assert.equal(getRunBucket(10), "6-10");
    assert.equal(getRunBucket(11), "11+");
    assert.equal(getRunBucket(36), "11+");

    console.log("Prediction bucket tests passed");


    // ---------------------------------
    // Sample match state
    // ---------------------------------

    const match = {
        runs: 80,
        wickets: 2,
        legalBalls: 60,
        maxOvers: 20,
        currentInnings: 1,
        target: null,
        isFreeHit: false
    };


    // ---------------------------------
    // Innings completion
    // ---------------------------------

    assert.equal(isInningsComplete(match), false);

    assert.equal(
        isInningsComplete({
            ...match,
            wickets: 10
        }),
        true
    );

    assert.equal(
        isInningsComplete({
            ...match,
            legalBalls: 120
        }),
        true
    );

    assert.equal(
        isInningsComplete({
            ...match,
            currentInnings: 2,
            runs: 181,
            target: 181
        }),
        true
    );

    console.log("Innings completion tests passed");


    // ---------------------------------
    // Match phase
    // ---------------------------------

    assert.equal(
        getPhase({ ...match, legalBalls: 0 }),
        "POWERPLAY"
    );

    assert.equal(
        getPhase({ ...match, legalBalls: 35 }),
        "POWERPLAY"
    );

    assert.equal(
        getPhase({ ...match, legalBalls: 36 }),
        "MIDDLE"
    );

    assert.equal(
        getPhase({ ...match, legalBalls: 89 }),
        "MIDDLE"
    );

    assert.equal(
        getPhase({ ...match, legalBalls: 90 }),
        "DEATH"
    );

    console.log("Match phase tests passed");


    // ---------------------------------
    // Delivery generation
    // ---------------------------------

    const dot = generateDelivery(match, () => 0.10);

    assert.equal(dot.event, "DOT");
    assert.equal(dot.runs, 0);
    assert.equal(dot.isLegal, true);


    const four = generateDelivery(match, () => 0.80);

    assert.equal(four.event, "FOUR");
    assert.equal(four.totalRuns, 4);


    const six = generateDelivery(match, () => 0.90);

    assert.equal(six.event, "SIX");
    assert.equal(six.totalRuns, 6);


    const wicket = generateDelivery(match, () => 0.95);

    assert.equal(wicket.event, "WICKET");
    assert.equal(wicket.isWicket, true);


    const wide = generateDelivery(match, () => 0.98);

    assert.equal(wide.event, "WIDE");
    assert.equal(wide.isLegal, false);
    assert.equal(wide.extras, 1);
    assert.equal(wide.totalRuns, 1);


    const noBall = generateDelivery(match, () => 0.99);

    assert.equal(noBall.event, "NO_BALL");
    assert.equal(noBall.isLegal, false);
    assert.equal(noBall.extras, 1);

    console.log("Delivery generation tests passed");


    // ---------------------------------
    // Free hit restriction
    // ---------------------------------

    const freeHitDelivery = generateDelivery(
        {
            ...match,
            isFreeHit: true
        },
        () => 0.95
    );

    assert.equal(freeHitDelivery.event, "DOT");
    assert.equal(freeHitDelivery.isWicket, false);
    assert.equal(freeHitDelivery.isFreeHit, true);

    console.log("Free hit tests passed");


    console.log("\nAll cricket tests passed successfully!");
};


testCricket();

const testDistribution = () => {

    const match = {
        legalBalls: 60,
        maxOvers: 20,
        isFreeHit: false
    };

    const frequency = {};

    const total = 100000;

    for (let i = 0; i < total; i++) {

        const delivery = generateDelivery(match);

        const event = delivery.event;

        frequency[event] =
            (frequency[event] ?? 0) + 1;
    }

    console.log("\nDelivery distribution:");

    for (const [event, count] of Object.entries(frequency)) {

        const percentage = (count / total) * 100;

        console.log(
            `${event}: ${percentage.toFixed(2)}%`
        );
    }
};


testDistribution();