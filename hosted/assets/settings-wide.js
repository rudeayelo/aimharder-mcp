// The Settings index (/) on wide screens: Settings opens on the AimHarder
// connection tab there, as the tab bar shows. Loaded before the page is drawn,
// and only when no layer covers the index. Without it the index works at any
// width. The breakpoint is the shell's (src/ui/portal.css).
if (matchMedia('(min-width: 48rem)').matches) location.replace('/aimharder');
