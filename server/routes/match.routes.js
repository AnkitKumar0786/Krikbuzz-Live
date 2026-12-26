import { recentRecaps } from "../services/recap.service.js";
import express from "express";
import { protect, adminOnly} from "../middleware/auth.middleware.js";

import {
    listMatches,
    loadMatch,
    getMatch,
    getScorecard,
    getBalls,
    simulate
} from "../controllers/match.controller.js";

import { predict, predictionWindow, leaderboard } from "../controllers/prediction.controller.js";

import { sendChat, chatHistory, ask } from "../controllers/community.controller.js";
import { chatLimit, askLimit } from "../middleware/chatLimit.js";

const router = express.Router();

// Forward asynchronous errors to error middleware
const handle = fn => (req, res, next) =>
    Promise.resolve(
        fn(req, res, next)
    ).catch(next);


// Disable caching of live match data
router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// Get all matches
router.get("/", handle(listMatches));

// Get current match
router.get("/:id", handle(loadMatch), getMatch);

// Get detailed scorecard
router.get( "/:id/scorecard", handle(loadMatch), getScorecard);

// Get delivery history
router.get( "/:id/balls", handle(loadMatch), handle(getBalls));

// Admin-only simulation
router.post( "/:id/simulate", protect, adminOnly, handle(loadMatch), handle(simulate));

router.get("/:id/predictions/target", handle(loadMatch), predictionWindow);
router.post("/:id/predictions", protect, handle(predict));
router.get("/:id/leaderboard", handle(loadMatch), handle(leaderboard));

router.get("/:id/recaps", handle(loadMatch), handle(recentRecaps));
router.get("/:id/chat", handle(loadMatch), handle(chatHistory));
router.post("/:id/chat", protect, chatLimit, handle(loadMatch), handle(sendChat));
router.post("/:id/ask", askLimit, handle(loadMatch), handle(ask));

// Match route error handler
router.use((err, req, res, next) => {
    if (res.destroyed) return;
    console.error("Match route:", err.message);
    if (res.headersSent) {
        return next(err);
    }
    res.status(500).json({
        message: "Match operation failed"
    });
});

export default router;