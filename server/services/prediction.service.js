import Match from "../models/match.model.js";
import Prediction from "../models/prediction.model.js";

import {
    buckets,
    bucketFor,
    pointsFor,
    nextTarget
} from "./predictionRules.js";


export async function submitPrediction(matchId, user, body = {}) {

    const { innings, over, bucket, cycle } = body ?? {};

    if (
        ![1, 2].includes(innings) ||
        !Number.isInteger(over) ||
        over < 1 ||
        over > 20 ||
        !buckets.includes(bucket) ||
        (
            cycle !== undefined &&
            (
                !Number.isSafeInteger(cycle) ||
                cycle < 1
            )
        )
    ) {
        return {
            status: 400,
            message:
                "Invalid innings, over, bucket or cycle"
        };
    }

    try {

        return await Match.db.transaction(
            async session => {
                const match =
                    await Match.findOneAndUpdate(
                        { matchId },
                        {
                            $inc: { __v: 1 }
                        },
                        {
                            session,
                            returnDocument: 'after',
                            timestamps: false
                        }
                    ).lean();

                if (!match) {
                    return {
                        status: 404,
                        message: "Match not found"
                    };
                }

                const target = nextTarget(match);

                if (
                    !target ||
                    target.innings !== innings ||
                    target.over !== over ||
                    (
                        cycle !== undefined &&
                        cycle !== match.cycle
                    )
                ) {
                    throw Object.assign(
                        new Error(
                            "Prediction window closed or wrong target"
                        ),
                        {
                            windowClosed: true
                        }
                    );
                }

                const [prediction] =
                    await Prediction.create(
                        [{
                            matchId,
                            ...target,
                            bucket,
                            userId: user._id,
                            name: user.name
                        }],
                        { session }
                    );

                return {
                    status: 201,
                    prediction
                };
            }
        );

    } catch (error) {
        if (error.windowClosed) {
            return {
                status: 409,
                message: error.message
            };
        }

        if (error.code === 11000) {
            return {
                status: 409,
                message: "Already predicted this over"
            };
        }
        throw error;
    }
}

export async function settlePredictions(result, session) {

    const {
        ball,
        overRuns,
        overCompleted,
        inningsCompleted
    } = result;

    if (!overCompleted && !inningsCompleted) {
        return;
    }

    const {
        matchId,
        cycle,
        innings,
        over
    } = ball;

    const pending = {
        matchId,
        cycle,
        innings,
        isScored: false,
        voided: false
    };

    const actualBucket = bucketFor(overRuns);
    const operations = buckets.map(bucket => ({

        updateMany: {
            filter: {
                ...pending,
                over,
                bucket
            },
            update: {
                $set: {
                    actualBucket,
                    points: pointsFor(
                        bucket,
                        actualBucket
                    ),
                    isScored: true
                }
            }
        }
    }));

    if (inningsCompleted) {
        operations.push({
            updateMany: {
                filter: {
                    ...pending,
                    over: { $gt: over }
                },
                update: {
                    $set: {
                        voided: true
                    }
                }
            }
        });
    }

    await Prediction.bulkWrite(
        operations,
        { session }
    );
}


export function getLeaderboard(matchId, cycle) {
    return Prediction.aggregate([
        {
            $match: {
                matchId,
                cycle,
                isScored: true
            }
        },
        {
            $group: {
                _id: "$userId",
                name: {
                    $max: "$name"
                },
                points: {
                    $sum: "$points"
                },
                predictions: {
                    $sum: 1
                },
                exact: {
                    $sum: {
                        $cond: [
                            {
                                $eq: ["$points", 10]
                            },
                            1,
                            0
                        ]
                    }
                }
            }
        },
        {
            $sort: {
                points: -1,
                exact: -1,
                _id: 1
            }
        },
        {
            $project: {
                _id: 0,
                userId: "$_id",
                name: 1,
                points: 1,
                predictions: 1,
                exact: 1
            }
        }
    ]);
}