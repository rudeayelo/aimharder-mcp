// The hero: its conversation plays once, when it is first seen, and rests as
// the server wrote it. The live Kettle comes when the page is already usable,
// and has one emote for each answer. Neither waits for the other. One button
// ends the conversation at once and stops the background; when the conversation
// is over it stays for the background.
import { arrival, beat, growth, measure, pauseBefore, prepare, readingTime, show } from './writing.js';

const firstWait = 600;
/** The Kettle's emote for each answer: it looks for the class while the first is on its way, and spins when the second says it is booked. */
const emotes = { 'asked 1': 'look-around', 'answered 2': 'tilted-spin' };

/** How the background follows the hero's own gradient: from 11 % to 82 % of the way between its colors. */
const look = { still: [0.107, 0.714], drift: [0.3, 0.1] };

export function playHero(hero, background) {
  const talk = hero.querySelector('.hero-talk'), stage = hero.querySelector('.hero-kettle'), button = hero.querySelector('.motion-pause');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let talking = false, living = false;
  const update = () => {
    // A button that goes away with the focus would send it to the top of the page: the conversation keeps it.
    if (!talking && !living && document.activeElement === button) {
      talk.tabIndex = -1;
      talk.focus({ preventScroll: true });
    }
    button.hidden = !talking && !living;
    hero.toggleAttribute('data-paused', !talking && background.paused);
    button.ariaLabel = button.dataset[talking ? 'stop' : background.paused ? 'resume' : 'pause'];
  };
  background.add(hero, look, value => { living = value; update(); });
  let stop;
  button.onclick = () => {
    background.paused = talking || !background.paused;
    if (talking) stop();
  };
  if (reduced.matches) return;
  /** `emote`: the one for this moment of the conversation, which a Kettle that comes late still plays. */
  let kettle = null, emote;
  const act = () => { if (emote) kettle?.play(emote); };

  // If the script came so late that the styles already showed the conversation, it stays as it is.
  if (getComputedStyle(talk.firstElementChild).opacity === '0') {
    const end = converse(talk, playing => { talking = playing; update(); }, moment => { emote = emotes[moment]; act(); });
    stop = () => {
      end();
      if (Object.values(emotes).includes(kettle?.state.clip)) kettle.stop();
    };
    reduced.addEventListener('change', stop, { once: true });
  }

  const load = () => {
    let seen = false, asked = false;
    const watching = new IntersectionObserver(async entries => {
      seen = entries.at(-1).isIntersecting;
      if (!seen) return;
      try {
        const { liveKettle } = await import(stage.dataset.script);
        // The script takes a while: the body, which is larger, comes only if somebody is still there to see it move.
        if (!seen || reduced.matches || asked) return;
        asked = true;
        watching.disconnect();
        kettle = await liveKettle(stage);
        act();
      } catch { /* The picture stays. */ }
    });
    watching.observe(stage);
  };
  // After everything the page itself needs, in a quiet moment.
  const later = () => (window.requestIdleCallback ?? setTimeout)(load);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
}

/**
 * Plays the bubbles in their final places. Tells its moments to `cue`:
 * 'asked 1' when the first answer is due, 'answered 1' when its words start,
 * and so on; nothing when it ends. Tells `playing` when it starts and when it
 * is over. Returns what ends it at once, finished and for good.
 */
function converse(talk, playing, cue) {
  const bubbles = [...talk.children];
  let timer, end, turn = 0;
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
    // Out of the flow it would have the whole chat for its lines, the Kettle's place too.
    copy.style.maxWidth = `${bubble.getBoundingClientRect().width}px`;
    talk.append(copy);
    const steps = measure(copy);
    copy.style.setProperty('--time', `${growth}ms`);
    copy.classList.add('is-live');
    show(copy, steps, 0);
    await wait(pauseBefore);
    cue(`answered ${turn}`);
    for (let step = 1; step < steps.length; step++) {
      show(copy, steps, step);
      await wait(step < steps.length - 1 ? beat(steps, step) : Math.max(growth, arrival));
    }
    bubble.classList.add('is-said');
    copy.remove();
  };
  const play = async () => {
    playing(true);
    await wait(firstWait);
    for (const bubble of bubbles) {
      const answer = bubble.classList.contains('bubble--answer');
      if (answer) await write(bubble); else { await say(bubble); }
      if (answer && bubble !== bubbles.at(-1)) await wait(readingTime(bubble) - arrival);
      else if (!answer) cue(`asked ${++turn}`);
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
    cue();
    seen.disconnect();
    removeEventListener('resize', resized);
    talk.querySelectorAll('.writing').forEach(copy => copy.remove());
    talk.dataset.talk = 'done';
    playing(false);
  };
  addEventListener('resize', resized);
  seen.observe(talk);
  return end;
}
