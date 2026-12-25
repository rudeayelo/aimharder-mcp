// Forms marked data-pending (`form(…, { pending: true })` in src/ui/components.ts):
// the pressed button shows Loading until the next page arrives, and a second
// press does not post again. A page restored by Back shows its buttons ready
// again. Without this script the forms post as usual. Never loaded on a page
// where a password is typed.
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
  // The form is on its way: a second press, by any button or Enter, sends nothing more.
  if (form.hasAttribute('data-sending')) { event.preventDefault(); return; }
  form.setAttribute('data-sending', '');
  const button = event.submitter ?? form.querySelector('button[type=submit]');
  if (!button?.classList.contains('button')) return;
  button.setAttribute('aria-busy', 'true');
  if (!button.querySelector('.spinner')) button.append(spinner());
});
addEventListener('pageshow', event => {
  if (!event.persisted) return;
  for (const form of document.querySelectorAll('form[data-sending]')) {
    form.removeAttribute('data-sending');
    for (const button of form.querySelectorAll('[aria-busy=true]')) {
      button.removeAttribute('aria-busy');
      button.querySelector('.spinner')?.remove();
    }
  }
});
