// Round rules, copied from the PRD (section 7.3). Everything else only reacts to this.
if (typeof module !== 'undefined') Object.assign(globalThis, require('./scoring.js'));
const newRound = () => ({ phase: 'loading', run: 1, elapsed: 0, runStart: 0, timedOut: false });
const zoomOut = s => s.run === 5 ? s : { ...s, phase: 'moving', run: s.run + 1, runStart: s.elapsed };

function step(s, e) {
  if (s.phase === 'locked') return s;
  switch (e.type) {
    case 'READY': return s.phase === 'loading' ? { ...s, phase: 'playing' } : s;
    case 'ARRIVED': return s.phase === 'moving' ? { ...s, phase: 'playing' } : s;
    case 'SKIP': return s.phase === 'playing' ? zoomOut(s) : s;
    case 'LOCK': return s.phase === 'loading' ? s : { ...s, phase: 'locked' };
    case 'TICK': {
      if (s.phase !== 'playing') return s;          // clock is frozen while loading or moving
      const end = s.runStart + RUN_LIMITS[s.run - 1];
      const elapsed = Math.min(s.elapsed + e.dt, end);
      const next = { ...s, elapsed };
      if (elapsed < end) return next;
      return s.run === 5 ? { ...next, phase: 'locked', timedOut: true } : zoomOut(next);
    }
  }
  return s;
}
if (typeof module !== 'undefined') module.exports = { newRound, step };
