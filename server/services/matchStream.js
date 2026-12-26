import Match from "../models/match.model.js";
import Ball from "../models/ball.model.js";
import {publicBall} from "../controllers/match.controller.js";


export const matchStream = {

    publicBall,
    async getLastSeq(matchId) {
        const match = await Match.findOne({
            matchId
        })
            .select("lastSeq -_id")
            .lean();

        return match?.lastSeq ?? null;
    },


    getHistory(matchId, since, through) {
        return Ball.find({
            matchId,
            seq: {
                $gt: since,
                $lte: through
            }
        })
            .sort({ seq: 1 })
            .lean()
            .cursor({ batchSize: 250 });
    }
};