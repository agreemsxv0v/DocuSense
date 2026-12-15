// A web page cannot tell whether an app is installed. After a link to an app is tapped, the
// page is left (hidden) if the app opened; if it stays in view, the app probably did not.

export type Watched = {
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
  visibilityState?: string
}

/** Calls onStayed if the page is still in view after `wait` ms. Returns a function that stops the watch. */
export const watchForOpen = (
  onStayed: () => void,
  { wait = 2500, doc = document as Watched, win = window as Watched, set = setTimeout, clear = clearTimeout } = {}
) => {
  const stop = () => {
    clear(timer)
    doc.removeEventListener('visibilitychange', left)
    win.removeEventListener('pagehide', stop)
    win.removeEventListener('blur', stop)
  }
  // the page went to the background: an app took over
  const left = () => {
    if (doc.visibilityState === 'hidden') stop()
  }
  const timer = set(() => {
    stop()
    onStayed()
  }, wait)

  doc.addEventListener('visibilitychange', left)
  win.addEventListener('pagehide', stop)
  win.addEventListener('blur', stop)
  return stop
}
