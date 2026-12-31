// The living background of the hero and of the closing: the gradient that the
// styles already draw, moved slowly by a fragment shader in a small canvas over
// it. The styles' gradient is the first paint, and stays when there is no WebGL
// or no GPU behind it, no script or reduced motion. It comes when the page is already usable, runs
// only on screen in a visible tab, and is one thing for the reader: stopping it
// in one place stops it in both.

/** The canvas has this size whatever its place: the picture has no detail to lose, and it is scaled up. Much smaller, and the grain that hides the bands would show. */
const width = 480, height = 300;
const frame = 1000 / 20;

const vertex = 'attribute vec2 at;void main(){gl_Position=vec4(at,0.,1.);}';
/**
 * `still`: where the gradient starts and its slope, from the top. `drift`: how
 * far the movement carries it, and the height under which it starts, so that
 * the header's links keep their background. The mix never leaves the two colors.
 */
const fragment = `precision highp float;
uniform vec3 from, to; uniform vec2 size, still, drift; uniform float time;
void main() {
  vec2 at = vec2(gl_FragCoord.x / ${width}., 1. - gl_FragCoord.y / ${height}.), p = at * size;
  p += .55 * vec2(sin(p.y * 1.9 + time * .23), sin(p.x * 1.5 - time * .19));
  p += .35 * vec2(sin(p.y * 2.6 - time * .17 + 2.), sin(p.x * 2.3 + time * .21 + 4.));
  float wave = .6 * sin(p.x * 1.7 + p.y * 1.1 + time * .13) + .4 * sin(p.y * 2.1 - p.x * .9 - time * .16 + 1.);
  float mixed = still.x + still.y * at.y + drift.x * wave * smoothstep(drift.y, drift.y + .3, at.y);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  gl_FragColor = vec4(mix(from, to, clamp(mixed, 0., 1.)) + grain / 255., 1.);
}`;

/**
 * WebGL drawn by the processor: a background at 20 frames a second would take the
 * page's own frames. `failIfMajorPerformanceCaveat` does not tell, so its name does.
 */
function withoutGPU(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** Draws a section's background at a moment, in seconds. Resolves to nothing if it cannot. */
async function painter(canvas, { still, drift }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl || withoutGPU(gl)) return;
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // Any other question about the program waits for the compiler and holds the page.
  while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await new Promise(resolve => { setTimeout(resolve, 50); });
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'at');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const place = name => gl.getUniformLocation(program, name), size = place('size'), time = place('time');
  gl.uniform2fv(place('still'), still);
  gl.uniform2fv(place('drift'), drift);
  const color = value => value.match(/[\d.]+/g).slice(0, 3).map(part => part / 255);
  return {
    /** The two colors are the theme's: the canvas has them in the styles. */
    dress() {
      const style = getComputedStyle(canvas);
      gl.uniform3fv(place('from'), color(style.backgroundColor));
      gl.uniform3fv(place('to'), color(style.color));
    },
    draw(seconds) {
      gl.uniform2f(size, canvas.clientWidth / 700, canvas.clientHeight / 700);
      gl.uniform1f(time, seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

export function livingBackgrounds() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)');
  const usable = new Promise(resolve => {
    const later = () => (window.requestIdleCallback ?? setTimeout)(resolve);
    if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
  });
  const updates = [];
  let paused = false;
  const update = () => updates.forEach(each => each());
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  return {
    get paused() { return paused; },
    set paused(value) { paused = value; update(); },
    /** `changed` is told whether the section has a background that can move, whenever that or `paused` may have changed. */
    async add(section, look, changed) {
      let paint, timer, seen = false, asked = false, shown = false, seconds = 0;
      const draw = () => paint.draw(seconds);
      const dress = () => { if (paint && shown) { paint.dress(); draw(); } };
      /** Gets the canvas ready. It shows only when it may also move: until then the styles' own background is there. */
      const prepare = async () => {
        asked = true;
        const canvas = document.createElement('canvas');
        Object.assign(canvas, { className: 'living', width, height, ariaHidden: 'true' });
        canvas.addEventListener('webglcontextlost', () => { paint = undefined; canvas.remove(); update(); });
        section.prepend(canvas);
        const ready = await painter(canvas, look);
        if (!ready || !canvas.isConnected) return canvas.remove();
        paint = ready;
        update();
      };
      const next = () => {
        const mine = timer = setTimeout(() => requestAnimationFrame(() => {
          // Stopped since then, and perhaps started again.
          if (timer !== mine) return;
          seconds += frame / 1000;
          draw();
          next();
        }), frame);
      };
      updates.push(() => {
        if (seen && !asked && !reduced.matches) void prepare();
        const runs = Boolean(paint) && seen && !paused && !document.hidden && !reduced.matches;
        if (runs && !shown) {
          shown = true;
          dress();
          section.querySelector('.living').classList.add('is-live');
        }
        if (runs && !timer) next();
        if (!runs) timer = clearTimeout(timer);
        changed(Boolean(paint) && !reduced.matches);
      });
      dark.addEventListener('change', dress);
      await usable;
      new IntersectionObserver(entries => {
        seen = entries.at(-1).isIntersecting;
        update();
      }).observe(section);
    },
  };
}
