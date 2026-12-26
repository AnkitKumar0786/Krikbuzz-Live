import mongoose from "mongoose";

const schema = new mongoose.Schema(
    {
        matchId: { type: String, required: true },
        cycle: { type: Number, required: true },
        innings: { type: Number, enum: [1, 2], required: true },
        asOfSeq: { type: Number, required: true },
        team: { type: String, required: true },
        source: { type: String, enum: ["PENDING", "GEMINI", "LOCAL"], default: "PENDING" },
        options: [String], facts: [String], summary: String, highlights: [String]
    }, 
    { 
        timestamps: true 
    });
schema.index({ matchId: 1, cycle: -1, innings: -1 }, { unique: true });
schema.index({ source: 1, createdAt: 1 });

export default mongoose.model("InningsRecap", schema);
