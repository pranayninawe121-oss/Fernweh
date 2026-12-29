// Draws the lit 3D earth with WebGL. app.js draws routes and prices on top. Returns null where WebGL 2 is missing.
window.makeEarth = (cv, changed) => {
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false }); if (!gl) return null;
  const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
  const FS = `#version 300 es
precision highp float; uniform vec2 c, mid; uniform float R, H, zoom, night; uniform sampler2D day, relief; out vec4 o;
const float PI = 3.14159265;
void main(){
  vec2 p = vec2(gl_FragCoord.x - c.x, (H - gl_FragCoord.y - c.y) * -1.) / R; float d = length(p), px = 1.5 / R;
  vec3 L = normalize(vec3(-.5, .62, .72));
  vec3 air = mix(vec3(.62, .84, 1.), vec3(.30, .52, 1.), night);
  float side = clamp(dot(normalize(vec3(p, .35)), L) * .7 + .45, 0., 1.);
  float glow = exp(-max(d - 1., 0.) * 17.) * .85 * side * step(1. - px, d);
  if (d > 1.) { o = vec4(air * glow, glow * .9); return; }
  float z = sqrt(max(0., 1. - d * d)); vec3 n = vec3(p, z);
  float la = mid.y, lo = mid.x;
  vec3 C = vec3(cos(la) * cos(lo), cos(la) * sin(lo), sin(la)), E = vec3(-sin(lo), cos(lo), 0.), N = vec3(-sin(la) * cos(lo), -sin(la) * sin(lo), cos(la));
  vec3 P = n.x * E + n.y * N + n.z * C;
  vec2 uv = vec2(atan(P.y, P.x) / (2. * PI) + .5, .5 - asin(clamp(P.z, -1., 1.)) / PI), w = vec2(fract(uv.x + .5), uv.y);
  vec2 ax = dFdx(uv), bx = dFdx(w), ay = dFdy(uv), by = dFdy(w); vec2 gx = abs(ax.x) < abs(bx.x) ? ax : bx, gy = abs(ay.x) < abs(by.x) ? ay : by;
  vec3 k = textureGrad(day, uv, gx, gy).rgb; vec3 r = textureGrad(relief, uv, gx, gy).rgb;
  float s = 1. / 2048.; float hx = textureGrad(relief, uv + vec2(s, 0.), gx, gy).r - textureGrad(relief, uv - vec2(s, 0.), gx, gy).r, hy = textureGrad(relief, uv + vec2(0., s), gx, gy).r - textureGrad(relief, uv - vec2(0., s), gx, gy).r;
  vec3 east = normalize(vec3(-P.y, P.x, 1e-5)), north = cross(P, east), b = -(east * hx - north * hy) * 1.7 * (1. - r.b);
  vec3 bn = normalize(n + vec3(dot(b, E), dot(b, N), dot(b, C)));
  float flat_ = dot(n, L), lit = smoothstep(-.35, .95, flat_), bump = dot(bn, L) - flat_;
  float cloudy = clamp(1.7 - zoom * .55, 0., 1.);
  float cl = smoothstep(.25, .95, r.g) * cloudy, sh = smoothstep(.25, .95, textureGrad(relief, uv + vec2(.004, -.004), gx, gy).g) * cloudy;
  k *= 1. - sh * .28; k = k * (mix(.30, 1.16, lit) + bump * .9);
  vec3 hv = normalize(L + vec3(0., 0., 1.)); k += vec3(1., .96, .86) * r.b * pow(max(dot(n, hv), 0.), 46.) * .42;
  k = mix(k, vec3(mix(.42, 1.04, lit)), cl * .86);
  k = mix(k, k * vec3(.52, .60, .86), night * .75);
  float rim = pow(1. - z, 2.6); k = mix(k, air * mix(.45, 1.08, lit), rim * .78);
  float edge = 1. - smoothstep(1. - px, 1., d); vec4 rest = vec4(air * glow, glow * .9);
  o = mix(rest, vec4(k, 1.), edge);
}`;
  const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  let u, ready = 0, lost = false;
  const setup = () => {
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    u = Object.fromEntries(['c', 'mid', 'R', 'H', 'zoom', 'night', 'day', 'relief'].map(k => [k, gl.getUniformLocation(pr, k)])); gl.uniform1i(u.day, 0); gl.uniform1i(u.relief, 1); ready = 0;
    ['earth.jpg', 'relief.jpg'].forEach((src, i) => {
      const im = new Image(); im.onload = () => {
        if (gl.isContextLost()) return; let from = im; const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if (im.width > max) { from = document.createElement('canvas'); from.width = max; from.height = max / 2; from.getContext('2d').drawImage(im, 0, 0, max, max / 2); }
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        ready++; changed();
      }; im.src = src;
    });
  };
  try { setup(); } catch (e) { console.error(e); return null; }
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; ready = 0; changed(); });
  cv.addEventListener('webglcontextrestored', () => { lost = false; setup(); });
  let last = '';
  return {
    get ready() { return ready === 2 && !lost; },
    draw(W, H, dpr, cx, cy, R, mid, zoom, night) {
      const key = [W, H, dpr, cx, cy, R, mid, zoom, night].join(); if (key === last || lost || ready < 2) return; last = key;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.c, cx * dpr, cy * dpr); gl.uniform1f(u.R, R * dpr); gl.uniform1f(u.H, cv.height); gl.uniform2f(u.mid, mid[0] * Math.PI / 180, mid[1] * Math.PI / 180); gl.uniform1f(u.zoom, zoom); gl.uniform1f(u.night, night);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
};
