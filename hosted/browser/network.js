// The drawing «Two steps to get started»: the lines draw themselves once, and
// then each app asks in turn. A question runs from the app to the Kettle and on
// to AimHarder, and the answer runs back. It is one timeline of Web Animations:
// it plays while the drawing can be seen and nobody has paused it.
const calm = 'cubic-bezier(.45,0,.4,1)', out = 'cubic-bezier(.22,.8,.3,1)';
/** The length of a pulse, in CSS pixels. */
const size = 28;
/** Seconds of the opening, before the first question. */
const opening = 2.6;
/** Seconds from one question to the next: uneven, so that it does not feel like a machine. */
const waits = [4.4, 5.6, 3.8, 5.2, 4.1, 6];
/** The frames of the Kettle's picture, seven in a row: a double blink, and its looks at the apps (a) and at AimHarder (b). */
const frames = {
  blink: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], toApps: [12, 13], appsToAimHarder: [16, 17, 15], aimHarderToApps: [18, 19, 13], rest: [20, 0],
};

export function playNetwork(section) {
  const flow = section.querySelector('.net-flow'), button = section.querySelector('.motion-pause');
  const leg = flow.querySelector('.net-leg'), apps = [...flow.querySelectorAll('.net-app')], picture = flow.querySelector('.net-kettle img');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let seen = false, paused = false, time = 0, moves = [], total = 1;
  // Times in seconds. First: once, when it comes into view. Then: again and again.
  const once = (element, from, at, lasts, easing = out) => moves.push(element.animate([from, {}], { delay: at * 1000, duration: lasts * 1000, easing, fill: 'backwards' }));
  const loop = (element, keys) => moves.push(element.animate(
    [[0, keys[0][1]], ...keys, [total, keys.at(-1)[1]]].map(([at, style, easing = 'linear']) => ({ offset: at / total, easing, ...style })),
    { delay: opening * 1000, duration: total * 1000, iterations: Infinity, fill: 'backwards' }));
  /** A pulse comes out from behind one end of a line and goes in behind the other. `trips`: when, for how long, and whether towards the apps. */
  const run = (element, length, place, trips) => loop(element, trips.sort(([a], [b]) => a - b).flatMap(([at, lasts, there]) => {
    const [from, to] = there ? [-size, length] : [length, -size];
    return [[at, { opacity: 0, ...place(from) }], [at, { opacity: 1, ...place(from) }, calm], [at + lasts, { opacity: 1, ...place(to) }], [at + lasts, { opacity: 0, ...place(to) }]];
  }));

  const timeline = () => {
    const fan = [...flow.querySelectorAll('.net-fan')].find(svg => svg.getBoundingClientRect().width);
    const wires = [...fan.querySelectorAll('.net-wire')], pulses = [...fan.querySelectorAll('.net-pulse')];
    const axis = leg.offsetWidth > leg.offsetHeight ? 'X' : 'Y';
    once(leg.querySelector('.net-wire'), { transform: `scale${axis}(0)` }, .1, .7, calm);
    wires.forEach((wire, i) => {
      const length = wire.getTotalLength(), at = 1.1 + Math.abs(i - (wires.length - 1) / 2) * .08;
      moves.push(wire.animate([{ strokeDasharray: `0 ${length + 1}` }, { strokeDasharray: `${length} 1` }], { delay: at * 1000, duration: 900, easing: calm, fill: 'backwards' }));
      once(apps[i], { opacity: 0 }, at + .7, .4);
    });

    // Each app asks once in a lap, in an order that jumps. The lap ends when the last answer has arrived, with any number of apps.
    const order = [...apps.keys()].sort((a, b) => (a * 5 + 1) % 7 - (b * 5 + 1) % 7), starts = [];
    order.reduce((at, _, i) => { starts.push(at); return at + waits[i % 6]; }, 0);
    total = starts.at(-1) + Math.max(waits[(order.length - 1) % 6] + 1.2, 6.5);
    order.forEach((app, i) => {
      const pulse = pulses[app], length = pulse.getTotalLength(), at = starts[i];
      pulse.style.strokeDasharray = `${size} ${length + size}`;
      run(pulse, length, distance => ({ strokeDashoffset: -distance }), [[at, 1.8, false], [at + 3.85, 1.8, true]]);
      const nod = (at + 5.6) % total;
      loop(apps[app].querySelector('.mark'), [[nod, { transform: 'none' }, 'ease-out'], [nod + .18, { transform: 'scale(1.1)' }, 'ease-in-out'], [nod + .7, { transform: 'none' }]]);
    });
    // On the line to AimHarder two pulses take turns, because one question can start before the last answer is back.
    leg.querySelectorAll('.net-pulse').forEach((pulse, turn) => {
      const trips = starts.filter((_, i) => i % 2 === turn).flatMap(at => [[at + 1.75, .9, false], [at + 3, .9, true]]);
      if (trips.length) run(pulse, Math.max(leg.offsetWidth, leg.offsetHeight), distance => ({ transform: `translate${axis}(${distance}px)` }), trips);
    });

    // The Kettle takes part in three of the six. It looks at the question that comes, follows it, waits, and follows the
    // answer; or it blinks twice when the answer arrives. A frame every 1/12 s, the Kettle module's own rate.
    const keys = [];
    const show = (at, list) => list.forEach((frame, i) => keys.push([Math.min(at + i / 12, total), { transform: `translate(${-(frame % 7) * 100 / 7}%,${-Math.floor(frame / 7) * 25}%)` }, 'steps(1,end)']));
    const look = at => { show(at + .95, frames.toApps); show(at + 1.7, frames.appsToAimHarder); show(at + 3.85, frames.aimHarderToApps); show(at + 4.9, frames.rest); };
    show(0, [0]);
    starts.forEach((at, i) => { if (i === 1) show(at + 3.75, [...frames.blink, 0]); else if (i === 0 || i === 3) look(at); });
    loop(picture, keys);
  };

  const update = () => {
    if (reduced.matches) return;
    const running = seen && !paused && !document.hidden;
    section.dataset.motion = running ? 'running' : 'paused';
    section.toggleAttribute('data-paused', paused);
    button.ariaLabel = paused ? button.dataset.resume : button.dataset.pause;
    // What has ended stays as it is: play() would start it again.
    moves.forEach(move => move.playState === 'finished' || (running ? move.play() : move.pause()));
  };
  /** Lengths depend on the layout, so a new size draws the timeline again at the same moment. */
  const draw = () => {
    time = moves.find(move => move.effect.getTiming().iterations === Infinity)?.currentTime ?? time;
    moves.forEach(move => move.cancel());
    moves = [];
    if (reduced.matches) return void delete section.dataset.motion;
    timeline();
    moves.forEach(move => { move.currentTime = time; });
    update();
  };
  button.hidden = false;
  button.onclick = () => { paused = !paused; update(); };
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', draw);
  // On screen: 40 % of the drawing, or half of the window when the drawing is taller than that.
  new IntersectionObserver(entries => {
    const { intersectionRatio, intersectionRect } = entries.at(-1);
    seen = intersectionRatio >= .4 || intersectionRect.height > innerHeight / 2;
    update();
  }, { threshold: [0, .1, .2, .3, .4, .5] }).observe(flow);
  new ResizeObserver(draw).observe(flow);
}
