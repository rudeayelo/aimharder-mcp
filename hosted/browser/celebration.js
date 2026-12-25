// D15, the celebration over Settings: the Kettle plays `tilted-spin` once.
// The page draws the poster; this script hands it to the Kettle module, which
// keeps showing it while the body loads, replaces it with the animated Kettle
// when it is ready and shows it again if WebGL is lost. With reduced motion
// the poster stays, and without this script (or WebGL, or the body) too: Done
// is a link and works either way. build.mjs bundles this file with the
// module (kettle/src) and three.js into one hashed asset.
import { createKettle } from '../../kettle/src/index.ts';

const stage = document.querySelector('[data-kettle]');
const poster = stage?.querySelector('img');
if (stage instanceof HTMLElement && poster && stage.dataset.kettle && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const kettle = createKettle({ container: stage, asset: stage.dataset.kettle, poster: poster.src, surface: 'portal', camera: 'celebration' });
  // The module's own poster now covers this one and is hidden only once the Kettle draws.
  poster.style.visibility = 'hidden';
  kettle.ready.then(() => kettle.play('tilted-spin')).catch(() => {});
}
