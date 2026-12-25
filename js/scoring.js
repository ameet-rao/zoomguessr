// Scoring rules, copied from the PRD (section 2.6).
const RUN_LIMITS = [30, 25, 20, 30, 45];           // seconds, Runs 1-5
const RUN_BONUS = [3500, 2500, 1900, 1100, 0];     // points, Runs 1-5
const ROUND_SECONDS = 150;                         // sum of RUN_LIMITS
const BASE = 5000, SPEED = 1500, SCALE_KM = 1500, BONUS_CURVE = 2;

function haversineKm(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** run: 1-5. elapsed: total seconds since the round started, NOT since the run started. */
function scoreRound(distanceKm, run, elapsed) {
  const t = Math.min(Math.max(elapsed, 0), ROUND_SECONDS);
  const accuracy = Math.exp(-distanceKm / SCALE_KM);
  const share = accuracy ** BONUS_CURVE;
  const base = Math.round(BASE * accuracy);
  const runBonus = Math.round(RUN_BONUS[run - 1] * share);
  const speed = Math.round(SPEED * (1 - t / ROUND_SECONDS) * share);
  return { base, runBonus, speed, total: base + runBonus + speed };
}
if (typeof module !== 'undefined') module.exports = { RUN_LIMITS, RUN_BONUS, ROUND_SECONDS, haversineKm, scoreRound };
