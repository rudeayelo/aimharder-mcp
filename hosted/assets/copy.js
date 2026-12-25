// Copy buttons of copy blocks (src/ui/components.ts). Without this script the
// buttons stay hidden and the value can still be selected by hand.
for (const button of document.querySelectorAll('button[data-copy]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(button.dataset.copy); } catch { return; }
    const status = button.closest('.copy-block')?.querySelector('[role=status]');
    if (status) status.textContent = button.dataset.copied;
  });
}
