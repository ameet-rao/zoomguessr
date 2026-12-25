// World map drawn on a canvas from Natural Earth outlines (public domain). No tiles, no map key.
const MERC = {
  x: lng => (lng + 180) / 360,
  y: lat => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); },
  lat: y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI,
  lng: x => ((x * 360 - 180 + 540) % 360 + 360) % 360 - 180,
};
const WORLD = { ready: null, land: null };
WORLD.load = () => WORLD.ready ||= fetch('data/world.json').then(r => r.json()).then(w => {
  const K = 1000, path = rs => { const p = new Path2D(); for (const r of rs) { for (let i = 0; i < r.length; i += 2) p[i ? 'lineTo' : 'moveTo'](MERC.x(r[i]) * K, MERC.y(r[i + 1]) * K); } return p; };
  WORLD.land = path(w.c.flatMap(c => c[4].map(r => [...r, r[0], r[1]]))); WORLD.lakes = path(w.l); WORLD.states = path(w.s);
  WORLD.names = w.c.map(c => ({ n: c[0], x: MERC.x(c[1]), y: MERC.y(c[2]), r: c[3] })).sort((a, b) => a.r - b.r);
  WORLD.places = w.p.map(p => ({ n: p[0], x: MERC.x(p[1]), y: MERC.y(p[2]), r: p[3], cap: p[4] }));
});

class GeoMap {
  constructor(canvas, onpin) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.onpin = onpin;
    this.cx = .5; this.cy = .4; this.z = 0; this.pins = []; this.line = null; this.dirty = true; this.pt = new Map();
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, 2 ** (-e.deltaY * (e.ctrlKey ? .012 : .0028))); }, { passive: false });
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); this.pt.set(e.pointerId, [e.offsetX, e.offsetY]); if (this.pt.size === 1) { this.moved = 0; } else this.moved = 99; });
    canvas.addEventListener('pointermove', e => {
      const o = this.pt.get(e.pointerId); if (!o) return; const n = [e.offsetX, e.offsetY], S = this.size();
      if (this.pt.size === 2) {
        const q = [...this.pt.entries()].find(k => k[0] !== e.pointerId)[1], d0 = Math.hypot(o[0] - q[0], o[1] - q[1]), d1 = Math.hypot(n[0] - q[0], n[1] - q[1]);
        if (d0 > 5) this.zoomAt((n[0] + q[0]) / 2, (n[1] + q[1]) / 2, d1 / d0);
      }
      const part = 1 / this.pt.size; this.moved += Math.hypot(n[0] - o[0], n[1] - o[1]);
      if (this.moved > 6) this.pan(-(n[0] - o[0]) * part / S, -(n[1] - o[1]) * part / S);
      this.pt.set(e.pointerId, n);
    });
    const up = e => { if (!this.pt.delete(e.pointerId)) return; if (e.type === 'pointerup' && this.moved <= 6 && this.onpin) this.onpin(this.at(e.offsetX, e.offsetY)); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('keydown', e => {
      const S = this.size(), k = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }[e.key];
      if (k) this.pan(k[0] / S, k[1] / S); else if (e.key === '+' || e.key === '=') this.zoomBy(1.6); else if (e.key === '-') this.zoomBy(1 / 1.6);
      else if (e.key === ' ' && this.onpin) this.onpin(this.at(this.cv.clientWidth / 2, this.cv.clientHeight / 2)); else return;
      e.preventDefault(); e.stopPropagation();
    });
    for (const n of ['focus', 'blur']) canvas.addEventListener(n, () => this.dirty = true);
    this.ro = new ResizeObserver(() => { this.dirty = true; this.clamp(); this.draw(); }); this.ro.observe(canvas);
  }
  base() { return Math.max(this.cv.clientWidth, this.cv.clientHeight * 1.15, 200); }
  size() { return this.base() * 2 ** this.z; }                     // width of the whole world in px
  clamp() {
    this.z = Math.max(0, Math.min(8, this.z)); this.cx = ((this.cx % 1) + 1) % 1;
    const h = this.cv.clientHeight / 2 / this.size(); this.cy = h > .5 ? .5 : Math.max(h, Math.min(1 - h, this.cy)); this.dirty = true;
  }
  pan(dx, dy) { this.cx += dx; this.cy += dy; this.clamp(); }
  zoomAt(px, py, k) {
    const w = this.cv.clientWidth / 2, h = this.cv.clientHeight / 2, S = this.size(), x = this.cx + (px - w) / S, y = this.cy + (py - h) / S;
    this.z = Math.max(0, Math.min(8, this.z + Math.log2(k))); const T = this.size(); this.cx = x - (px - w) / T; this.cy = y - (py - h) / T; this.clamp();
  }
  zoomBy(k) { this.zoomAt(this.cv.clientWidth / 2, this.cv.clientHeight / 2, k); }
  at(px, py) { const S = this.size(); return { lat: MERC.lat(this.cy + (py - this.cv.clientHeight / 2) / S), lng: MERC.lng(this.cx + (px - this.cv.clientWidth / 2) / S) }; }
  reset() { this.cx = .5; this.cy = .4; this.z = 0; this.pins = []; this.line = null; this.clamp(); }
  /** View that shows every given point with some margin. */
  fit(pts, maxZ = 6, pad = .62) {
    const x0 = MERC.x(pts[0].lng), xs = pts.map(p => { let d = MERC.x(p.lng) - x0; d -= Math.round(d); return x0 + d; }), ys = pts.map(p => MERC.y(p.lat));
    const a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), B = this.base();
    const z = Math.log2(Math.min(this.cv.clientWidth * pad / Math.max(b - a, 1e-5), this.cv.clientHeight * pad / Math.max(d - c, 1e-5)) / B);
    return { cx: (a + b) / 2, cy: (c + d) / 2, z: Math.max(0, Math.min(maxZ, z)) };
  }
  go(v) { this.cx = v.cx; this.cy = v.cy; this.z = v.z; this.clamp(); }
  draw() {
    const c = this.cv, g = this.g, w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h || !WORLD.land) return; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); this.dirty = true; }
    if (!this.dirty) return; this.dirty = false;
    const S = this.size(), K = S / 1000; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#9CC8E8'; g.fillRect(0, 0, w, h);
    const X = (x, o) => (x + o - this.cx) * S + w / 2, Y = y => (y - this.cy) * S + h / 2, wraps = [-1, 0, 1].filter(o => X(1, o) > 0 && X(0, o) < w);
    for (const o of wraps) {
      g.setTransform(d * K, 0, 0, d * K, d * X(0, o), d * Y(0)); g.fillStyle = '#F4F1E6'; g.fill(WORLD.land, 'evenodd');
      if (S > 1500) { g.strokeStyle = '#CFCAB8'; g.lineWidth = .7 / K; g.stroke(WORLD.states); }
      g.fillStyle = '#9CC8E8'; g.fill(WORLD.lakes); g.strokeStyle = '#8C8775'; g.lineWidth = .9 / K; g.lineJoin = 'round'; g.stroke(WORLD.land);
    }
    g.setTransform(d, 0, 0, d, 0, 0); this.labels(g, w, h, S, X, Y, wraps);
    const near = lng => { let x = MERC.x(lng) - this.cx; return (x - Math.round(x)) * S + w / 2; };
    if (this.line) {
      const { a, b, k } = this.line, P = greatCircle(a, b, k); g.lineWidth = 3; g.strokeStyle = '#14171C'; g.setLineDash([8, 6]); g.beginPath(); let px;
      P.forEach((p, i) => { const x = near(p.lng), y = Y(MERC.y(p.lat)); (!i || Math.abs(x - px) > S / 2) ? g.moveTo(x, y) : g.lineTo(x, y); px = x; }); g.stroke(); g.setLineDash([]);
    }
    for (const p of this.pins) this.pin(g, near(p.lng), Y(MERC.y(p.lat)) - (p.dy || 0), p);
    if (this.onpin && c.matches(':focus-visible')) { g.strokeStyle = '#D9302C'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2 - 9, h / 2); g.lineTo(w / 2 + 9, h / 2); g.moveTo(w / 2, h / 2 - 9); g.lineTo(w / 2, h / 2 + 9); g.stroke(); }
  }
  pin(g, x, y, p) {
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.fillStyle = p.color; g.beginPath(); g.arc(x, y - 19, 10, Math.PI * .85, Math.PI * .15); g.lineTo(x, y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y - 19, p.text ? 7 : 3.6, 0, 7); g.fill();
    if (p.text) { g.fillStyle = '#14171C'; g.font = '800 11px Overpass,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.text, x, y - 18.5); }
  }
  labels(g, w, h, S, X, Y, wraps) {
    const boxes = [], put = (t, x, y, sz, col, bold, dot) => {
      g.font = `${bold ? 800 : 600} ${sz}px Overpass,sans-serif`; const tw = g.measureText(t).width, b = [x - tw / 2 - 3, y - sz * .7, x + tw / 2 + 3, y + sz * .7];
      if (b[2] < 0 || b[0] > w || b[3] < 0 || b[1] > h || boxes.some(q => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) return;
      boxes.push(b); g.lineWidth = 3; g.strokeStyle = 'rgba(244,241,230,.9)'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y);
      if (dot) { g.beginPath(); g.arc(x, y + sz * .95, dot, 0, 7); g.fillStyle = '#14171C'; g.fill(); }
    };
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const lv = Math.log2(S / 256);
    for (const o of wraps) {
      for (const c of WORLD.names) if (c.r <= lv * 1.35 + .4) put(c.n, X(c.x, o), Y(c.y), lv > 3.5 ? 15 : 12, '#4A4637', 1);
      if (lv > 2.6) for (const p of WORLD.places) if (p.r <= (lv - 2.4) * 1.7 || (p.cap && lv > 3.4)) put(p.n, X(p.x, o), Y(p.y) - 11, 12, '#14171C', p.cap, p.cap ? 3 : 2);
    }
  }
}
function greatCircle(a, b, k = 1) {
  const R = Math.PI / 180, v = p => [Math.cos(p.lat * R) * Math.cos(p.lng * R), Math.cos(p.lat * R) * Math.sin(p.lng * R), Math.sin(p.lat * R)], A = v(a), B = v(b);
  const w = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))), out = [], N = 64;
  for (let i = 0; i <= N; i++) { const t = i / N * k, s = Math.sin(w) || 1, p = w < 1e-6 ? 1 - t : Math.sin((1 - t) * w) / s, q = w < 1e-6 ? t : Math.sin(t * w) / s, c = A.map((_, j) => p * A[j] + q * B[j]); out.push({ lat: Math.atan2(c[2], Math.hypot(c[0], c[1])) / R, lng: Math.atan2(c[1], c[0]) / R }); }
  return out;
}
