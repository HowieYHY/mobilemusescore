// Safety net (14 Dec 2026): if the app's own script has not run to its end 12 seconds after the page loaded (a
// stored copy with a file missing or out of date leaves the bare start page, as on the user's phone), offer to
// repair. Repair removes only the app's stored program files (its service worker and cache) and reloads; scores,
// notes, settings and recent scores are kept. A plain script in a file of its own: the page's content security
// policy allows no inline script, and it must run even when the app's own script can't. main.ts sets
// window.__pocketscoreStarted as its last line and removes the banner.
(function () {
  if (/[?&]embed=/.test(location.search)) { return; }
  setTimeout(function () {
    if (window.__pocketscoreStarted || document.getElementById("repair-bar")) { return; }
    var bar = document.createElement("div");
    bar.id = "repair-bar";
    bar.setAttribute("role", "alert");
    bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:2147483000;display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:center;padding:14px 16px calc(14px + env(safe-area-inset-bottom));background:#1e2a3a;color:#fff;font:15px/1.4 system-ui,sans-serif;";
    var msg = document.createElement("span");
    msg.textContent = "PocketScore didn't start. Repairing reloads it; your scores and notes stay on this device.";
    var go = document.createElement("button");
    go.type = "button";
    go.className = "btn primary";
    go.textContent = "Repair";
    go.onclick = function () {
      if (navigator.onLine === false) { msg.textContent = "Repair needs internet. Connect, then tap Repair again."; return; }
      go.disabled = true;
      msg.textContent = "Repairing…";
      var scope = new URL("./", location.href).href;
      Promise.resolve()
        .then(function () { return navigator.serviceWorker ? navigator.serviceWorker.getRegistrations() : []; })
        .then(function (rs) { return Promise.all(rs.filter(function (r) { return r.scope === scope; }).map(function (r) { return r.unregister(); })); })
        .then(function () { return window.caches ? caches.keys() : []; })
        .then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("pocketscore-") === 0; }).map(function (k) { return caches.delete(k); })); })
        .catch(function () {})
        .then(function () { location.reload(); });
    };
    bar.appendChild(msg);
    bar.appendChild(go);
    document.body.appendChild(bar);
  }, 12000);
})();
