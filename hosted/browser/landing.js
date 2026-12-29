// The landing's movement (src/landing.ts draws the page, complete and still).
// Everything here adds to it: without this script the page reads the same, the
// header scrolls away and nothing moves. The styles are src/ui/landing.css.
import { playHero } from './hero.js';
import { playNetwork } from './network.js';
import { playQuestions } from './questions.js';

// The header stays on screen only when its surface can appear behind it.
document.documentElement.classList.add('js');
const header = document.querySelector('.top');
new IntersectionObserver(([entry]) => header.classList.toggle('is-floating', !entry.isIntersecting)).observe(document.querySelector('.top-sentinel'));

playHero(document.querySelector('.hero'));
playQuestions(document.querySelector('.ask'));
playNetwork(document.querySelector('.net'));
