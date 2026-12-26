import mongoose from "mongoose";

const scoreSchema = new mongoose.Schema(
    {
        runs: {
            type: Number,
            required: true,
            min: 0
        },

        wickets: {
            type: Number,
            required: true,
            min: 0,
            max: 10
        },

        legalBalls: {
            type: Number,
            required: true,
            min: 0
        }
    },
    {
        _id: false
    }
);


const ballSchema = new mongoose.Schema(
    {
        // Match identification
        matchId: {
            type: String,
            required: true
        },

        cycle: {
            type: Number,
            required: true,
            min: 1
        },

        seq: {
            type: Number,
            required: true,
            min: 1,
            validate: Number.isSafeInteger
        },


        // Delivery position

        innings: {
            type: Number,
            enum: [1, 2],
            required: true
        },

        over: {
            type: Number,
            required: true,
            min: 1
        },

        deliveryInOver: {
            type: Number,
            required: true,
            min: 1
        },


        // Teams

        battingTeam: {
            type: String,
            required: true
        },

        bowlingTeam: {
            type: String,
            required: true
        },


        // Players

        batsmanId: {
            type: String,
            required: true
        },

        batsman: {
            type: String,
            required: true
        },

        bowlerId: {
            type: String,
            required: true
        },

        bowler: {
            type: String,
            required: true
        },


        // Delivery outcome

        event: {
            type: String,
            enum: [
                "DOT",
                "SINGLE",
                "DOUBLE",
                "TRIPLE",
                "FOUR",
                "SIX",
                "WICKET",
                "WIDE",
                "NO_BALL"
            ],
            required: true
        },

        runs: {
            type: Number,
            default: 0,
            min: 0
        },

        extras: {
            type: Number,
            default: 0,
            min: 0
        },

        totalRuns: {
            type: Number,
            required: true,
            min: 0
        },

        extraType: {
            type: String,
            enum: ["WIDE", "NO_BALL", null],
            default: null
        },

        isLegal: {
            type: Boolean,
            required: true
        },

        isWicket: {
            type: Boolean,
            default: false
        },

        dismissal: {
            type: String,
            default: null
        },

        isFreeHit: {
            type: Boolean,
            default: false
        },


        // Score after this delivery

        score: {
            type: scoreSchema,
            required: true
        },


        // AI commentary

        commentary: {
            type: String,
            default: null
        },

        commentaryStatus: {
            type: String,
            enum: [
                "PENDING",
                "GENERATED",
                "CACHED",
                "FAILED",
                "FALLBACK"
            ],
            default: "PENDING"
        }
    },
    {
        timestamps: true
    }
);


// Unique delivery sequence and replay index

ballSchema.index(
    {
        matchId: 1,
        seq: 1
    },
    {
        unique: true
    }
);


// Match cycle and over history index

ballSchema.index({
    matchId: 1,
    cycle: 1,
    innings: 1,
    over: 1,
    seq: 1
});


const Ball = mongoose.model("Ball", ballSchema);

export default Ball;