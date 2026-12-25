// Forms in the page body: the pressed button shows a spinner (its Loading
// state) until the next page arrives, and a second press sends nothing more.
// Without this script the forms work the same; the browser shows its own progress.
const spinner = '<svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 0 1 9 9"/></svg>';
for (const form of document.querySelectorAll('main form[method=post]')) {
  form.addEventListener('submit', event => {
    if (form.dataset.sending) { event.preventDefault(); return; }
    form.dataset.sending = 'true';
    const button = event.submitter ?? form.querySelector('button[type=submit]');
    if (!button) return;
    button.setAttribute('aria-busy', 'true');
    if (!button.querySelector('.spinner')) button.insertAdjacentHTML('beforeend', spinner);
  });
}
// A page restored from the back-forward cache is ready again.
addEventListener('pageshow', event => {
  if (!event.persisted) return;
  for (const form of document.querySelectorAll('main form[data-sending]')) delete form.dataset.sending;
  for (const button of document.querySelectorAll('main [aria-busy=true]')) button.removeAttribute('aria-busy');
});
