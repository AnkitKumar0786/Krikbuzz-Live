import Ball from "../models/ball.model.js"
import { refusal, answerMatch } from "./ask.service.js"

const clean = (s) =>
    s
        .toLowerCase()
        .trim()
        .replace(/[?!.]+$/, "")
        .replace(/’/g, "'")
        .replace(/\s+/g, " ")
const position = (b) =>
    b.isLegal
        ? Math.floor((b.score.legalBalls - 1) / 6) +
        "." +
        (((b.score.legalBalls - 1) % 6) + 1)
        : "over " + b.over + ", delivery " + b.deliveryInOver
const sum = (balls) => balls.reduce((n, b) => n + b.totalRuns, 0)
const dot = (b) => b.isLegal && !b.totalRuns && !b.isWicket
const names = (players, name) => {
    const exact = players.filter((p) => clean(p.name) === name)
    const hits = exact.length
        ? exact
        : players.filter((p) => clean(p.name).split(" ").includes(name))
    return hits.length === 1 ? hits[0] : null
}
const batLine = (p) =>
    p.name +
    " scored " +
    p.runs +
    " off " +
    p.balls +
    " balls (" +
    p.fours +
    " fours, " +
    p.sixes +
    " sixes)."
const bowlLine = (p) =>
    p.name +
    " took " +
    p.wickets +
    " wickets for " +
    p.runsConceded +
    " runs in " +
    Math.floor(p.legalBalls / 6) +
    "." +
    (p.legalBalls % 6) +
    " overs."

export async function readHistory(m) {
    // A concurrent delivery must never enter an older question's answer.
    return Ball.find({
        matchId: m.matchId,
        cycle: m.cycle,
        innings: m.currentInnings,
        seq: { $lte: m.lastSeq },
    })
        .select(
            "seq over deliveryInOver isLegal isWicket score batsman bowler bowlerId totalRuns event",
        )
        .sort({ over: 1, seq: 1 })
        .lean()
}

export async function askWithHistory(
    question,
    m,
    load = readHistory,
    base = answerMatch,
) {
    const q = clean(question)
        .replace(/^who's /, "who is ")
        .replace(/^what's /, "what is ")
    if (
        /\b(tomorrow|yesterday|career|predict|will|weather|odds|betting|previous match|last match)\b/.test(
            q,
        )
    )
        return refusal
    const bat = m.battingStats.filter((p) => p.hasBatted)
    const bowl = m.bowlingStats.filter(
        (p) => p.legalBalls || p.runsConceded || p.wickets,
    )
    let hit = q.match(
        /^compare (.+?) (?:and|with|vs) (.+?)(?: (batting|bowling))?$/,
    )
    if (hit) {
        const pair = (list) => [names(list, hit[1]), names(list, hit[2])]
        const a = pair(bat),
            b = pair(bowl)
        const valid = (ps) => ps.every(Boolean) && ps[0].playerId !== ps[1].playerId
        if (hit[3] !== "bowling" && valid(a)) return a.map(batLine).join(" ")
        if (hit[3] !== "batting" && valid(b)) return b.map(bowlLine).join(" ")
        return refusal
    }
    hit = q.match(
        /^who (?:hit|has hit|scored|has scored|has) (?:the )?most (sixes|fours|boundaries)(?: this innings)?$/,
    )
    if (hit) {
        const key = hit[1],
            count = (p) => (key === "boundaries" ? p.sixes + p.fours : p[key])
        const n = Math.max(0, ...bat.map(count))
        return n
            ? bat
                .filter((p) => count(p) === n)
                .map((p) => p.name)
                .join(", ") +
            " — " +
            n +
            " " +
            key +
            " this innings."
            : "No " + key + " this innings."
    }
    if (
        /^(?:who is (?:the )?most economical bowler|best economy)(?: this innings)?$/.test(
            q,
        )
    ) {
        const eligible = bowl.filter((p) => p.legalBalls > 0)
        if (!eligible.length) return refusal
        const rate = (p) => (6 * p.runsConceded) / p.legalBalls
        const best = Math.min(...eligible.map(rate))
        return (
            eligible
                .filter((p) => rate(p) === best)
                .map((p) => p.name)
                .join(", ") +
            " — " +
            best.toFixed(2) +
            " runs per over this innings."
        )
    }
    const partnership =
        /^(?:what is |how much is )?(?:the )?(?:current )?partnership(?: right now)?$/.test(
            q,
        )
    const boundary =
        /^(?:who hit|when was|what was) the last (boundary|four|six)$/.exec(q)
    const last =
        /^(?:what happened (?:on|at) |show )?(?:ball )?(\d{1,2})\.([1-6])$/.exec(q)
    const over =
        /^(?:how many )?runs (?:were scored )?in (?:the )?last (\d{1,2}|one|two|three|four|five|six|ten) (?:completed )?overs?$/.exec(
            q,
        )
    const dots =
        /^how many dot balls (?:has|did) (.+?) (?:bowl|bowled)(?: this innings)?$/.exec(
            q,
        )
    const recent =
        /^(?:what happened (?:on )?(?:the )?last ball|last ball)$/.test(q)
    if (!(partnership || boundary || last || over || dots || recent)) {
        if (
            /\b(partnership|boundary|boundaries|compare|economical|dot balls?|last \d+ overs?)\b|\d+\.\d+/.test(
                q,
            )
        )
            return refusal
        return base(question, m)
    }
    const balls = await load(m)
    if (
        !balls.length ||
        balls.at(-1).seq !== m.lastSeq ||
        balls.some((b, i) => i && b.seq !== balls[i - 1].seq + 1) ||
        sum(balls) !== m.runs ||
        balls.filter((b) => b.isLegal).length !== m.legalBalls
    )
        return refusal
    if (partnership) {
        if (m.status !== "LIVE") return refusal
        const stand = balls.slice(balls.findLastIndex((b) => b.isWicket) + 1)
        return (
            "Current partnership: " +
            sum(stand) +
            " runs from " +
            stand.filter((b) => b.isLegal).length +
            (stand.filter((b) => b.isLegal).length === 1
                ? " legal ball."
                : " legal balls.")
        )
    }
    if (over) {
        const count =
            Number(over[1]) ||
            { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 }[over[1]]
        const through = Math.floor(m.legalBalls / 6)
        if (!count || count > through) return refusal
        return (
            sum(balls.filter((b) => b.over > through - count && b.over <= through)) +
            " runs in the last " +
            count +
            " completed " +
            (count === 1 ? "over." : "overs.")
        )
    }
    if (dots) {
        const player = names(bowl, dots[1])
        return player
            ? player.name +
            " bowled " +
            balls.filter((b) => b.bowlerId === player.playerId && dot(b)).length +
            " dot balls (excluding wickets)."
            : refusal
    }
    let b = balls.at(-1)
    if (boundary) {
        const kind = boundary[1]
        b = balls.findLast((x) =>
            kind === "boundary"
                ? ["SIX", "FOUR"].includes(x.event)
                : x.event === kind.toUpperCase(),
        )
        if (!b) return "No " + kind + " this innings."
    }
    // 7.3 means seven completed overs and the third legal delivery of over eight.
    if (last)
        b = balls.find(
            (x) =>
                x.isLegal &&
                x.score.legalBalls === Number(last[1]) * 6 + Number(last[2]),
        )
    return b
        ? position(b) +
        " — " +
        b.bowler +
        " to " +
        b.batsman +
        ", " +
        b.event.toLowerCase().replace("_", " ") +
        ". Score " +
        b.score.runs +
        "/" +
        b.score.wickets +
        "."
        : refusal
}
