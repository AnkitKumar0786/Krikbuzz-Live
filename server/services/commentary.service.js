import { generate } from "./gemini.service.js";

// Valid wording is built from the stored event, including any extras.
export async function describe(ball, ai = generate) {
    const event = ball.event.replaceAll("_", " ").toLowerCase();

    const runs = ball.totalRuns + (ball.totalRuns === 1 ? " run" : " runs");

    const score = ball.score.runs + "/" + ball.score.wickets;

    const options = [
        ball.bowler + " to " + ball.batsman + " — " + event + ", " + runs + ". " + score + ".",
        ball.batsman + " faces " + ball.bowler + " — " + event + " for " + runs + ". Score " + score + ".",
        event.toUpperCase() + "! " + ball.bowler + " to " + ball.batsman + ", " + runs + ". " + score + "."
    ];

    try {
        const choice = await ai(
            "Choose the best one-line cricket commentary for the supplied event. " +
            "Prefer energetic wording for a wicket or boundary and calm wording otherwise. " +
            "Reply only with the zero-based option number 0, 1 or 2.",
            { event, options }, 1800
        );
        if (/^[012]$/.test(choice)) return { commentary: options[Number(choice)], source: "AI" };
    } catch { /* Use a factual line even during timeouts and quota errors. */ }

    return { commentary: options[0], source: "FALLBACK" };
}

// MongoDB holds pending jobs. Only one worker reads them for this demo process.
export function createCommentaryWorker(Ball, publish, match, ai = generate) {
    const allowed = Ball.schema.path("commentaryStatus")?.enumValues ?? [];

    function status(source) {
        const names = [source, "READY", "DONE", "GENERATED", "COMPLETED", "SUCCESS",
            ...allowed.filter(x => !/PENDING|FAIL|ERROR|PROCESS|SKIP/i.test(x))];
        return allowed.length ? names.find(x => allowed.includes(x)) : source;
    }
    
    let through = match.lastSeq;
    let stopped = false;
    let running;
    let timer;
    const startupSeq = through;

    async function processBatch() {
        const jobs = await Ball.find({
            matchId: match.matchId, seq: { $lte: through }, commentaryStatus: "PENDING"
        }).sort({ seq: -1 }).limit(12).lean();
        for (const ball of jobs) {
            if (stopped) return;
            // Don't spend AI quota on a large backlog from earlier project steps.
            const old = ball.seq <= startupSeq;
            const line = await describe(ball, old ? async () => "" : ai);
            const finalStatus = status(line.source);
            if (!finalStatus) throw new Error("Check Ball.commentaryStatus enum for a completed state");
            const patch = { commentary: line.commentary, commentaryStatus: finalStatus };
            const write = await Ball.updateOne(
                { _id: ball._id, commentaryStatus: "PENDING" },
                { $set: patch }, { runValidators: true }
            );
            if (write.modifiedCount && ball.cycle >= match.cycle) publish({
                type: "commentary", matchId: ball.matchId, cycle: ball.cycle,
                seq: ball.seq, source: line.source, ...patch
            });
        }
        return jobs.length === 12;
    }

    function schedule(ms) {
        if (running || stopped) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
            const before = through;
            let next = 15000;
            running = processBatch().then(more => {
                if (more || before !== through) next = 50;
            }).catch(err => console.error("Commentary worker:", err.message))
                .finally(() => {
                    running = undefined;
                    schedule(next);
                });
        }, ms);
        timer.unref();
    }
    schedule(0);
    return {
        notify(ball) {
            if (ball.matchId !== match.matchId) return;
            through = Math.max(through, ball.seq);
            schedule(0);
        },
        async stop() {
            stopped = true;
            clearTimeout(timer);
            await running;
        }
    };
}
