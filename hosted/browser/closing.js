// The closing: its background moves like the hero's, a slow glow over one color,
// and its button stops and resumes both.
const look = { still: [0.1, 0.25], drift: [0.35, 0] };

export function playClosing(end, background) {
  const button = end.querySelector('.motion-pause');
  button.onclick = () => { background.paused = !background.paused; };
  background.add(end, look, living => {
    // As in the hero: a button that goes away with the focus leaves it in its place, not at the top of the page.
    if (!living && document.activeElement === button) {
      const closing = end.querySelector('.end-closing');
      closing.tabIndex = -1;
      closing.focus({ preventScroll: true });
    }
    button.hidden = !living;
    end.toggleAttribute('data-paused', background.paused);
    button.ariaLabel = button.dataset[background.paused ? 'resume' : 'pause'];
  });
}
