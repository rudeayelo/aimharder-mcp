// How an answer is written, the same in the hero and in the questions: three
// dots, then the words in small uneven groups. The text has its final lines
// from the start; only the bubble around it grows.

/** Words per group, and how the time between groups varies. */
const some = [2, 1, 3, 2, 1], uneven = [1, 0.7, 1.25, 0.8, 1.15];
const perCharacter = 26;
/** From a question to the dots, and from the dots to the first words. */
export const pauseBefore = 800;
/** How long a bubble takes to come in, and to grow by one group of words. */
export const arrival = 500, growth = 240;
export const readingTime = bubble => Math.max(2400, bubble.textContent.length * 45);

function split(node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === Node.ELEMENT_NODE) split(child);
    // A plain space only: a no-break space keeps a number and its unit in one word.
    else child.replaceWith(...child.textContent.split(/( )/).map(part => {
      if (!part.trim()) return part;
      const word = document.createElement('i');
      word.textContent = part;
      return word;
    }));
  }
}

/** Makes a bubble with its text in a `<span>` ready to be written. */
export function prepare(bubble) {
  split(bubble.querySelector('span'));
  bubble.classList.add('writing');
  const dots = document.createElement('div');
  dots.className = 'dots';
  dots.append(...[1, 2, 3].map(() => document.createElement('b')));
  bubble.append(dots);
}

/** The size of a bubble at each step (with the dots, after each group of words, complete) and the words each step adds. */
export function measure(bubble) {
  const text = bubble.querySelector('span'), dots = bubble.querySelector('.dots'), words = [...bubble.querySelectorAll('i')];
  bubble.style.width = bubble.style.height = text.style.width = text.style.flex = '';
  text.style.display = 'block';
  const { width, height } = bubble.getBoundingClientRect(), full = { width: Math.ceil(width), height };
  const before = text.offsetLeft, top = text.offsetTop, after = parseFloat(getComputedStyle(bubble).paddingRight);
  const line = parseFloat(getComputedStyle(words[0]).lineHeight);
  text.style.width = `${full.width - before - after}px`;
  // Beside an icon the text is a flex item, and would wrap again while the bubble is narrower than it.
  text.style.flex = 'none';
  const steps = [{ width: 2 * after + dots.offsetWidth, height: line + 2 * top, words: [] }];
  // The dots go where they are, whatever lines the bubble grows by.
  dots.style.height = `${steps[0].height}px`;
  for (let i = 0, right = steps[0].width; i < words.length;) {
    // A group never crosses to the next line.
    const group = words.slice(i, i + some[steps.length % 5]).filter((word, _, [first]) => Math.abs(word.offsetTop - first.offsetTop) < 4), end = group.at(-1);
    i += group.length;
    right = Math.max(right, end.offsetLeft + end.offsetWidth + after);
    steps.push({ width: Math.min(Math.ceil(right), full.width), height: Math.max(steps[0].height, height - words.at(-1).offsetTop + end.offsetTop), words: group });
  }
  Object.assign(steps.at(-1), full);
  return steps;
}

/** Shows a step: 0 is the dots. */
export function show(bubble, steps, step) {
  bubble.classList.toggle('has-dots', !step);
  bubble.style.width = `${steps[step].width}px`;
  bubble.style.height = `${steps[step].height}px`;
  steps.forEach(({ words }, i) => words.forEach(word => word.classList.toggle('on', i <= step)));
}

/** The time a step stays before the next group of words. */
export const beat = (steps, step) => steps[step].words.map(word => word.textContent).join(' ').length * perCharacter * uneven[step % 5];
