// Page checks shared by the browser tests (tests/*-browser.test.ts): text
// contrast, the keyboard focus indicator and 200% text. Each one reads the
// page as the browser rendered it.
import type { Page } from 'playwright-core';

/** Text whose contrast with its background is below WCAG AA (4.5:1, or 3:1 for large text). */
export function lowContrast(page: Page) {
  return page.evaluate(() => {
    const parse = (value: string) => [...value.matchAll(/rgba?\(([^)]+)\)/g)].map(match => {
      const [r, g, b, a = 1] = match[1]!.split(/[\s,/]+/).filter(Boolean).map(Number) as [number, number, number, number?];
      return { r, g, b, a };
    });
    const over = (top: { r: number; g: number; b: number; a: number }, bottom: { r: number; g: number; b: number }) =>
      ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
    const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const channel = (value: number) => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => {
      const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
      return (light + 0.05) / (dark + 0.05);
    };
    /** Possible backgrounds behind an element: every stop of a gradient, alpha layers composited. */
    const backgrounds = (element: Element): { r: number; g: number; b: number; a: number }[] => {
      const layers: { r: number; g: number; b: number; a: number }[] = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage.includes('gradient')) {
          const stops = parse(style.backgroundImage);
          return stops.map(stop => layers.reduceRight((below, layer) => over(layer, below), stop));
        }
        const [color] = parse(style.backgroundColor);
        if (color && color.a > 0) {
          if (color.a >= 1) return [layers.reduceRight((below, layer) => over(layer, below), color)];
          layers.push(color);
        }
      }
      return [layers.reduceRight((below, layer) => over(layer, below), { r: 255, g: 255, b: 255, a: 1 })];
    };
    const failures: string[] = [];
    for (const element of document.querySelectorAll('body *')) {
      if (!(element instanceof HTMLElement) || element.closest('[aria-hidden=true], .visually-hidden, :disabled, [aria-disabled=true], option, svg')) continue;
      if (![...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())) continue;
      if (!element.getClientRects().length) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const [color] = parse(style.color);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      for (const background of backgrounds(element)) {
        const value = ratio(color!.a < 1 ? over(color!, background) : color!, background);
        if (value < (large ? 3 : 4.5)) failures.push(`${element.tagName.toLowerCase()}.${element.className} «${element.textContent!.trim().slice(0, 40)}» ${value.toFixed(2)}`);
      }
    }
    return failures;
  });
}

/** Tabs through the page once: every focusable element reached, and whether focusing it changes its ring or outline. */
export async function focusWalk(page: Page): Promise<{ key: string; indicator: boolean }[]> {
  const seen: { key: string; indicator: boolean }[] = [];
  // The browser applies `autofocus` (a confirmation layer's) at its next rendering step, not at load:
  // start from it, or the walk can begin on the page and meet the layer midway.
  await page.waitForFunction(() => { const target = document.querySelector('[autofocus]'); return !target || document.activeElement === target; }, undefined, { timeout: 5000 });
  for (let step = 0; step < 300; step++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      // Stop when focus leaves the page or comes back to an element already visited.
      if (!element || element === document.body || element.dataset.focusVisited) return null;
      element.dataset.focusVisited = 'true';
      // The indicator is what changes on focus: the same element's ring or outline, focused and not.
      // A button's ring has a short transition: read the end state, not a frame of it.
      const ring = () => { for (const animation of element.getAnimations()) animation.finish(); const style = getComputedStyle(element); return `${style.boxShadow}|${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`; };
      const focusedRing = ring();
      element.blur();
      const restingRing = ring();
      element.focus();
      const indicator = focusedRing !== restingRing;
      return { key: `${element.tagName.toLowerCase()}#${element.id}.${element.className}[${element.getAttribute('name') ?? element.getAttribute('href') ?? element.textContent?.trim().slice(0, 20)}]`, indicator };
    });
    if (!focused) break;
    seen.push(focused);
  }
  return seen;
}

/** Sideways scrolling and clipped controls, as found at a narrow width with large text. */
export function overflowProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) found.push(`page is ${document.documentElement.scrollWidth}px wide`, ...[...document.querySelectorAll<HTMLElement>('body *')].filter(element => element.getBoundingClientRect().right > window.innerWidth + 1).map(element => `${element.tagName.toLowerCase()}.${element.className} ends at ${Math.round(element.getBoundingClientRect().right)}`).slice(0, 8));
    for (const element of document.querySelectorAll<HTMLElement>('.button, .tabs a, summary, .link, .field-label, .message, .list-row'))
      if (element.getClientRects().length && !element.closest('.gallery-layer') && (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1))
        found.push(`${element.className} «${element.textContent!.trim().slice(0, 30)}» clipped`);
    return found;
  });
}
