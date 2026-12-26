import mongoose from "mongoose";
import {buckets} from "../services/predictionRules.js";

const schema = new mongoose.Schema({
    
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    name: {
        type: String,
        required: true
    },

    matchId: {
        type: String,
        required: true
    },

    cycle: {
        type: Number,
        required: true
    },

    innings: {
        type: Number,
        required: true,
        enum: [1, 2]
    },

    over: {
        type: Number,
        required: true,
        min: 1,
        max: 20
    },

    bucket: {
        type: String,
        enum: buckets,
        required: true
    },

    actualBucket: {
        type: String,
        default: null
    },

    points: {
        type: Number,
        default: 0
    },

    isScored: {
        type: Boolean,
        default: false
    },

    voided: {
        type: Boolean,
        default: false
    }

}, {
    timestamps: true
});


schema.index(
    {
        matchId: 1,
        cycle: 1,
        innings: 1,
        over: 1,
        userId: 1
    },
    {
        unique: true
    }
);


schema.index({
    matchId: 1,
    cycle: 1,
    isScored: 1
});


export default mongoose.model(
    "Prediction",
    schema
);