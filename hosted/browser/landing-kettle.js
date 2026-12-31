// The hero's live Kettle, with the landing's defaults (`SURFACES.landing` in
// kettle/src/kettle.ts). browser/hero.js imports this file after the page is
// usable; build.mjs bundles it with the module and three.js as a hashed asset.
import { createKettle } from '../../kettle/src/index.ts';

/**
 * The camera and the look of the picture (design/assets/kettle/README.md), so
 * that the live Kettle takes its place without a jump. The picture is a 700 px
 * square seen with a 32° lens and trimmed to the body; the live stage is 1168 px
 * tall around the same middle, which is a wider lens, so a jump fits above it.
 */
const camera = { azimuth: 16, elevation: 6, distance: 2.7, targetY: 0.6, fov: (Math.atan(1168 / 700 * Math.tan(16 * Math.PI / 180)) * 360) / Math.PI };
/** Towards the conversation. */
const look = { x: 0.7, y: 0.3 };

/**
 * Resolves when the Kettle has taken the picture's place. It looks at the
 * conversation until a mouse moves; then it follows it. If it cannot be drawn,
 * now or later (no WebGL, no body, WebGL lost), the picture comes back and
 * nothing of the Kettle is left running.
 */
export function liveKettle(stage) {
  const kettle = createKettle({ container: stage.querySelector('.hero-live'), asset: stage.dataset.body, surface: 'landing', camera });
  const released = new AbortController();
  let aimed = true;
  kettle.setGaze(look);
  addEventListener('pointermove', event => {
    if (!aimed || event.pointerType === 'touch') return;
    aimed = false;
    kettle.setGaze(null);
  }, { passive: true, signal: released.signal });
  return new Promise((resolve, reject) => {
    let drawn = false;
    const update = ({ status, gaze }) => {
      if (status === 'poster') {
        stage.classList.remove('is-live');
        released.abort();
        kettle.destroy();
        return reject(new Error('The Kettle cannot be drawn'));
      }
      drawn ||= status === 'ready' && (!aimed || Math.hypot(gaze.x - look.x, gaze.y - look.y) < 0.01);
      stage.classList.toggle('is-live', drawn);
      if (drawn) resolve(kettle);
    };
    kettle.subscribe(update);
    // Without WebGL the module is done before anybody can subscribe.
    if (kettle.state.status === 'poster') update(kettle.state);
  });
}
