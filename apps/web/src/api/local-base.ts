// Keep browser development requests on the same loopback host as the page so
// session cookies do not become third-party cookies (localhost vs 127.0.0.1).
export function localBrowserApiBase(base: string, pageHostname: string): string {
  const loopback = new Set(["localhost", "127.0.0.1"]);
  if (!loopback.has(pageHostname)) return base;
  try {
    const url = new URL(base);
    if (!loopback.has(url.hostname) || !["http:", "https:"].includes(url.protocol)) return base;
    url.hostname = pageHostname;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return base;
  }
}
