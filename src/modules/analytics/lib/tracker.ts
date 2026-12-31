/**
 * Fraktal Analytics — client-side tracker.
 * No cookies, no localStorage, no fingerprinting.
 * Sends browser confirmation: sendBeacon on the same origin, fetch (application/json, no credentials,
 * keepalive) when the collector lives on another origin. Never text/plain: Astro checkOrigin answers 403.
 * For humans the server stores it as kind 'confirm' (proof of a real browser), not as a second page view.
 * With act=true the first real interaction sends one 'act' signal (a flag only), so readers can tell people
 * from browser robots. Off by default: the privacy pages must name this signal before it is switched on.
 * Respects DNT for humans. Tracks ALL visitors including bots.
 * Bot classification happens server-side based on User-Agent.
 */

const ACT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];

/** true = endpoint na innej domenie niz strona (strona statyczna -> kolektor SSR). */
export function isCrossOrigin(endpoint: string, origin: string): boolean {
  return /^https?:\/\//i.test(endpoint) && endpoint.indexOf(origin + '/') !== 0;
}

export function trackPageView(siteId: string, endpoint: string, act: boolean = false): void {
  // Respect DNT for humans (bots don't typically set DNT)
  const isLikelyBot = navigator.webdriver ||
    /bot|crawl|spider|scrape|headless/i.test(navigator.userAgent);
  if (!isLikelyBot && (navigator.doNotTrack === '1' || (navigator as any).globalPrivacyControl)) {
    return;
  }

  const data = {
    site_id: siteId,
    path: location.pathname,
    referrer: document.referrer || '',
    screen: screen ? `${screen.width}x${screen.height}` : '',
    wd: navigator.webdriver ? 1 : 0,
    timestamp: new Date().toISOString(),
  };

  const cross = isCrossOrigin(endpoint, location.origin);
  const post = (payload: Record<string, unknown>) => {
    try {
      const body = JSON.stringify(payload);
      if (!cross && navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }));
      } else {
        fetch(endpoint, {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          credentials: 'omit',
          mode: 'cors',
        }).catch(() => {});
      }
    } catch {
      // silently fail — analytics must never break the page
    }
  };
  const send = () => post(data);

  // Defer to avoid blocking main thread
  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(send);
  } else {
    setTimeout(send, 1500);
  }

  // Ruch na stronie (tylko gdy act=true): jeden sygnal na odslone, sama flaga (bez ekranu i zrodla).
  if (!act || navigator.webdriver) return;
  let done = false;
  const onAct = (e: Event) => {
    if (done || e.isTrusted === false) return;
    done = true;
    for (const name of ACT_EVENTS) window.removeEventListener(name, onAct, true);
    post({ site_id: siteId, path: location.pathname, act: 1, timestamp: new Date().toISOString() });
  };
  for (const name of ACT_EVENTS) window.addEventListener(name, onAct, { capture: true, passive: true });
}
