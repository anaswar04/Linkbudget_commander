// Transparent 1,000-point-per-mission scoring system.

export function getMissionGrade(pts) {
  if (pts >= 900) return 'S';
  if (pts >= 800) return 'A';
  if (pts >= 650) return 'B';
  if (pts >= 500) return 'C';
  return 'F';
}

export function getOverallTier(total3000) {
  if (total3000 >= 2700) return { label: 'S-TIER (ELITE)', cls: 'badge-purple' };
  if (total3000 >= 2400) return { label: 'A-TIER (QUALIFIED)', cls: 'badge-emerald' };
  if (total3000 >= 1950) return { label: 'B-TIER (PROVISIONAL)', cls: 'badge-cyan' };
  if (total3000 >= 1500) return { label: 'C-TIER (COMPETITOR)', cls: 'badge-amber' };
  return { label: 'F-TIER (INCOMPLETE)', cls: 'badge-crimson' };
}

// `run` is the live game state (mission, dataMB, battery, timeLeft, stats).
export function calculateScoreBreakdown(run, completed) {
  const m = run.mission;
  const quotaRatio = Math.min(1, run.dataMB / m.quotaMB);

  // 1. Data Quota Delivery (max 400 pts)
  const dataPts = Math.round(400 * quotaRatio);

  // 2. Link Reliability / BER Discipline (max 250 pts)
  const cleanRatio = run.stats.ticks > 0 ? (run.stats.cleanTicks / run.stats.ticks) : 1;
  const dropPenalty = run.stats.ticks > 0 ? Math.min(0.25, (run.stats.dropTicks / run.stats.ticks) * 0.5) : 0;
  const relScoreRatio = Math.max(0, cleanRatio - dropPenalty);
  const relPts = Math.round(250 * relScoreRatio);

  // 3. Power & Battery Efficiency (max 200 pts)
  const batRatio = Math.max(0, Math.min(1, run.battery / 100));
  // Full scaling on completion; reduced credit (proportional to quota) on failure
  const powPts = completed
    ? Math.round(200 * batRatio)
    : Math.round(200 * batRatio * 0.35 * quotaRatio);

  // 4. Time Margin / Spectral Agility (max 150 pts)
  const timeRatio = Math.max(0, Math.min(1, run.timeLeft / m.duration));
  const timePts = completed ? Math.round(150 * timeRatio) : 0;

  const total = Math.min(1000, dataPts + relPts + powPts + timePts);
  return {
    dataPts, relPts, powPts, timePts, total,
    grade: getMissionGrade(total),
    cleanPct: Math.round(cleanRatio * 100),
    batPct: Math.ceil(run.battery),
    quotaPct: Math.round(quotaRatio * 100)
  };
}
