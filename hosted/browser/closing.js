// The closing: its background moves like the hero's, a slow glow over one color,
// and its button stops and resumes both.
const look = { still: [0.1, 0.25], drift: [0.35, 0] };

export function playClosing(end, background) {
  const button = end.querySelector('.motion-pause');
  button.onclick = () => { background.paused = !background.paused; };
  background.add(end, look, living => {
    button.hidden = !living;
    end.toggleAttribute('data-paused', background.paused);
    button.ariaLabel = button.dataset[background.paused ? 'resume' : 'pause'];
  });
}
