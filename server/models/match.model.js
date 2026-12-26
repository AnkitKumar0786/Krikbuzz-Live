import mongoose from "mongoose";

const playerSchema = new mongoose.Schema(
    {
        id: {
            type: String,
            required: true
        },

        name: {
            type: String,
            required: true
        },

        role: {
            type: String,
            enum: [
                "BATTER",
                "BOWLER",
                "ALL_ROUNDER",
                "WICKET_KEEPER"
            ],
            required: true
        },

        canBowl: {
            type: Boolean,
            default: false
        }
    },
    {
        _id: false,
        id: false
    }
);

const teamSchema = new mongoose.Schema(
    {
        id: {
            type: String,
            required: true
        },

        name: {
            type: String,
            required: true
        },

        players: {
            type: [playerSchema],

            validate: {
                validator: function (players) {
                    return players.length === 11;
                },
                message: "A team must contain exactly 11 players"
            }
        }
    },
    {
        _id: false,
        id: false
    }
);

const battingStatSchema = new mongoose.Schema(
    {
        playerId: {
            type: String,
            required: true
        },

        name: {
            type: String,
            required: true
        },

        runs: {
            type: Number,
            default: 0,
            min: 0
        },

        balls: {
            type: Number,
            default: 0,
            min: 0
        },

        fours: {
            type: Number,
            default: 0,
            min: 0
        },

        sixes: {
            type: Number,
            default: 0,
            min: 0
        },

        isOut: {
            type: Boolean,
            default: false
        },

        hasBatted: {
            type: Boolean,
            default: false
        },

        dismissal: {
            type: String,
            default: null
        }
    },
    {
        _id: false
    }
);

const bowlingStatSchema = new mongoose.Schema(
    {
        playerId: {
            type: String,
            required: true
        },

        name: {
            type: String,
            required: true
        },

        legalBalls: {
            type: Number,
            default: 0,
            min: 0
        },

        runsConceded: {
            type: Number,
            default: 0,
            min: 0
        },

        wickets: {
            type: Number,
            default: 0,
            min: 0
        },

        wides: {
            type: Number,
            default: 0,
            min: 0
        },

        noBalls: {
            type: Number,
            default: 0,
            min: 0
        },

        maidens: {
            type: Number,
            default: 0,
            min: 0
        }
    },
    {
        _id: false
    }
);

const inningsSchema = new mongoose.Schema(
    {
        innings: {
            type: Number,
            enum: [1, 2],
            required: true
        },

        battingTeam: {
            type: String,
            required: true
        },

        bowlingTeam: {
            type: String,
            required: true
        },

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
        },

        extras: {
            type: Number,
            default: 0,
            min: 0
        },

        battingStats: {
            type: [battingStatSchema],
            default: []
        },

        bowlingStats: {
            type: [bowlingStatSchema],
            default: []
        },

        summary: {
            type: String,
            default: null
        },

        highlights: {
            type: [String],
            default: []
        }
    },
    {
        _id: false
    }
);

const matchSchema = new mongoose.Schema(
    {
        // Match identification

        matchId: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        cycle: {
            type: Number,
            default: 1,
            min: 1
        },

        status: {
            type: String,
            enum: [
                "UPCOMING",
                "LIVE",
                "INNINGS_BREAK",
                "COMPLETED"
            ],
            default: "LIVE"
        },

        maxOvers: {
            type: Number,
            default: 20,
            min: 1,
            max: 20
        },


        // Teams

        teamA: {
            type: teamSchema,
            required: true
        },

        teamB: {
            type: teamSchema,
            required: true
        },


        // Current innings

        currentInnings: {
            type: Number,
            enum: [1, 2],
            default: 1
        },

        battingTeam: {
            type: String,
            required: true
        },

        bowlingTeam: {
            type: String,
            required: true
        },


        // Current scoreboard

        runs: {
            type: Number,
            default: 0,
            min: 0
        },

        wickets: {
            type: Number,
            default: 0,
            min: 0,
            max: 10
        },

        legalBalls: {
            type: Number,
            default: 0,
            min: 0
        },

        extras: {
            type: Number,
            default: 0,
            min: 0
        },


        // Current over

        currentOverRuns: {
            type: Number,
            default: 0,
            min: 0
        },

        currentOverDeliveries: {
            type: Number,
            default: 0,
            min: 0
        },


        // Current players

        strikerId: {
            type: String,
            required: true
        },

        nonStrikerId: {
            type: String,
            required: true
        },

        nextBatterIndex: {
            type: Number,
            default: 2,
            min: 2,
            max: 11
        },

        currentBowlerId: {
            type: String,
            required: true
        },

        previousBowlerId: {
            type: String,
            default: null
        },


        // Cricket rules

        isFreeHit: {
            type: Boolean,
            default: false
        },

        target: {
            type: Number,
            default: null,
            min: 1
        },


        // Delivery sequence

        lastSeq: {
            type: Number,
            default: 0,
            min: 0
        },


        // Current scorecard

        battingStats: {
            type: [battingStatSchema],
            default: []
        },

        bowlingStats: {
            type: [bowlingStatSchema],
            default: []
        },


        // Completed innings

        completedInnings: {
            type: [inningsSchema],
            default: [],

            validate: {
                validator: (innings) => innings.length <= 2,
                message: "Maximum two innings allowed"
            }
        },


        // Match result

        winner: {
            type: String,
            default: null
        },

        result: {
            type: String,
            default: null
        }
    },
    {
        timestamps: true,
        optimisticConcurrency: true
    }
);


const Match = mongoose.model("Match", matchSchema);

export default Match;