// Track the displayed player columns between authoritative snapshots.

export function applyBall(m, b) {
  
  const restart = m.cycle !== b.cycle
  const change = restart || m.currentInnings !== b.innings
  const team = (id) => [m.teamA, m.teamB].find((t) => t.id === id)
  const batting = change
    ? team(b.battingTeam).players.map((p, i) => ({
        playerId: p.id,
        name: p.name,
        hasBatted: i < 2,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
      }))
    : m.battingStats
  const bowling = change
    ? team(b.bowlingTeam)
        .players.filter((p) => p.canBowl)
        .map((p) => ({
          playerId: p.id,
          name: p.name,
          runsConceded: 0,
          legalBalls: 0,
          wickets: 0,
        }))
    : m.bowlingStats
  const target = b.innings === 1 ? null : change ? m.runs + 1 : m.target
  const { runs, wickets, legalBalls } = b.score
  const end =
    wickets >= 10 ||
    legalBalls >= 6 * m.maxOvers ||
    (target != null && runs >= target)
  const completedInnings = restart
    ? []
    : change
      ? [
          ...m.completedInnings,
          { ...m, innings: m.currentInnings, completedInnings: undefined },
        ]
      : m.completedInnings
      
  return {
    ...m,
    ...b.score,
    score: b.score,
    lastSeq: b.seq,
    cycle: b.cycle,
    currentInnings: b.innings,
    battingTeam: b.battingTeam,
    bowlingTeam: b.bowlingTeam,
    currentBowlerId: b.isLegal && legalBalls % 6 === 0 ? null : b.bowlerId,
    target,
    completedInnings,
    extras: (change ? 0 : m.extras) + b.extras,
    status: end ? "FINISHING" : "LIVE",
    result: end ? "Innings complete" : null,
    currentOverDeliveries:
      b.isLegal && legalBalls % 6 === 0 ? 0 : b.deliveryInOver,
    battingStats: batting.map((p, i) =>
      p.playerId === b.batsmanId
        ? {
            ...p,
            hasBatted: true,
            isOut: b.isWicket,
            runs: p.runs + b.runs,
            balls: p.balls + Number(b.event !== "WIDE"),
            fours: p.fours + Number(b.event === "FOUR"),
            sixes: p.sixes + Number(b.event === "SIX"),
          }
        : b.isWicket && !end && i === wickets + 1
          ? { ...p, hasBatted: true }
          : p,
    ),
    bowlingStats: bowling.map((p) =>
      p.playerId === b.bowlerId
        ? {
            ...p,
            runsConceded: p.runsConceded + b.totalRuns,
            legalBalls: p.legalBalls + Number(b.isLegal),
            wickets: p.wickets + Number(b.isWicket),
          }
        : p,
    ),
  }
}
