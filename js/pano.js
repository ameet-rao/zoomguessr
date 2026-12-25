// 360° viewer. One street photo wraps the whole view; the camera only ever turns and zooms.
const PANO_TOP = 65, PANO_BOTTOM = -50;             // degrees of the sphere kept in each photo
const norm = h => ((h % 360) + 360) % 360;
/** Signed shortest turn from a to b, so the camera never spins the long way round. */
const turn = (a, b) => ((b - a + 540) % 360 + 360) % 360 - 180;
const easeOutExpo = x => x >= 1 ? 1 : 1 - 2 ** (-10 * x);
const easeInOutCubic = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
/** One frame of a camera move. Field of view is mixed in log space, which looks like an even zoom. */
const mixPov = (a, b, k) => ({
  yaw: norm(a.yaw + turn(a.yaw, b.yaw) * k),
  pitch: a.pitch + (b.pitch - a.pitch) * k,
  fov: Math.exp(Math.log(a.fov) + (Math.log(b.fov) - Math.log(a.fov)) * k),
});

const imageFrom = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image ' + url)); i.src = url; });
/** Loads through fetch so the photo can always be copied to a canvas, whatever frame the page runs in. */
async function loadImage(src) {
  let blob; try { const r = await fetch(src); if (r.ok) blob = await r.blob(); } catch { }
  if (!blob) return imageFrom(src);
  const u = URL.createObjectURL(blob); try { return await imageFrom(u); } finally { URL.revokeObjectURL(u); }
}

class Pano {
  constructor(canvas) {
    this.cv = canvas; this.pov = { yaw: 0, pitch: 0, fov: 90 };
    this.A = this.B = null; this.offA = this.offB = 0; this.k = 0;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('webgl2');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.onrestore && this.onrestore(); });
    this.build();
  }
  build() {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      void main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      uniform sampler2D a,b; uniform vec2 res; uniform float f,yaw,pitch,offA,offB,k; out vec4 o;
      const float PI=3.14159265;
      vec3 s(sampler2D t,float lon,float v){return texture(t,vec2(fract(lon/(2.*PI)+.5),clamp(v,.002,.998))).rgb;}
      void main(){
        vec2 q=gl_FragCoord.xy-res*.5; float cp=cos(pitch),sp=sin(pitch);
        float y=q.y*cp+f*sp, z=f*cp-q.y*sp, lon=atan(q.x,z)+yaw, lat=degrees(atan(y,length(vec2(q.x,z))));
        float v=(${PANO_TOP}.-lat)/${PANO_TOP - PANO_BOTTOM}.;
        vec3 c=s(a,lon+offA,v); if(k>0.) c=mix(c,s(b,lon+offB,v),k);
        float d=max(-v,v-1.); o=vec4(c*(1.-smoothstep(0.,.2,d)*.75),1);
      }`));
    gl.linkProgram(p); gl.useProgram(p);
    this.u = {}; for (const n of ['a', 'b', 'res', 'f', 'yaw', 'pitch', 'offA', 'offB', 'k']) this.u[n] = gl.getUniformLocation(p, n);
    gl.uniform1i(this.u.a, 0); gl.uniform1i(this.u.b, 1);
  }
  texture(src) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  free(t) { if (t) this.gl.deleteTexture(t); }
  draw() {
    const gl = this.gl, c = this.cv; if (!this.A || this.lost) return;
    const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const R = Math.PI / 180;
    // The field of view is measured across the width, but tall phones never see more than 95° up and down.
    const f = Math.max(w / 2 / Math.tan(this.pov.fov * R / 2), h / 2 / Math.tan(95 * R / 2));
    gl.viewport(0, 0, w, h); gl.useProgram(this.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.A);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.B || this.A); gl.activeTexture(gl.TEXTURE0);
    const u = this.u; gl.uniform2f(u.res, w, h); gl.uniform1f(u.f, f);
    gl.uniform1f(u.yaw, turn(0, this.pov.yaw) * R); gl.uniform1f(u.pitch, this.pov.pitch * R);
    gl.uniform1f(u.offA, this.offA * R); gl.uniform1f(u.offB, this.offB * R); gl.uniform1f(u.k, this.B ? this.k : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
