import { generate } from "./gemini.service.js";

// Cache only a style index per outcome. Never reuse names, scores or sentences.
const styles = new Map();
const retry = new Map();
const local = {
    DOT: "No run", SINGLE: "A single", DOUBLE: "Two runs", TRIPLE: "Three runs",
    FOUR: "Four!", SIX: "Six!", WICKET: "Wicket!", WIDE: "Wide — one extra",
    NO_BALL: "No ball — one extra"
};
export async function describe(ball, ai = generate) {
    const event = ball.event.replaceAll("_", " ").toLowerCase();
    const runs = ball.totalRuns + (ball.totalRuns === 1 ? " run" : " runs");
    const score = ball.score.runs + "/" + ball.score.wickets;
    const lead = local[ball.event] ?? event;
    const options = [
        ball.bowler + " to " + ball.batsman + " — " + lead + " · " + score + ".",
        ball.batsman + " faces " + ball.bowler + " — " + event + " for " + runs + ". Score " + score + ".",
        event.toUpperCase() + "! " + ball.bowler + " to " + ball.batsman + ", " + runs + ". " + score + "."
    ];
    const live = ai === generate;
    const cached = live && styles.get(event);
    if (cached && cached.until > Date.now())
        return {commentary: options[cached.index], source: "CACHED"};
    if (!live || !(retry.get(event) > Date.now())) {
        if (live) retry.set(event, Date.now() + 15 * 60000);
        try {
            const choice = await ai(
                "Pick the best cricket commentary style for this outcome. Respond with only 0, 1 or 2. Prefer energetic wording on wickets and boundaries.",
                { event, options }, 2200, "commentary"
            );
            if (/^[012]$/.test(choice)) {
                const index = Number(choice);
                if (live) styles.set(event, {index, until: Date.now() + 86400000});
                return {commentary: options[index], source:"AI"};
            }
        } catch { /* Keep scoring even when the model is unavailable. */ }
    }
    const variant = (ball.seq ?? 0) % 3;
    return { commentary: options[variant], source:"FALLBACK" };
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
