// The questions: a conversation of six exchanges, three bubbles on screen, over
// a surface of questions that drifts. The list the server wrote stays, still
// and complete, for assistive technology; what moves is a copy of its bubbles.
import { arrival, beat, growth, measure, pauseBefore, prepare, readingTime, show } from './writing.js';

const firstWait = 2500;

export function playQuestions(section) {
  const stage = section.querySelector('.ask-stage'), list = stage.querySelector('.ask-talk'), button = stage.querySelector('.motion-pause');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Two copies of a line make the loop. One is wider than a 1920 px window plus its longest question, so no question is seen twice.
  for (const line of stage.querySelectorAll('.ask-line')) line.append(line.firstElementChild.cloneNode(true));
  const play = document.createElement('div');
  play.className = 'ask-play';
  play.ariaHidden = 'true';
  play.append(...[...list.querySelectorAll('.bubble')].map(bubble => bubble.cloneNode(true)));
  list.after(play);
  const bubbles = [...play.children], count = bubbles.length, back = (i, n) => (i - n + count) % count;
  const isAnswer = bubble => bubble.classList.contains('bubble--answer');
  bubbles.filter(isAnswer).forEach(prepare);

  let steps = [], last = 2, shown = 0, wait = firstWait, paused = false, stageSeen = false, talkSeen = false, timer;
  const written = () => shown >= steps[last].length - 1;
  const measureAll = () => {
    play.classList.add('measuring');
    steps = bubbles.map(bubble => isAnswer(bubble) ? measure(bubble) : [{ height: bubble.getBoundingClientRect().height }]);
    play.classList.remove('measuring');
  };
  // Stacks the last three bubbles on the lower edge. The one before them goes on up while it fades; the rest wait below.
  const place = time => {
    const gaps = bubbles.map(bubble => parseFloat(getComputedStyle(bubble).marginTop)), full = steps.map(sizes => sizes.at(-1).height);
    play.style.height = `${Math.max(...full.map((height, i) => height + gaps[i] + full[back(i, 1)] + gaps[back(i, 1)] + full[back(i, 2)]))}px`;
    play.style.setProperty('--time', `${time}ms`);
    play.toggleAttribute('data-still', !time);
    let y = 0;
    for (let n = 0; n < count; n++) {
      const i = back(last, n), bubble = bubbles[i], step = n > 3 ? 0 : n ? steps[i].length - 1 : shown;
      bubble.dataset.slot = n > 3 ? 'waiting' : n;
      bubble.classList.toggle('is-live', !n);
      if (isAnswer(bubble)) show(bubble, steps[i], step);
      bubble.style.setProperty('--y', `${n > 3 ? 0 : -y}px`);
      y += steps[i][step].height + gaps[i];
    }
  };
  const next = () => {
    if (written()) {
      last = (last + 1) % count;
      shown = 0;
      place(arrival);
      wait = pauseBefore;
    } else {
      shown++;
      place(growth);
      wait = written() ? readingTime(bubbles[last]) : beat(steps[last], shown);
    }
    update();
  };
  const update = () => {
    const moving = stageSeen && !paused && !document.hidden;
    list.classList.toggle('is-behind', !reduced.matches);
    stage.dataset.motion = moving ? 'running' : 'paused';
    stage.toggleAttribute('data-paused', paused);
    button.ariaLabel = paused ? button.dataset.resume : button.dataset.pause;
    clearTimeout(timer);
    if (moving && talkSeen && !reduced.matches) timer = setTimeout(next, wait);
    else {
      if (!written()) { shown = steps[last].length - 1; wait = readingTime(bubbles[last]); }
      place(0);
    }
  };
  // The questions never change size while they play, so when they do it is a new width or text size.
  const fit = () => { measureAll(); shown = Math.min(shown, steps[last].length - 1); place(0); };
  button.hidden = false;
  button.onclick = () => { paused = !paused; update(); };
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', () => { update(); fit(); });
  // The layout with movement first: the sizes are measured in it.
  stage.dataset.motion = 'paused';
  list.classList.toggle('is-behind', !reduced.matches);
  fit();
  update();
  new IntersectionObserver(([entry]) => { stageSeen = entry.isIntersecting; update(); }).observe(stage);
  // It stops once its lower edge has passed 40 % of the window: by then the drawing below is what one looks at.
  new IntersectionObserver(([entry]) => { talkSeen = entry.isIntersecting; update(); }, { rootMargin: '-40% 0px -25%' }).observe(play);
  const sizes = new ResizeObserver(fit);
  [play, ...bubbles.filter(bubble => !isAnswer(bubble))].forEach(element => sizes.observe(element));
}
