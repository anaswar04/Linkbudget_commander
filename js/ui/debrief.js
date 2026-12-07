// Post-mission debrief modal: score breakdown + tailored RF advice.
import { $, show } from '../utils/dom.js';

function buildAdvice(stats, completed, battery, timeLeft, timePts) {
  const tips = [];
  if (stats.highModDropTicks > stats.ticks * 0.1) {
    tips.push('You kept 16-QAM/64-QAM active during fades or jammers. Step down to QPSK/BPSK 1–2s before a hazard hits the NOW line.');
  }
  if (stats.overPowerTicks > stats.ticks * 0.22) {
    tips.push('You ran high TX Power (≥31 dBm) with huge surplus SNR margin. Lowering P_tx in clear skies boosts your Power Efficiency score.');
  }
  if (!completed && battery <= 0) {
    tips.push('Battery depleted! Narrowing Bandwidth (2–5 MHz) cuts thermal noise by 3–6 dB for free without burning PA watts.');
  }
  if (!completed && timeLeft <= 0) {
    tips.push('Quota fell short. Open Bandwidth to 20 MHz with 16-QAM/64-QAM during clear windows to bank MB rapidly.');
  }
  if (completed && timePts < 45) {
    tips.push('You finished safely, but pushing higher modulation in clear weather will unlock big Time Margin points (up to 150 pts).');
  }
  if (tips.length === 0) {
    tips.push('Outstanding Adaptive Modulation & Coding! You balanced Shannon efficiency, clean BER discipline, and PA power conservation.');
  }
  return tips;
}

/**
 * @param {object} d
 *   mission, completed, reason, score (breakdown), attemptLabel, bestPts,
 *   isNewBest, dataMB, timeLeft, battery, stats
 */
export function showDebrief(d) {
  const { mission: m, completed, reason, score: sc, stats } = d;
  const avgSpecEff = stats.ticks > 0 ? (stats.specEffSum / stats.ticks).toFixed(2) : '0.00';

  $('debBadge').textContent = completed ? 'MISSION COMPLETE' : 'MISSION INCOMPLETE';
  $('debBadge').className = `badge ${completed ? 'badge-emerald' : 'badge-crimson'}`;
  $('debTitle').textContent = reason;
  $('debSub').textContent = `${m.level}: ${m.name} • ${d.attemptLabel}`;

  $('debGradeOrb').textContent = sc.grade;
  $('debGradeOrb').className = `grade-orb grade-${sc.grade}`;
  $('debTotalPts').textContent = sc.total;
  $('debBestPts').textContent = d.bestPts;
  $('debSpecEff').textContent = `${avgSpecEff} bps/Hz`;
  $('debNewBestBadge').classList.toggle('hidden', !d.isNewBest);

  // 4-part point breakdown
  $('debDataDetail').textContent = `(${Math.floor(d.dataMB)} / ${m.quotaMB} MB)`;
  $('debDataPts').textContent = `${sc.dataPts} / 400`;
  $('debDataBar').style.width = `${(sc.dataPts / 400) * 100}%`;

  $('debRelDetail').textContent = `(${sc.cleanPct}% clean BER)`;
  $('debRelPts').textContent = `${sc.relPts} / 250`;
  $('debRelBar').style.width = `${(sc.relPts / 250) * 100}%`;

  $('debPowDetail').textContent = `(${sc.batPct}% bat left)`;
  $('debPowPts').textContent = `${sc.powPts} / 200`;
  $('debPowBar').style.width = `${(sc.powPts / 200) * 100}%`;

  $('debTimeDetail').textContent = completed ? `(${d.timeLeft.toFixed(1)}s left)` : '(Incomplete)';
  $('debTimePts').textContent = `${sc.timePts} / 150`;
  $('debTimeBar').style.width = `${(sc.timePts / 150) * 100}%`;

  const tips = buildAdvice(stats, completed, d.battery, d.timeLeft, sc.timePts);
  $('debAdviceList').innerHTML = tips.map(t => `<li>${t}</li>`).join('');
  setDebriefStatus('', null);
  setDebriefActions([]);
  show('debriefModal');
}

/** Score-upload status line. kind: 'pending' | 'ok' | 'error' | null (hidden). */
export function setDebriefStatus(html, kind) {
  const el = $('debSubmitStatus');
  el.innerHTML = html;
  el.className = `submit-status ${kind ? `submit-${kind}` : 'hidden'}`;
}

/** actions: [{ label, style: 'primary'|'emerald'|'', onClick }] */
export function setDebriefActions(actions) {
  const box = $('debActions');
  box.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = `btn btn-lg ${a.style ? `btn-${a.style}` : ''}`;
    b.style.flex = '1';
    b.textContent = a.label;
    b.addEventListener('click', a.onClick);
    box.appendChild(b);
  }
}
