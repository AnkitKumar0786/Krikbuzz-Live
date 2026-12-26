export function createDeliveryQueue(commit, onCommitted) {

    const tails = new Map();

    return function advance(matchId) {
        const previous = tails.get(matchId) ?? Promise.resolve();
        const job = previous.then(async () => {
        const result = await commit(matchId);

        try{
            await onCommitted(result);
        } catch (error) {
                console.error("Subscriber failed for seq",
                    result.ball.seq,
                    error.message
                );
            }
            return result;
        });

        // Keep future jobs running even after a failure
        const tail = job.catch(() => { });
        tails.set(matchId, tail);

        // Remove completed queue entries
        tail.then(() => {
            if (tails.get(matchId) === tail) {
                tails.delete(matchId);
            }
        });

        return job;
    };
}

// Validate the replay sequence parameter

export function parseSince(value = "0") {
    if ( typeof value !== "string" || !/^\d+$/.test(value)) {
        return null;
    }

    const seq = Number(value);

    return Number.isSafeInteger(seq)
        ? seq
        : null;
}