{
const $ = id => document.getElementById(id), show = (el, on) => { (typeof el === 'string' ? $(el) : el).hidden = !on; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Math.round(n).toLocaleString('en-US'), sleep = ms => new Promise(r => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const RUNS = ['The Sign', 'The Storefront', 'The Street', 'The Spin', 'The Walk'], CUES = ['Read the sign.', 'Step back.', 'Whole street.', 'Look around.', 'Go for a walk.'];
const HELP = ['One sign, 30 seconds. Guess now for the most points.', 'The building around it.', 'The view down the street.', 'One slow turn on the spot.', 'Drag to look. Use the buttons or W and S to walk.'];
const RANKS = [[45000, 'Zoom Master'], [40000, 'Sign Whisperer'], [30000, 'Local'], [20000, 'Street Reader'], [10000, 'Map Folder'], [0, 'Lost Tourist']];
const rankOf = t => RANKS.find(r => t >= r[0])[1];

/* ---------- saved data ---------- */
const KEY = 'zoomguessr.v1', fresh = { version: 1, dailies: {}, archive: {}, started: {}, streak: { current: 0, best: 0, lastDate: '' }, best: 0, played: false, practiced: [], relaxed: false, settings: { music: .5, effects: .8, muted: false } };
let save = structuredClone(fresh);
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.version === 1) save = { ...save, ...s, settings: { ...save.settings, ...s.settings } }; } catch { }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { } };
const applySound = () => { Object.assign(Sound, save.settings); Sound.levels(); };
let admin = false; try { admin = sessionStorage.getItem('zg.admin') === '1'; } catch { }

/* ---------- dates: always the player's own calendar day ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const local = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = local(s); d.setDate(d.getDate() + n); return iso(d); };
const pretty = s => local(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const today = () => iso(new Date());

/* ---------- content ---------- */
let DATA, ROUNDS;
const decode = id => { const s = atob(ROUNDS[id]), k = 'zoom' + id; return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c, i) => c.charCodeAt(0) ^ k.charCodeAt(i % k.length)))); };
const dayNo = d => DATA.days.findIndex(x => x.d === d);

/* ---------- the street ---------- */
let pano; const stage = $('stage');
function iris(open, ms = 700) {
  if (calm.matches) ms = 1; const a = parseFloat(stage.style.getPropertyValue('--iris')) || 0, b = open ? 78 : 0, t0 = performance.now(), my = iris.n = (iris.n || 0) + 1;
  return new Promise(r => { const f = t => { if (my !== iris.n) return r(); const k = Math.min(1, (t - t0) / ms); stage.style.setProperty('--iris', a + (b - a) * easeInOutCubic(k) + '%'); k < 1 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); setTimeout(() => { if (my === iris.n) stage.style.setProperty('--iris', b + '%'); r(); }, ms + 400); });
}
const cache = new Map();
function getRound(id) {
  if (cache.has(id)) return cache.get(id);
  const spec = decode(id), p = (async () => {
    for (let i = 0; ; i++) try { const main = await loadImage(`s/${DATA.img[id]}.webp`); await main.decode?.().catch(() => { }); return { spec, main }; }
    catch (e) { if (i > 1) { cache.delete(id); throw e; } await sleep(700 * (i + 1)); }
  })();
  cache.set(id, p); if (cache.size > 4) cache.delete(cache.keys().next().value); return p;
}

/* ---------- one game ---------- */
let G = null, S = null, R = null, mode = 'home', cam = null, pin = null, last = 0, gmap, rmap, hidden = 0;
/** kind: daily | archive | admin | practice */
function startGame(kind, day, ids) {
  Sound.start(); const g = G = { kind, day, ids, i: 0, res: [], relaxed: kind === 'practice' && save.relaxed };
  if (kind === 'daily') {
    g.res = (save.dailies[day] ||= []); const st = save.started[day];
    if (st > g.res.length) { g.res.push(blank(ids[g.res.length], 'reload')); store(); }
    g.i = g.res.length; if (g.i >= ids.length) { finishDaily(); return finalScreen(); }
  }
  screen('round'); countdown().then(() => G === g && playRound());
}
const blank = (id, why) => ({ roundId: id, run: 5, elapsed: 150, distanceKm: null, guess: null, base: 0, runBonus: 0, speed: 0, total: 0, leftTab: false, why });
async function countdown() {
  if (calm.matches) return; const g = G; show('round', false); show('count', true); await iris(false, 250); getRound(G.ids[G.i]).catch(() => { });
  for (const n of [3, 2, 1]) { if (G !== g) break; $('count').textContent = n; Sound.tick(); await sleep(420); } show('count', false); if (G === g) show('round', true);
}
async function playRound() {
  const g = G, i = g.i, id = g.ids[i]; screen('round'); S = null; pin = null; cam = null; stage.classList.remove('walkable');
  $('rno').textContent = g.kind === 'practice' ? `Round ${i + 1}` : `Round ${i + 1}/${g.ids.length}`; $('rtheme').textContent = g.kind === 'practice' ? 'Practice' : DATA.days[dayNo(g.day)].theme;
  $('guess').classList.remove('open'); gmap.reset(); show('walk', false); $('credit').textContent = ''; $('cue').classList.remove('show'); lockLabel(); hud(newRound());
  const slow = setTimeout(() => show('wait', true), 500); await iris(false, 200);
  let r; try { r = await getRound(id); } catch { clearTimeout(slow); show('wait', false); return failed(g); }
  clearTimeout(slow); show('wait', false); if (G !== g || mode !== 'round') return;
  R = { ...r, frame: 0, frames: [{ off: 0, fwd: r.spec.fwd, tex: null }], left: false, zero: 0 };
  for (const t of [pano.A, pano.B]) pano.free(t); pano.B = null; pano.k = 0; pano.offA = 0; pano.A = R.frames[0].tex = pano.texture(part(r.main, 0, 0, FULL_W, FULL_H));
  R.poses = r.spec.shots.map(s => ({ yaw: s[0], pitch: s[1], fov: s[2] })); pano.pov = { ...R.poses[0] };
  $('credit').textContent = 'Photo: Mapillary, CC BY-SA 4.0. Photographer named after your guess. Map: Natural Earth';
  if (g.kind === 'daily') { save.started[g.day] = i + 1; store(); }
  Sound.shutter(); await iris(true, 700); if (G !== g) return;
  S = step(newRound(), { type: 'READY' }); cue(0); Sound.play(1); last = performance.now(); $('stage').dataset.id = id;
  const nx = g.ids[i + 1]; if (nx) getRound(nx).catch(() => { }); if (r.spec.walk.length) cutWalk(r.main);
}
function failed(g) {
  sheet(`<h2>This street didn’t load</h2><p>Your score is safe and the clock never started. Check your connection and try again.</p><div class="row"><button class="sign" id="again">Try again</button><button class="sign" id="gohome">Home</button></div>`);
  $('again').onclick = () => { G = g; playRound(); }; $('gohome').onclick = home;
}
// Each street is one file: the full 360° photo on top, then the smaller walk photos in rows of two.
const FULL_W = 3840, FULL_H = 1227, WALK_W = 1536, WALK_H = 490;
function part(im, x, y, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, -x, -y); return c; }
function cutWalk(im) {
  R.walkImg = im; R.spec.walk.forEach((w, k) => R.frames.push({ off: w.off, fwd: w.fwd, n: w.n, x: k % 2 * WALK_W, y: FULL_H + (k >> 1) * WALK_H }));
  R.byN = new Map([[0, R.frames[0]], ...R.frames.slice(1).map(f => [f.n, f])]);
}
const tex = f => f.tex ||= pano.texture(part(R.walkImg, f.x, f.y, WALK_W, WALK_H));
/** Walk one photo along the street. The view keeps its direction across photos. */
function walkTo(n) {
  if (!S || S.run !== 5 || S.phase !== 'playing' || !R.byN || R.anim || n === R.frame) return; const f = R.byN.get(n);
  if (!f) { cueText('Dead end.'); return; } const cur = R.byN.get(R.frame), ty = tex(f);
  pano.B = ty; pano.offA = cur.off; pano.offB = f.off; R.anim = { t: 0, f, n }; Sound.tap();
}
const walkDir = d => { const f = R?.byN?.get(R.frame); if (!f) return; const ahead = Math.abs(turn(pano.pov.yaw, norm(f.fwd - f.off))) < 90 ? 1 : -1; walkTo(R.frame + d * ahead); };

/* ---------- clock and camera ---------- */
const MOVE = { 2: [800, easeOutExpo], 3: [1000, easeInOutCubic], 4: [600, x => x], 5: [400, x => x] };
const spin = t => calm.matches ? Math.min(7, Math.floor(t / 3.75)) * 45 : 12 * t;
function send(e, instant) {
  const was = S; S = step(S, e); if (S === was) return;
  if (S.phase === 'moving' && S.run !== was.run) {
    const to = S.run <= 3 ? R.poses[S.run - 1] : S.run === 4 ? R.poses[2] : { ...pano.pov, fov: 90 }; cam = { from: { ...pano.pov }, to, t: 0, ms: calm.matches ? 200 : MOVE[S.run][0], ease: MOVE[S.run][1] };
    if (!instant) Sound.zoom(S.run); Sound.play(S.run); cue(S.run - 1);
    if (instant) { cam.t = cam.ms; endMove(); }
  }
  if (S.phase === 'locked') endRound();
}
function endMove() { pano.pov = { ...cam.to, yaw: norm(cam.to.yaw) }; cam = null; S = step(S, { type: 'ARRIVED' }); if (S.run === 5) { stage.classList.add('walkable'); show('walk', !!R.byN); R.home = { ...pano.pov }; } }
function tick(dt, instant) {
  if (!S || mode !== 'round') return;
  if (S.phase === 'moving' && cam) { cam.t += dt * 1000; if (cam.t >= cam.ms || instant) endMove(); else pano.pov = mixPov(cam.from, cam.to, cam.ease(cam.t / cam.ms)); return; }
  if (S.phase !== 'playing') return;
  const b = Math.ceil(left()); if (!G.relaxed) send({ type: 'TICK', dt }, instant); if (!S || S.phase !== 'playing') return;
  if (Math.ceil(left()) !== b && b <= 6 && !instant) Sound.tick();
  if (S.run === 4) { if (G.relaxed) R.zero += dt; const t = G.relaxed ? R.zero : S.elapsed - S.runStart; pano.pov = { ...R.poses[2], yaw: norm(R.poses[2].yaw + spin(t)) }; }
  if (S.run === 5) {
    const k = keys, d = 70 * dt; if (k.a) pano.pov.yaw = norm(pano.pov.yaw - d); if (k.d) pano.pov.yaw = norm(pano.pov.yaw + d);
    if (R.anim) { const a = R.anim; a.t += dt * 1000 / (calm.matches ? 120 : 380); pano.k = easeInOutCubic(Math.min(1, a.t)); if (a.t >= 1) { pano.A = tex(a.f); pano.offA = a.f.off; pano.B = null; pano.k = 0; R.frame = a.n; R.anim = null; } }
  }
}
const left = () => S.runStart + RUN_LIMITS[S.run - 1] - S.elapsed;
function loop(t) {
  requestAnimationFrame(loop); const dt = Math.max(0, (t - last) / 1000); last = t;
  if (mode === 'round' && S) { if (dt > .5) for (let d = dt; d > 0 && S && S.phase !== 'locked'; d -= .25) tick(Math.min(.25, d), true); else tick(dt); if (S) hud(S); }
  else if (['home', 'panel'].includes(mode) && !calm.matches) pano && (pano.pov.yaw = norm(pano.pov.yaw + Math.min(dt, .1) * 3));
  if (pano && mode !== 'reveal' && mode !== 'final') pano.draw(); if (mode === 'round') gmap.draw(); if (mode === 'reveal') { animReveal(t); rmap.draw(); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'round' && S && R) R.left = true; });
let hudKey = '';
function hud(s) {
  const l = Math.max(0, Math.ceil(s.runStart + RUN_LIMITS[s.run - 1] - s.elapsed)), up = scoreRound(0, s.run, s.elapsed), max = G?.relaxed ? up.base + up.runBonus : up.total;
  const p = Math.round((s.elapsed - s.runStart) / RUN_LIMITS[s.run - 1] * 100), key = [l, max, p, s.run, s.phase, G?.i, G?.relaxed].join(); if (key === hudKey) return; hudKey = key;
  $('rings').innerHTML = RUNS.map((n, i) => `<span class="ring ${i + 1 < s.run ? 'done' : i + 1 === s.run ? 'now' : ''}" style="${i + 1 === s.run ? `--p:${100 - p}%` : ''}"><b>${i + 1}</b></span>`).join(''); $('rings').setAttribute('aria-label', `Stage ${s.run} of 5, ${RUNS[s.run - 1]}`);
  $('runname').textContent = RUNS[s.run - 1]; $('clock').textContent = G?.relaxed ? '∞' : `0:${String(l).padStart(2, '0')}`; $('clock').classList.toggle('hot', !G?.relaxed && l <= 5 && s.phase === 'playing');
  $('upto').textContent = `up to ${fmt(max)} points`; $('pts').textContent = `${fmt((G?.res || []).reduce((a, r) => a + r.total, 0))} pts`;
  show('zoom', s.run < 5); $('cost').textContent = s.run < 5 ? `−${fmt(RUN_BONUS[s.run - 1] - RUN_BONUS[s.run])}` : '';
}
function cueText(t) { const c = $('cue'); c.textContent = t; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); }
function cue(i) { cueText(CUES[i]); if (!save.played) $('credit').dataset.help = $('credit').dataset.help || '', $('rtheme').textContent = (S.run === 5 && !R?.byN ? 'Drag to look around.' : HELP[i]); }
const canLock = () => S && pin && ['playing', 'moving'].includes(S.phase);
function lockLabel() { $('lock').disabled = !pin; $('lock').textContent = pin ? 'Lock guess' : 'Place your pin'; $('mapToggle').textContent = pin ? 'Map ✓' : 'Map'; }
function setPin(p) {
  if (mode !== 'round' || (S && S.phase === 'locked')) return; pin = p; lockLabel(); Sound.tap(); const o = { ...p, color: '#0B4FBF', dy: calm.matches ? 0 : 24 }; gmap.pins = [o];
  const t0 = performance.now(), f = t => { const k = Math.min(1, (t - t0) / 180); o.dy = calm.matches ? 0 : 24 * (1 - k) * (k > .6 ? .5 : 1); gmap.dirty = true; if (k < 1) requestAnimationFrame(f); else o.dy = 0; }; requestAnimationFrame(f);
}
const lock = () => { if (canLock()) { Sound.lock(); document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash'); send({ type: 'LOCK' }); } };
const skip = () => { if (S && S.phase === 'playing' && S.run < 5) send({ type: 'SKIP' }); };

/* ---------- end of a round ---------- */
function endRound() {
  Sound.play(0); const sp = R.spec, ans = { lat: sp.lat, lng: sp.lng }, km = pin ? haversineKm(pin, ans) : null, sc = pin ? scoreRound(km, S.run, S.elapsed) : { base: 0, runBonus: 0, speed: 0, total: 0 };
  if (G.relaxed) { sc.total -= sc.speed; sc.speed = 0; }
  const res = { roundId: sp.id, run: S.run, elapsed: Math.round(S.elapsed * 10) / 10, distanceKm: km, guess: pin, ...sc, leftTab: R.left };
  G.res.push(res); if (G.kind === 'daily') store(); save.played = true; store(); const s = S; S = null; $('menu').close(); reveal(res, sp, s.timedOut);
}
const VERD = [[1, 'On the doorstep'], [50, 'Right town'], [500, 'Good neighborhood'], [2000, 'Warm-ish'], [1e9, 'Wrong postcard']];
const badgeOf = r => r.distanceKm == null ? '' : r.run === 1 && r.distanceKm < 50 ? 'First sight!' : r.elapsed < 10 && r.distanceKm < 500 ? 'Ice cold' : r.run === 5 && r.distanceKm < 1 ? 'Worth the walk' : '';
const dist = km => km == null ? 'No guess' : km < 1 ? `${Math.round(km * 1000)} m away` : `${fmt(km)} km away`;
let rv = null;
async function reveal(res, sp) {
  const g = G; await iris(false, 450); if (G !== g) return; screen('reveal'); const ans = { lat: sp.lat, lng: sp.lng }; rmap.reset(); rmap.pins = [{ ...ans, color: '#D9302C' }];
  show('badge', false); $('verdict').textContent = res.guess ? VERD.find(v => res.distanceKm < v[0])[1] : 'The bus left without you.'; $('place').textContent = [sp.city, sp.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
  $('fact').textContent = [sp.street && `You were on ${sp.street}.`, sp.fact].filter(Boolean).join(' ');
  $('src').innerHTML = `Photo by ${esc(sp.by)}${sp.when ? ', ' + esc(sp.when) : ''}, via Mapillary and <a target="_blank" rel="noopener" href="${esc('https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(sp.file.replace(/ /g, '_')))}">Wikimedia Commons</a>, <a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, resized.${res.leftTab ? ' You left the street during this round.' : ''}`;
  $('next').textContent = g.kind === 'practice' ? 'Next street' : g.i + 1 < g.ids.length ? 'Next street' : 'See your score';
  bars(res, 0); $('dist').textContent = res.guess ? '0 km' : 'No pin placed'; const panel = innerWidth > 700;
  const both = rmap.fit(res.guess ? [res.guess, ans] : [ans], res.guess ? 5 : 3, panel ? .5 : .42); if (!panel) both.cy += rmap.cv.clientHeight * .24 / (rmap.base() * 2 ** both.z); else both.cx -= 190 / (rmap.base() * 2 ** both.z);
  rmap.go(both); if (res.guess) rmap.pins.push({ ...res.guess, color: '#0B4FBF' }); rv = { t0: performance.now(), res, ans, stage: 0, both, n: 0 }; if (res.guess) Sound.line(res.distanceKm); else rv.t0 -= 900; $('next').focus({ preventScroll: true });
}
function bars(r, k) {
  const part = (a, b) => Math.max(0, Math.min(1, (k - a) / (b - a))), A = r.base * part(0, .34), B = r.runBonus * part(.34, .67), C = r.speed * part(.67, 1);
  $('bars').innerHTML = [['Accuracy', A, 5000, '#6fa3ff'], ['Early stage', B, 3500, '#5fd08d'], ['Speed', C, 1500, '#ff9f6b']].map(b => `<div class="bar"><span>${b[0]}</span><i style="--w:${b[1] / b[2] * 100}%;--c:${b[3]}"></i><b>${fmt(b[1])}</b></div>`).join('') + `<div class="bar sum"><span>Total</span><b>${fmt(A + B + C)} points</b></div>`;
}
function animReveal(t) {
  if (!rv || rv.done) return; const q = calm.matches ? 9 : 1, e = (t - rv.t0) * q, r = rv.res;
  if (e < 900 && r.guess) { const k = easeInOutCubic(Math.max(0, e / 900)); rmap.line = { a: r.guess, b: rv.ans, k }; $('dist').textContent = dist(r.distanceKm * Math.max(k, .001)); rmap.dirty = true; return; }
  if (rv.stage === 0) { rv.stage = 1; if (r.guess) rmap.line = { a: r.guess, b: rv.ans, k: 1 }; $('dist').textContent = r.guess ? dist(r.distanceKm) : 'No pin placed'; rmap.dirty = true; const b = badgeOf(r); if (b) { $('badge').textContent = b; show('badge', true); b === 'First sight!' && Sound.bell(); setTimeout(() => show('badge', false), 2300); } }
  const k = Math.min(1, (e - 900) / 1200), z = 1 - (1 - k) ** 3; bars(r, z); if (Math.floor(k * 18) > rv.n) { rv.n = Math.floor(k * 18); r.total && Sound.count(rv.n); }
  if (k >= 1) { rv.done = true; if (r.total) Sound.chord(r.total / 10000); }
}
function next() {
  if (rv && !rv.done) { rv.t0 = -1e7; return; } rv = null; show('badge', false); const g = G; g.i++;
  if (g.kind === 'practice') { save.practiced.push(g.ids[g.i - 1]); store(); if (g.i >= g.ids.length) g.ids.push(...practiceIds(g.ids.at(-1))); return playRound(); }
  if (g.i < g.ids.length) return playRound();
  if (g.kind === 'daily') finishDaily(); if (g.kind === 'archive') { save.archive[g.day] = Math.max(save.archive[g.day] || 0, sum(g.res)); store(); } finalScreen();
}
const sum = r => r.reduce((a, x) => a + x.total, 0);
function finishDaily() {
  const d = G.day, s = save.streak; if (s.lastDate === d || save.dailies[d].length < 5) return; s.current = s.lastDate === addDays(d, -1) ? s.current + 1 : 1; s.best = Math.max(s.best, s.current); s.lastDate = d; save.best = Math.max(save.best, sum(save.dailies[d])); store();
}

/* ---------- final score ---------- */
const mark = r => (r.distanceKm == null ? '⚫' : r.distanceKm < 50 ? '🔵' : r.distanceKm < 500 ? '🟢' : r.distanceKm < 2000 ? '🟡' : '🔴') + r.run;
let fmapObj;
function finalScreen() {
  mode = 'final'; const g = G, t = sum(g.res), n = dayNo(g.day) + 1, text = `ZoomGuessr #${n} · ${fmt(t)} / 50,000 · ${rankOf(t)}\n${g.res.map(mark).join(' ')}`; screen('final');
  $('finalbody').innerHTML = `<h2>${esc(DATA.days[n - 1].theme)}</h2><p>Game ${n}, ${pretty(g.day)}${g.kind === 'archive' ? ', from the archive' : g.kind === 'admin' ? ', admin preview (not saved)' : ''}</p>
    <div class="total">${fmt(t)}</div><p>out of 50,000</p><div class="rank">${rankOf(t)}</div>
    <div class="fmap"><canvas id="fmap" tabindex="0" aria-label="Map of all five streets and your guesses"></canvas></div>
    <div class="cards">${g.res.map((r, i) => { const s = decode(r.roundId); return `<div class="card"><b>${i + 1}</b><div>${esc([s.city, s.country].filter(Boolean).join(", "))}<small>${r.why === 'reload' ? 'Page was reloaded mid-round' : `${dist(r.distanceKm)}, stage ${r.run}, ${Math.round(r.elapsed)} s${r.leftTab ? ', left the street' : ''}`}</small></div><strong>${fmt(r.total)}</strong></div>`; }).join('')}</div>
    <h3>Share</h3><p class="share" id="sharetext">${esc(text)}</p><p><small>The number is the stage you guessed in. 🔵 under 50 km, 🟢 under 500, 🟡 under 2,000, 🔴 farther, ⚫ no guess.</small></p>
    <div class="row"><button class="sign" id="copy">Copy result</button>${g.kind !== 'daily' ? '<button class="sign" id="replay">Play it again</button>' : ''}<button class="sign" id="fhome">Home</button></div>`;
  fmapObj?.ro.disconnect(); fmapObj = new GeoMap($('fmap')); const pts = [];
  g.res.forEach((r, i) => { const s = decode(r.roundId); pts.push(s); if (r.guess) fmapObj.pins.push({ ...r.guess, color: '#0B4FBF', text: String(i + 1) }); fmapObj.pins.push({ lat: s.lat, lng: s.lng, color: '#D9302C', text: String(i + 1) }); }); fmapObj.go({ cx: .5, cy: .42, z: 0 });
  const f = () => { if (mode === 'final') { fmapObj.draw(); requestAnimationFrame(f); } }; f();
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('sharetext')); $('copy').textContent = 'Press Ctrl or ⌘ + C'; } };
  if ($('replay')) $('replay').onclick = () => startGame(g.kind, g.day, g.ids); $('fhome').onclick = home;
}

/* ---------- home and side pages ---------- */
function screen(n) { mode = n; document.body.dataset.s = n; for (const s of ['home', 'round', 'reveal', 'final', 'panel']) show(s, s === n); if (n !== 'round') { show('wait', false); show('count', false); } }
let homeTex;
async function home() {
  G = null; S = null; R = null; rv = null; Sound.play(0); if ($('menu').open) $('menu').close(); screen('home'); const t = today(), n = dayNo(t), d = DATA.days[n], done = d && save.dailies[t]?.length >= 5, before = t < DATA.days[0].d, p = $('play');
  $('todayline').textContent = d ? `Game ${n + 1}, ${pretty(t)}: ${d.theme}` : before ? `The first game opens ${pretty(DATA.days[0].d)}` : 'The season is complete'; p.hidden = before;
  p.textContent = d ? done ? 'See today’s result' : save.started[t] ? 'Continue today’s game' : 'Play today’s game' : 'Open the archive'; p.onclick = () => d ? startGame('daily', t, d.r) : archive();
  const s = save.streak, cur = s.lastDate >= addDays(t, -1) ? s.current : 0; $('stats').innerHTML = [['Streak', cur], ['Best streak', s.best], ['Best score', fmt(save.best)]].map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join(''); clockHome();
  pano.k = 0; pano.B = null; pano.offA = 0; if (!homeTex) try { homeTex = await loadImage(`s/${DATA.img[DATA.home.id]}.webp`); } catch { return; } if (mode !== 'home') return;
  pano.free(pano.A); pano.A = pano.texture(homeTex); pano.pov = { yaw: DATA.home.yaw, pitch: 4, fov: 88 }; iris(true, 700);
}
function clockHome() {
  if (mode !== 'home') return; const t = today(), m = local(addDays(t, 1)) - new Date(), n = dayNo(t); if (home.day && home.day !== t) { home.day = t; return home(); } home.day = t;
  $('nextline').textContent = n < 0 ? (t > DATA.days.at(-1).d ? 'Every street is still open in the archive and practice.' : '') : n + 1 < DATA.days.length ? (save.dailies[t]?.length >= 5 ? `Next game in ${Math.floor(m / 36e5)} h ${Math.floor(m / 6e4) % 60} min` : DATA.days[n].hook) : 'This is the last game of the season.';
}
setInterval(clockHome, 15000);
function sheet(html) { screen('panel'); $('panelbody').innerHTML = html; $('panel').scrollTop = 0; $('panelbody').querySelectorAll('[data-home]').forEach(b => b.onclick = home); }
const homeBtn = '<div class="row"><button class="sign small" data-home>Home</button></div>';
function dayGrid(days, kind) {
  return `<div class="days">${days.map(d => { const n = dayNo(d.d) + 1, r = save.dailies[d.d], sc = r?.length >= 5 ? sum(r) : save.archive[d.d]; return `<button class="day ${d.d === today() ? 'today' : ''}" data-day="${d.d}"><small>${n}. ${pretty(d.d)}</small><span>${esc(d.theme)}</span><em>${kind === 'admin' ? '' : sc != null ? fmt(sc) : ''}</em></button>`; }).join('')}</div>`;
}
const wireDays = kind => $('panelbody').querySelectorAll('[data-day]').forEach(b => b.onclick = () => startGame(kind, b.dataset.day, DATA.days[dayNo(b.dataset.day)].r));
function archive() {
  const past = DATA.days.filter(d => d.d < today()).reverse(); sheet(`<h2>Archive</h2><p>Play any past game. Archive games don’t change your streak.</p>${homeBtn}${past.length ? dayGrid(past, 'archive') : '<p>Nothing here yet. Today’s game joins the archive tomorrow.</p>'}`); wireDays('archive');
}
/** Practice uses its own streets plus every daily that has already passed, so it never spoils a future game. */
function practiceIds(avoid) { const all = [...DATA.practice, ...DATA.days.filter(d => d.d < today()).flatMap(d => d.r)]; let pool = all.filter(x => !save.practiced.includes(x)); if (!pool.length) { save.practiced = []; pool = all; } const p = pool.filter(x => x !== avoid); if (!p.length) return pool; for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[p[i], p[j]] = [p[j], p[i]]; } return p; }
function practice() {
  sheet(`<h2>Practice</h2><p>Endless streets that aren’t in any upcoming game. Nothing here changes your streak.</p><p><label><input type="checkbox" id="relaxed" ${save.relaxed ? 'checked' : ''}>Relaxed: no timer and no speed bonus</label></p><div class="row"><button class="sign big" id="pgo">Start practice</button><button class="sign" data-home>Home</button></div>`);
  $('relaxed').onchange = e => { save.relaxed = e.target.checked; store(); }; $('pgo').onclick = () => startGame('practice', '', practiceIds());
}
function how() {
  sheet(`<h2>How to play</h2><p>You’re somewhere on a real street. Drop a pin on the map where you think it is. You get one guess per street and five streets per game.</p>
  <p>You start zoomed in on a single sign. When the time runs out the camera zooms out by itself, or you can zoom out early. You can’t go back.</p>
  <h3>The five stages</h3><div class="how"><b>1</b><b>Stage</b><b>Time</b><b>Bonus</b>${RUNS.map((n, i) => `<b>${i + 1}</b><span>${n}</span><span>${RUN_LIMITS[i]} s</span><span>${fmt(RUN_BONUS[i])}</span>`).join('')}</div>
  <h3>Points</h3><p>A perfect round is 10,000: up to 5,000 for accuracy, 3,500 for guessing in an early stage and 1,500 for speed. Both bonuses shrink quickly when your pin is far off, so wild fast guesses don’t pay.</p>
  <h3>Keys</h3><p><b>Space</b> zooms out. <b>Enter</b> locks your guess or continues. <b>M</b> opens the big map. In the walk, <b>W</b> and <b>S</b> move, <b>A</b> and <b>D</b> or dragging looks around, and <b>R</b> takes you back to the start. <b>Esc</b> opens the menu, but the clock keeps running.</p>
  <p>If you reload the page during a round, that round scores zero.</p>${homeBtn}`.replace('<b>1</b><b>Stage</b>', '<b></b><b>Stage</b>'));
}
const soundForm = () => `<label class="sl">Music<input type="range" id="vm" min="0" max="1" step=".05" value="${save.settings.music}"></label><label class="sl">Effects<input type="range" id="ve" min="0" max="1" step=".05" value="${save.settings.effects}"></label><p><label><input type="checkbox" id="mu" ${save.settings.muted ? 'checked' : ''}>Mute everything</label></p>`;
function wireSound() { $('vm').oninput = e => { save.settings.music = +e.target.value; applySound(); store(); }; $('ve').oninput = e => { save.settings.effects = +e.target.value; applySound(); store(); }; $('ve').onchange = () => { Sound.start(); Sound.tap(); }; $('mu').onchange = e => { save.settings.muted = e.target.checked; applySound(); store(); }; }
function sound() { sheet(`<h2>Sound</h2>${soundForm()}${homeBtn}`); wireSound(); }
function credits() { sheet(`<h2>Credits</h2><p>Street photos were taken by Mapillary contributors and shared through Wikimedia Commons under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. They were resized and cropped at the top and bottom. The photographer is named under every street, and each result links to the original photo.</p><p>Street names come from © OpenStreetMap contributors. The world map uses Natural Earth data, which is in the public domain. The typeface is Overpass.</p>${homeBtn}`); }

/* ---------- admin ---------- */
async function hash(pw) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']), b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(DATA.admin.salt), iterations: DATA.admin.n }, k, 256); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function adminPage() {
  if (!admin) {
    sheet(`<h2>Admin mode</h2><p>Enter the password to play any game, including ones that haven’t opened yet.</p><form id="af"><div class="row"><input type="password" id="pw" autocomplete="off" aria-label="Admin password"><button class="sign" type="submit">Unlock</button></div><p class="err" id="ae" role="alert"></p></form>${homeBtn}`);
    $('pw').focus(); $('af').onsubmit = async e => { e.preventDefault(); const ok = await hash($('pw').value.trim()).catch(() => '') === DATA.admin.hash; if (!ok) { $('ae').textContent = 'That password isn’t right.'; $('pw').select(); return; } admin = true; try { sessionStorage.setItem('zg.admin', '1'); } catch { } adminPage(); }; return;
  }
  const t = today(), up = DATA.days.filter(d => d.d > t), old = DATA.days.filter(d => d.d <= t);
  sheet(`<h2>Admin mode</h2><p>Play any of the ${DATA.days.length} games. Scores here aren’t saved, so your streak and your real try on the day stay untouched.</p><div class="row"><button class="sign small" id="alock">Lock admin mode</button><button class="sign small" data-home>Home</button></div><h3>Coming up (${up.length})</h3>${up.length ? dayGrid(up, 'admin') : '<p>No games left to open.</p>'}<h3>Already open (${old.length})</h3>${dayGrid(old, 'admin')}`);
  wireDays('admin'); $('alock').onclick = () => { admin = false; try { sessionStorage.removeItem('zg.admin'); } catch { } home(); };
}
function menu() {
  const m = $('menu'); if (m.open) return m.close(); m.innerHTML = `<h2>Menu</h2><p>The clock is still running.</p>${soundForm()}<button class="sign" id="mres">Back to the street</button><button class="sign" id="mquit">Leave this game</button>`; wireSound(); $('mres').onclick = () => m.close(); $('mquit').onclick = home; m.showModal();
}

/* ---------- input ---------- */
const keys = {};
const map = { w: 'w', ArrowUp: 'w', s: 's', ArrowDown: 's', a: 'a', ArrowLeft: 'a', d: 'd', ArrowRight: 'd' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('menu').open) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, focus = document.activeElement?.matches?.('button:focus-visible,a:focus-visible,input');
  if (mode === 'round') {
    if (k === 'Escape') { e.preventDefault(); return menu(); } if (focus && (k === ' ' || k === 'Enter')) return;
    if (k === ' ') { e.preventDefault(); if (!e.repeat) skip(); } else if (k === 'Enter') { e.preventDefault(); if (!e.repeat) lock(); } else if (k === 'm') bigMap();
    else if (S?.run === 5) { const d = map[k]; if (d) { e.preventDefault(); keys[d] = true; if (d === 'w') walkDir(1); if (d === 's') walkDir(-1); } else if (k === 'r') backToStart(); }
  } else if (mode === 'reveal' && (k === 'Enter' || k === ' ') && !e.repeat) { if (focus && document.activeElement !== $('next')) return; e.preventDefault(); next(); }
  else if (['panel'].includes(mode) && k === 'Escape') home();
});
addEventListener('keyup', e => { const d = map[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (d) keys[d] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function backToStart() { if (!R?.home) return; if (R.frame !== 0) walkTo(0); pano.pov = { ...R.home }; }
const bigMap = () => { $('guess').classList.toggle('open'); $('guess').dataset.pin = $('guess').classList.contains('open') ? '1' : ''; };
function wire() {
  const cv = $('pano'); let dr = null; cv.onpointerdown = e => { if (innerWidth <= 700 && $('guess').classList.contains('open')) bigMap(); if (S?.run === 5 && S.phase === 'playing') { dr = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); } };
  cv.onpointermove = e => { if (!dr || !S || S.run !== 5) return; const k = pano.pov.fov / innerWidth * (innerWidth < 700 ? .75 : 1); pano.pov.yaw = norm(pano.pov.yaw - (e.clientX - dr[0]) * k); pano.pov.pitch = Math.max(-18, Math.min(32, pano.pov.pitch + (e.clientY - dr[1]) * k)); dr = [e.clientX, e.clientY]; }; cv.onpointerup = cv.onpointercancel = () => dr = null;
  cv.addEventListener('wheel', e => { if (S?.run === 5) { e.preventDefault(); pano.pov.fov = Math.max(35, Math.min(95, pano.pov.fov * 1.0015 ** e.deltaY)); } }, { passive: false });
  const gu = $('guess'), wide = () => innerWidth > 700; gu.onpointerenter = e => { if (e.pointerType === 'mouse' && wide()) gu.classList.add('open'); }; gu.onpointerleave = e => { if (e.pointerType === 'mouse' && wide() && !gu.dataset.pin) gu.classList.remove('open'); };
  $('gmap').addEventListener('focus', () => { if ($('gmap').matches(':focus-visible')) gu.classList.add('open'); });
  $('zin').onclick = () => gmap.zoomBy(1.7); $('zoutb').onclick = () => gmap.zoomBy(1 / 1.7); $('bigmap').onclick = $('mapToggle').onclick = bigMap; $('lock').onclick = lock; $('zoom').onclick = skip; $('fwd').onclick = () => walkDir(1); $('back').onclick = () => walkDir(-1); $('home0').onclick = backToStart; $('next').onclick = next; $('menuBtn').onclick = menu;
  $('home').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { Sound.start(); ({ archive, practice, how, sound, admin: adminPage, credits })[b.dataset.go](); });
}

/* ---------- start ---------- */
(async () => {
  applySound(); try { pano = new Pano($('pano')); } catch { document.body.dataset.s = 'home'; $('todayline').textContent = 'This browser can’t show 360° photos because WebGL is off. Try another browser.'; show('play', false); return; }
  gmap = new GeoMap($('gmap'), setPin); rmap = new GeoMap($('rmap')); wire();
  try { [DATA, ROUNDS] = await Promise.all(['data/days.json', 'data/rounds.json'].map(u => fetch(u).then(r => { if (!r.ok) throw 0; return r.json(); }))); } catch { $('todayline').textContent = 'The game didn’t load. Reload the page to try again.'; show('play', false); return; }
  WORLD.load().then(() => { gmap.dirty = rmap.dirty = true; }); pano.onrestore = home; home(); requestAnimationFrame(loop);
  window.zg = { state: () => ({ mode, S, G, pin, cam, pov: pano.pov, frame: R?.frame, walk: R?.byN?.size })};
})();
}
