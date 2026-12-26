import ChatMessage from "../models/chatMessage.model.js";
import Match from "../models/match.model.js";
import { moderate } from "../services/gemini.service.js";
import { askWithHistory } from "../services/history.service.js";

function publicMessage(m) {
    return {
        id: String(m._id), matchId: m.matchId, cycle: m.cycle,
        name: m.name, userId: String(m.userId), text: m.text, createdAt: m.createdAt
    };
}

export async function sendChat(req, res) {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 300) {
        return res.status(400).json({ message: "Enter 1 to 300 characters." });
    }
    const status = await moderate(text);
    if (status === 422) return res.status(422).json({ message: "Message blocked by moderation." });
    if (status !== 201) return res.status(503).json({ message: "Can't verify this message right now. Try “Great shot!” or send it later." });

    const { matchId, cycle } = req.match;
    if (!await Match.exists({ matchId, cycle })) {
        return res.status(409).json({ message: "Match restarted. Refresh the chat." });
    }
    const saved = await ChatMessage.create({
        matchId, cycle, text, userId: req.user._id, name: req.user.name
    });
    const message = publicMessage(saved);
    req.app.locals.publish({ type: "chat", ...message });
    res.status(201).json({ message });
}

export async function chatHistory(req, res) {
    const { matchId, cycle } = req.match;
    const rows = await ChatMessage.find({ matchId, cycle })
        .sort({ createdAt: -1, _id: -1 }).limit(50).lean();
    res.json({ messages: rows.reverse().map(publicMessage) });
}

export async function ask(req, res) {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (!question || question.length > 300) {
        return res.status(400).json({ message: "Enter a question of 1 to 300 characters." });
    }
    res.json({ answer: await askWithHistory(question, req.match) });
}
