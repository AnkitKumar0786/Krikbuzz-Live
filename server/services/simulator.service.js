import { performance } from "node:perf_hooks";

let active = false;

export function startSimulator(
    commit,
    onCommitted,
    intervalMs = 2500
) {

    // Prevent duplicate simulators
    if (active) {
        throw new Error(
            "Simulator already running in this process"
        );
    }


    if (
        !Number.isInteger(intervalMs) ||
        intervalMs < 100 ||
        intervalMs > 3000
    ) {
        throw new Error(
            "BALL_INTERVAL_MS must be between 100 and 3000"
        );
    }


    active = true;

    let stopped = false;

    let timer;

    let pending;

    let lastCommit;


    async function tick() {

        const start = performance.now();

        let result;


        try {

            result = await commit();

        } catch (err) {

            console.error(
                "Delivery transaction failed:",
                err.message
            );

            return 1000;
        }


        const now = performance.now();


        if (
            lastCommit !== undefined &&
            now - lastCommit > 3000
        ) {

            console.warn(
                "Delivery gap exceeded 3 seconds:",
                Math.round(now - lastCommit),
                "ms"
            );
        }


        lastCommit = now;


        // Notify subscribers after successful commit

        try {

            await onCommitted(result);

        } catch (err) {

            console.error(
                "Post-commit callback failed for seq",
                result.ball.seq,
                err.message
            );
        }


        // Calculate remaining waiting time

        return Math.max(
            0,
            intervalMs - (performance.now() - start)
        );
    }


    function run() {

        if (stopped) return;

        pending = tick().then(delay => {

            if (!stopped) {

                timer = setTimeout(run, delay);
            }
        });
    }


    // Start immediately
    run();


    // Return a function to stop simulation

    return async function stop() {

        if (stopped) return pending;

        stopped = true;

        clearTimeout(timer);

        await pending;

        active = false;
    };
}