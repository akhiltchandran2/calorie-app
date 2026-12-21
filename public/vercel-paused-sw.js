/* eslint-disable */
// ---- Vercel paused notice (same block in each app's service worker) ----
// When Vercel pauses the project (free plan usage limit) it answers every request with its own error page
// (402 DEPLOYMENT_DISABLED or 503 DEPLOYMENT_PAUSED) and none of the app's code runs. This worker is already on
// the phone, so it notices that answer and shows a page of its own instead: what happened, since when, and how
// long until it comes back when that's known. It checks again every minute and reloads once the app is back.
const PAUSE_KEY = "/__vercel-paused";
// When Vercel's monthly usage resets (ISO time), for the countdown. null: unknown, the page says so.
const VERCEL_RESET_AT = null;

function isVercelPaused(res) {
  if (!res || (res.status !== 402 && res.status !== 503)) return Promise.resolve(false);
  const head = `${res.headers.get("x-vercel-error") || ""}`;
  if (/DEPLOYMENT_(PAUSED|DISABLED)|PAYMENT_REQUIRED|PAUSED/i.test(head)) return Promise.resolve(true);
  // Vercel's own error page, without the header: look for its code in the text.
  return res
    .clone()
    .text()
    .then((t) => /DEPLOYMENT_(PAUSED|DISABLED)|deployment (?:has been|is) (?:paused|disabled)/i.test(t))
    .catch(() => false);
}

function pauseCache() {
  return caches.open("vercel-paused");
}

function readPause() {
  return pauseCache()
    .then((c) => c.match(PAUSE_KEY))
    .then((r) => (r ? r.json() : null))
    .catch(() => null);
}

function notePause() {
  return readPause().then((p) => {
    if (p) return p;
    const now = { since: Date.now() };
    return pauseCache()
      .then((c) => c.put(PAUSE_KEY, new Response(JSON.stringify(now), { headers: { "Content-Type": "application/json" } })))
      .then(() => {
        pausedSince = now.since;
        // Open pages reload, so they show the notice instead of failing quietly.
        // Wait a moment first: the open that found the pause may still be loading Vercel's page.
        return new Promise((ok) => setTimeout(ok, 1500))
          .then(() => self.clients.matchAll({ type: "window" }))
          .then((list) => list.forEach((c) => c.navigate && c.navigate(c.url).catch(() => {})))
          .then(() => now);
      });
  });
}

function clearPause() {
  return pauseCache()
    .then((c) => c.delete(PAUSE_KEY))
    .catch(() => {});
}

function pausedPage(appName, since, savedHref) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Paused · ${appName}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:17px/1.45 -apple-system,system-ui,sans-serif;background:#000;color:#f2f2f2;padding:24px;box-sizing:border-box}
main{max-width:360px;width:100%}h1{font-size:24px;line-height:30px;margin:0 0 8px}p{margin:0 0 12px;color:#a1a1aa;font-size:15px}
.box{border-radius:20px;background:#1c1c1f;padding:16px;margin:20px 0}.big{font-size:34px;line-height:40px;font-weight:600;color:#f2f2f2;font-variant-numeric:tabular-nums;margin:0}
.lab{font-size:13px;color:#a1a1aa;margin:0 0 4px}a,button{display:block;width:100%;box-sizing:border-box;text-align:center;padding:13px 20px;border-radius:999px;border:0;font:600 15px -apple-system,system-ui,sans-serif;text-decoration:none;margin-top:10px}
.pri{background:#f2f2f2;color:#000}.sec{background:#2a2a2e;color:#f2f2f2}
@media (prefers-color-scheme: light){body{background:#f2f2f4;color:#111113}.box{background:#fff}.big{color:#111113}.pri{background:#111113;color:#fff}.sec{background:#e4e4e7;color:#111113}p,.lab{color:#52525b}}</style></head>
<body><main role="main">
<h1>${appName} is paused</h1>
<p>Vercel, which hosts the app, paused it because the free plan's monthly usage limit was reached. Nothing is lost: your data is safe and the app comes back on its own.</p>
<div class="box">
<p class="lab" id="lab">Comes back in</p><p class="big" id="left">Not known yet</p>
<p class="lab" id="when" style="margin:8px 0 0"></p>
</div>
<p style="font-size:13px">Paused since <span id="since"></span>. Checking again every minute.</p>
<button class="pri" id="retry" type="button">Check now</button>
${savedHref ? `<a class="sec" href="${savedHref}">Open the last saved copy</a>` : ""}
</main>
<script>
var probe=${JSON.stringify(self.location.pathname)},since=${Number(since) || Date.now()},reset=${VERCEL_RESET_AT ? JSON.stringify(VERCEL_RESET_AT) : "null"};
function fmt(t){return new Date(t).toLocaleString([], {weekday:"short",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}
document.getElementById("since").textContent=fmt(since);
function tick(){var el=document.getElementById("left"),w=document.getElementById("when");
if(!reset){el.textContent="Not known yet";el.style.fontSize="24px";w.textContent="It returns when Vercel's monthly usage resets, or right away if the plan is upgraded.";return}
var ms=Date.parse(reset)-Date.now();if(ms<=0){el.textContent="Any moment now";w.textContent="Usage reset was due "+fmt(Date.parse(reset))+".";return}
var d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4);
el.textContent=d?d+" d "+h+" h":h?h+" h "+m+" min":m+" min";w.textContent="Usage resets "+fmt(Date.parse(reset))+".";}
tick();setInterval(tick,30000);
function check(){fetch(probe+"?_alive="+Date.now(),{cache:"no-store"}).then(function(r){if(r.ok)location.reload()}).catch(function(){})}
document.getElementById("retry").onclick=check;setInterval(check,60000);
</script></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "x-vercel-paused": "1" } });
}


// Call first in the worker, before any other fetch listener. With no pause recorded it leaves every request to
// the app's own handlers and only sends one HEAD for this static file per app open, to notice a pause.
// The pause is kept in a variable as well as the cache, so the check before respondWith stays synchronous.
let pausedSince = null;
readPause().then((p) => {
  pausedSince = p ? p.since : null;
});
self.vercelPauseGuard = function (appName, savedParam) {
  self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.mode !== "navigate" || req.method !== "GET") return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (savedParam && url.searchParams.has(savedParam)) {
      // The last copy this worker kept, while the server only answers with Vercel's paused page.
      const opts = { ignoreSearch: true };
      event.stopImmediatePropagation();
      event.respondWith(
        caches
          .match(req, opts)
          .then((hit) => hit || caches.match("/index.html", opts))
          .then((hit) => hit || caches.match("/", opts))
          .then((hit) => hit || fetch(req)),
      );
      return;
    }
    const saved = savedParam ? `${url.pathname}?${savedParam}=1` : null;
    if (pausedSince == null) {
      event.waitUntil(
        fetch(self.location.pathname + "?_probe=" + Date.now(), { method: "HEAD", cache: "no-store" })
          .then((res) => isVercelPaused(res))
          .then((paused) => {
            if (!paused) return;
            return notePause().then((p) => {
              pausedSince = p.since;
            });
          })
          .catch(() => {}),
      );
      return;
    }
    const since = pausedSince;
    event.stopImmediatePropagation();
    event.respondWith(
      fetch(req)
        .then((res) =>
          isVercelPaused(res).then((paused) => {
            if (paused) return pausedPage(appName, since, saved);
            pausedSince = null;
            return clearPause().then(() => res);
          }),
        )
        // Offline rather than paused: the saved copy, if the app keeps one.
        .catch(() => (saved ? Response.redirect(saved, 302) : pausedPage(appName, since, null))),
    );
  });
};
// ---- end Vercel paused notice ----
