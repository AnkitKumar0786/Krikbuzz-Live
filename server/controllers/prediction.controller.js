import { submitPrediction, getLeaderboard} from "../services/prediction.service.js";
import {nextTarget, buckets} from "../services/predictionRules.js";

export async function predict(req, res) {

    const {status, ...data} = await submitPrediction(
        req.params.id,
        req.user,
        req.body
    );

    res.status(status).json(data);
}

export function predictionWindow(req, res) {

    res.json({
        target: nextTarget(req.match),
        buckets
    });
}


export async function leaderboard(req, res) {

    const { matchId, cycle} = req.match;

    res.json({
        matchId,
        cycle,
        leaderboard: await getLeaderboard(
            matchId,
            cycle
        )
    });
}