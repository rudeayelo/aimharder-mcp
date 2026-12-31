// The hero: its conversation plays once, when it is first seen, and rests as
// the server wrote it. The live Kettle comes when the page is already usable,
// and has one emote for each answer. Neither waits for the other.
import { arrival, beat, growth, measure, pauseBefore, prepare, readingTime, show } from './writing.js';

/** From the empty field to the first caret, and from the caret to the first letter. */
const firstWait = 250, caretWait = 350;
/** Between letters: how long, and how it varies. A word takes a little longer to start. */
const letter = 40, uneven = [1, 0.7, 1.3, 0.85, 1.1, 0.6, 1.45];
/** The message complete in its field, the button down, and the way up to its place. */
const beforeSending = 260, press = 150, rise = 640;
/** From a complete answer to the caret of the person's: they read it meanwhile. */
const thinking = 1000;
/** How long the chat may be on screen, empty, when its field is not. On many phones it starts so: time to read the headline and scroll to the field, where the conversation plays. */
const emptyFor = 10_000;
/** The Kettle's emote for each answer: it looks for the class while the first is on its way, and spins when the second says it is booked. */
const emotes = { 'asked 1': 'look-around', 'answered 2': 'tilted-spin' };

export function playHero(hero) {
  const chat = hero.querySelector('.hero-chat'), stage = hero.querySelector('.hero-kettle');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches) return;
  /** `emote`: the one for this moment of the conversation, which a Kettle that comes late still plays. */
  let kettle = null, emote;
  const act = () => { if (emote) kettle?.play(emote); };

  // If the script came so late that the styles already showed the conversation, it stays as it is.
  if (getComputedStyle(chat.querySelector('.bubble')).opacity === '0') {
    const end = converse(chat, moment => { emote = emotes[moment]; act(); });
    reduced.addEventListener('change', () => {
      end();
      if (Object.values(emotes).includes(kettle?.state.clip)) kettle.stop();
    }, { once: true });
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
 * Plays the conversation, each bubble in its final place: the person's messages
 * are typed in the field and go up from it, the answers are written. Tells its
 * moments to `cue`: 'asked 1' when the first message is sent, 'answered 1' when
 * the words of its answer start, and so on; nothing when it ends. Returns what
 * ends it at once, finished and for good.
 */
function converse(chat, cue) {
  const talk = chat.querySelector('.hero-talk'), field = chat.querySelector('.hero-field'), typing = field.querySelector('.hero-typing');
  const bubbles = [...talk.children];
  let timer, showing, end, flight, turn = 0;
  const wait = time => new Promise(resolve => { timer = setTimeout(resolve, time); });
  const box = element => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect(); };
  const empty = () => { typing.querySelectorAll('.hero-typed, .hero-caret').forEach(element => element.remove()); field.classList.remove('has-text', 'is-pressed'); };

  /** The whole message is in the field from the start, on its final lines, and is uncovered letter by letter: no box moves, so the page has no layout to do. */
  const type = async message => {
    const typed = document.createElement('span'), caret = document.createElement('i'), range = document.createRange();
    typed.className = 'hero-typed';
    typed.textContent = message;
    caret.className = 'hero-caret';
    typing.append(typed, caret);
    const { left, top } = typing.getBoundingClientRect();
    const letters = [...message].map((_, i) => {
      range.setStart(typed.firstChild, i);
      range.setEnd(typed.firstChild, i + 1);
      const at = range.getBoundingClientRect();
      return { right: at.right - left, top: at.top - top, bottom: at.bottom - top };
    });
    const uncover = ({ right, top, bottom }) => {
      typed.style.clipPath = `polygon(0 0, 100% 0, 100% ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, 0 ${bottom}px)`;
      caret.style.transform = `translate(${right + 1}px,${top}px)`;
    };
    uncover({ ...letters[0], right: -2 });
    await wait(caretWait);
    field.classList.add('has-text');
    for (const [i, place] of letters.entries()) {
      uncover(place);
      await wait(i === letters.length - 1 ? beforeSending : letter * uneven[i % uneven.length] * (message[i] === ' ' ? 1.6 : 1));
    }
    return typed;
  };
  const ask = async bubble => {
    const typed = await type(bubble.textContent);
    field.classList.add('is-pressed');
    await wait(press);
    // The text has the same lines in both places, so the bubble starts with its words exactly over the typed ones.
    const from = box(typed), to = box(bubble);
    empty();
    bubble.classList.add('is-said');
    flight = bubble.animate([{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px)` }, { transform: 'none' }], { duration: rise, easing: 'cubic-bezier(.35,0,.15,1)' });
    cue(`asked ${++turn}`);
    await wait(pauseBefore);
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
    cue(`answered ${turn}`);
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
      if (!bubble.classList.contains('bubble--answer')) await ask(bubble);
      else {
        await write(bubble);
        if (bubble !== bubbles.at(-1)) await wait(thinking);
      }
    }
    end();
  };
  talk.dataset.talk = 'playing';
  const width = innerWidth;
  // It starts when the field where the first message is typed can be seen, and ends at once, finished, when the chat leaves the screen, the tab is hidden or its lines may change.
  const seen = new IntersectionObserver(entries => {
    for (const { target, isIntersecting, intersectionRatio } of entries) {
      if (target === field) {
        if (intersectionRatio < .5 || timer) continue;
        clearTimeout(showing);
        void play();
      } else if (isIntersecting) {
        if (!timer) showing ??= setTimeout(end, emptyFor);
      } else if (timer) end();
      else {
        clearTimeout(showing);
        showing = undefined;
      }
    }
  }, { threshold: [0, .5] });
  const resized = () => { if (innerWidth !== width) end(); };
  const hidden = () => { if (document.hidden && (timer || showing)) end(); };
  end = () => {
    clearTimeout(timer);
    clearTimeout(showing);
    cue();
    seen.disconnect();
    removeEventListener('resize', resized);
    document.removeEventListener('visibilitychange', hidden);
    talk.querySelectorAll('.writing').forEach(copy => copy.remove());
    flight?.cancel();
    empty();
    talk.dataset.talk = 'done';
  };
  addEventListener('resize', resized);
  document.addEventListener('visibilitychange', hidden);
  seen.observe(chat);
  seen.observe(field);
  return end;
}
