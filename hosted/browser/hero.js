// The hero: its conversation plays once, when it is first seen, and rests as
// the server wrote it; the live Kettle comes when the page is already usable,
// and thinks before each answer. Neither waits for the other.
import { arrival, beat, growth, measure, pauseBefore, prepare, readingTime, show } from './writing.js';

const firstWait = 600;

export function playHero(hero) {
  const talk = hero.querySelector('.hero-talk'), stage = hero.querySelector('.hero-kettle');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  /** `thinking`: a question has been asked and its answer is not being written yet. */
  let kettle = null, thinking = false;
  const think = () => kettle?.play('curiosity');

  // If the script came so late that the styles already showed the conversation, it stays as it is.
  if (getComputedStyle(talk.firstElementChild).opacity === '0') converse(talk, now => { thinking = now; if (now) think(); });

  const load = () => {
    const seen = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      try {
        const { liveKettle } = await import(stage.dataset.script);
        kettle = await liveKettle(stage);
        if (thinking) think();
      } catch { /* The picture stays. */ }
    });
    seen.observe(stage);
  };
  // After everything the page itself needs, in a quiet moment.
  const later = () => (window.requestIdleCallback ?? setTimeout)(load);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
}

/** Plays the bubbles in their final places; `think(true)` when an answer is due and `think(false)` when it starts. */
function converse(talk, think) {
  const bubbles = [...talk.children];
  let timer, end;
  const wait = time => new Promise(resolve => { timer = setTimeout(resolve, time); });
  const say = async bubble => {
    bubble.classList.add('is-said');
    if (bubble.nextElementSibling) await wait(pauseBefore);
  };
  const write = async bubble => {
    // What is written is a copy over the bubble, which keeps its place for the page and its text for assistive technology.
    const copy = bubble.cloneNode(true);
    copy.ariaHidden = 'true';
    prepare(copy);
    copy.style.left = `${bubble.offsetLeft}px`;
    copy.style.top = `${bubble.offsetTop}px`;
    talk.append(copy);
    const steps = measure(copy);
    copy.style.setProperty('--time', `${growth}ms`);
    copy.classList.add('is-live');
    show(copy, steps, 0);
    await wait(pauseBefore);
    think(false);
    for (let step = 1; step < steps.length; step++) {
      show(copy, steps, step);
      await wait(step < steps.length - 1 ? beat(steps, step) : Math.max(growth, arrival));
    }
    bubble.classList.add('is-said');
    copy.remove();
  };
  const play = async () => {
    await wait(firstWait);
    for (const bubble of bubbles) {
      const answer = bubble.classList.contains('bubble--answer');
      if (answer) await write(bubble); else { await say(bubble); }
      if (answer && bubble !== bubbles.at(-1)) await wait(readingTime(bubble) - arrival);
      else if (!answer) think(true);
    }
    end();
  };
  talk.dataset.talk = 'playing';
  const width = innerWidth;
  // It ends at once, finished, when it leaves the screen or its lines may change.
  const seen = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !timer) void play();
    else if (!entry.isIntersecting && timer) end();
  });
  const resized = () => { if (innerWidth !== width) end(); };
  end = () => {
    clearTimeout(timer);
    think(false);
    seen.disconnect();
    removeEventListener('resize', resized);
    talk.querySelectorAll('.writing').forEach(copy => copy.remove());
    talk.dataset.talk = 'done';
  };
  addEventListener('resize', resized);
  seen.observe(talk);
}
