"use client";

// Stops the page behind a sheet or full-screen view from scrolling.
// iOS Safari ignores overflow:hidden on <body> for touch scrolling, so the
// body is pinned with position:fixed at the current offset and restored on
// unlock. The app's own scroll container (PullToRefresh, [data-scroller]) is
// stopped too. Counted, so nested overlays unlock only when the last one closes.
let locks = 0;
let savedY = 0;

export function lockScroll(): () => void {
  if (locks++ === 0) {
    savedY = window.scrollY;
    const b = document.body.style;
    b.position = "fixed";
    b.top = `-${savedY}px`;
    b.left = "0";
    b.right = "0";
    b.overflow = "hidden";
    const scroller = document.querySelector<HTMLElement>("[data-scroller]");
    if (scroller) scroller.style.overflowY = "hidden";
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks > 0) return;
    const b = document.body.style;
    b.position = b.top = b.left = b.right = b.overflow = "";
    const scroller = document.querySelector<HTMLElement>("[data-scroller]");
    if (scroller) scroller.style.overflowY = "";
    window.scrollTo(0, savedY);
  };
}
