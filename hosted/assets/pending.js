// Forms marked data-pending (src/ui/components.ts): the pressed button shows
// Loading until the next page arrives, and a second press does not post again.
// Without this script the form posts as usual. Never loaded where a password is typed.
const spinner = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [name, value] of Object.entries({ class: 'spinner', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(name, value);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M12 3a9 9 0 0 1 9 9');
  svg.append(path);
  return svg;
};
document.addEventListener('submit', event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-pending')) return;
  if (form.querySelector('[aria-busy=true]')) { event.preventDefault(); return; }
  const button = event.submitter;
  if (!button?.classList.contains('button')) return;
  button.setAttribute('aria-busy', 'true');
  button.append(spinner());
});
// A page restored by Back shows its buttons ready again.
addEventListener('pageshow', event => {
  if (!event.persisted) return;
  for (const button of document.querySelectorAll('form[data-pending] [aria-busy=true]')) {
    button.removeAttribute('aria-busy');
    button.querySelector('.spinner')?.remove();
  }
});
