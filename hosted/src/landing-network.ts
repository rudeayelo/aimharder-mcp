/**
 * The landing's drawing «Two steps to get started»: AimHarder, a line, the
 * Kettle, and a line to each AI app. Wide, the lines fan out to one column of
 * apps; narrow, they fall to apps on both sides of one axis. It holds from two
 * to six apps. The page places the two fans; landing.css shows one of them.
 *
 * Lengths are CSS pixels, and landing.css repeats the ones that place the logos
 * around the lines (`--axis`, `--fan`, `--side`, `--first`, `--pitch`, `--fade`
 * and the `.net-app--…` offsets).
 */
const wide = { width: 480, height: 432, pitch: 72, bow: 88, origin: 324, handle: 0.42 };
const tall = { pitch: 92, width: 62, first: 68 };
/** Where a wide line starts to show, just outside the Kettle's body, and the length over which a line dissolves. */
const hub = 48, fade = 40, fadeDown = 28;
/** A narrow line starts higher, behind the Kettle: the body goes up a little when it looks up. */
const tuck = 10;
/** How the ends of a line dissolve: position along the fade, opacity. */
const ease = [[0, 0], [0.25, 0.12], [0.5, 0.45], [0.75, 0.83], [1, 1]] as const;

const round = (value: number) => Math.round(value * 100) / 100;
/** Steps of half a row from the middle of the wide column: the name of the app's offset in landing.css. */
export const halfRowsFromMiddle = (index: number, count: number) => Math.abs(2 * index - (count - 1));
/** The wide column of apps bows: the ones in the middle stand further out. */
const reach = (index: number, count: number) => wide.width - round(wide.bow * (halfRowsFromMiddle(index, count) / 5) ** 2);

function gradient(id: string, line: 'wire' | 'pulse', length: number, down: boolean): string {
  const span = (down ? fadeDown : fade) / length;
  const start = down ? [[0, 1]] : ease.map(([at, opacity]) => [hub / length + at * span, opacity]);
  const end = ease.map(([at, opacity]) => [1 - at * span, opacity]).reverse();
  const stops = [...start, ...end].map(([offset, opacity]) => `<stop offset="${Math.round(offset! * 1e4) / 1e4}" stop-opacity="${opacity}"/>`).join('');
  return `<linearGradient id="${id}" class="net-${line}-color" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${down ? 0 : length}" y2="${down ? length : 0}">${stops}</linearGradient>`;
}

type Line = { d: string; /** Its own gradient; without one, the style sheet dissolves the ends. */ gradient?: string };
function fan(kind: 'wide' | 'tall', width: number, height: number, top: number, gradients: string, lines: Line[]): string {
  const paths = (line: 'wire' | 'pulse') => lines.map(({ d, gradient }) => `<path class="net-${line}"${gradient ? ` stroke="url(#net-${line}-${gradient})"` : ''} d="${d}"/>`).join('');
  return `<svg class="net-fan net-fan--${kind}" width="${width}" height="${height + top}" viewBox="0 ${-top} ${width} ${height + top}" fill="none">${gradients && `<defs>${gradients}</defs>`}${paths('wire')}${paths('pulse')}</svg>`;
}

/**
 * Each line is one cubic curve, so its curvature never jumps: it leaves the
 * Kettle flat and arrives flat. A line of the wide fan has a gradient in the
 * units of the drawing, because a straight line has no box of its own.
 */
function wideFan(count: number): string {
  const y0 = wide.origin + 0.5, handle = round((wide.width - wide.bow) * wide.handle);
  const lines = Array.from({ length: count }, (_, i) => {
    const y = wide.height / 2 + (i - (count - 1) / 2) * wide.pitch + 0.5, x = reach(i, count);
    return { d: y === y0 ? `M0 ${y0}H${x}` : `M0 ${y0}C${handle} ${y0} ${round(x - handle)} ${y} ${x} ${y}`, gradient: String(i) };
  });
  const gradients = lines.map((_, i) => gradient(`net-wire-${i}`, 'wire', reach(i, count), false) + gradient(`net-pulse-${i}`, 'pulse', reach(i, count), false)).join('');
  return fan('wide', wide.width, wide.height, 0, gradients, lines);
}

/** The apps go two in each row; with an odd count the last one is on the axis, at the end of a straight line. */
function tallFan(count: number): string {
  const axis = tall.width, rows = Math.ceil(count / 2);
  const rowY = (i: number) => tall.first + tall.pitch * (i >> 1) + 0.5;
  const lines = Array.from({ length: count }, (_, i): Line => {
    const y = rowY(i), right = i % 2 === 1;
    if (!right && i === count - 1) return { d: `M${axis}.5 -${tuck}V${y - fadeDown}`, gradient: 'down' };
    return { d: `M${axis}.5 -${tuck}V0C${axis}.5 ${round(y * 0.62)} ${round(axis * (right ? 1.3 : 0.7))} ${y} ${right ? 2 * axis + 1 : 0} ${y}` };
  });
  const end = rowY(count - 1) - fadeDown;
  const gradients = count % 2 ? gradient('net-wire-down', 'wire', end, true) + gradient('net-pulse-down', 'pulse', end, true) : '';
  return fan('tall', 2 * tall.width + 1, tall.first + tall.pitch * (rows - 1) + 64, tuck, gradients, lines);
}

export const networkFans = (count: number) => wideFan(count) + tallFan(count);
