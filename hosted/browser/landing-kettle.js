// The hero's live Kettle, with the landing's defaults (`SURFACES.landing` in
// kettle/src/kettle.ts). browser/hero.js imports this file after the page is
// usable; build.mjs bundles it with the module and three.js as a hashed asset.
import { createKettle } from '../../kettle/src/index.ts';

/**
 * The camera and the look of the two pictures (design/assets/kettle/README.md),
 * so that the live Kettle takes their place without a jump. The pictures are
 * 700 px squares seen with a 32° lens and trimmed to the body; the live stage
 * is 920 px tall around the same middle, which is a wider lens.
 */
const fov = (Math.atan(920 / 700 * Math.tan(16 * Math.PI / 180)) * 360) / Math.PI;
const views = {
  wide: { camera: { azimuth: 16, elevation: 6, distance: 2.7, targetY: 0.6, fov }, gaze: { x: 0.7, y: 0.3 } },
  narrow: { camera: { azimuth: 14, elevation: 6, distance: 2.7, targetY: 0.6, fov }, gaze: { x: 0.6, y: 0.65 } },
};

/** Resolves when the Kettle has taken the picture's place. It looks at the conversation until a mouse moves; then it follows it. */
export function liveKettle(stage) {
  const wide = matchMedia('(min-width: 40em)'), view = () => (wide.matches ? views.wide : views.narrow);
  const kettle = createKettle({ container: stage.querySelector('.hero-live'), asset: stage.dataset.body, surface: 'landing', camera: view().camera });
  let aimed = true;
  kettle.setGaze(view().gaze);
  wide.addEventListener('change', () => {
    kettle.setCamera(view().camera);
    if (aimed) kettle.setGaze(view().gaze);
  });
  addEventListener('pointermove', event => {
    if (!aimed || event.pointerType === 'touch') return;
    aimed = false;
    kettle.setGaze(null);
  }, { passive: true });
  return new Promise((resolve, reject) => {
    let drawn = false;
    kettle.subscribe(({ status, gaze }) => {
      const { x, y } = view().gaze;
      drawn ||= status === 'ready' && (!aimed || Math.hypot(gaze.x - x, gaze.y - y) < 0.01);
      // Without WebGL, or if it is lost, the picture comes back.
      stage.classList.toggle('is-live', drawn && status === 'ready');
      if (drawn) resolve(kettle);
    });
    kettle.ready.catch(reject);
  });
}
