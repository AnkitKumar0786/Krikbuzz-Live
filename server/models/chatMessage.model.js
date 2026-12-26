import mongoose from "mongoose";

const schema = new mongoose.Schema({

    matchId: {
        type: String,
        required: true
    },

    cycle: {
        type: Number,
        required: true
    },

    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    name: {
        type: String,
        required: true
    },

    text: {
        type: String,
        trim: true,
        required: true,
        maxlength: 300
    }

}, {
    timestamps: true
});


schema.index({
    matchId: 1,
    cycle: 1,
    createdAt: -1,
    _id: -1
});


export default mongoose.model(
    "ChatMessage",
    schema
);