// A stand-in for the Reso website, to try the preview's zoom by hand (#40): http://localhost:3000/host
// shows PocketScore in a frame on the same origin (as the website's /pocketscore/ copy is), handing it a
// score. Everything else is passed to the dev server, which must be running on 5180:
//   (cd app && npx vite --port 5180 --host localhost)   then   node scripts/embed-host-server.mjs
// Same origin on purpose: Chrome blocks a page on localhost framing another localhost port (local network check).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 3000);
const UPSTREAM = Number(process.env.UPSTREAM || 5180);
http.createServer((req, res) => {
    const u = new URL(req.url, "http://localhost");
    if (u.pathname === "/host") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(fs.readFileSync(path.join(root, "scripts/embed-host.html")));
    }
    if (u.pathname === "/score") {
        const name = path.basename(u.searchParams.get("name") || "");
        const file = path.join(root, "real test musescores", name);
        if (!name.endsWith(".mscz") || !fs.existsSync(file)) {
            res.writeHead(404);
            return res.end("no such score");
        }
        res.writeHead(200, { "content-type": "application/octet-stream" });
        return fs.createReadStream(file).pipe(res);
    }
    const up = http.request({ host: "localhost", port: UPSTREAM, path: req.url, method: req.method, headers: { ...req.headers, host: "localhost:" + UPSTREAM } }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
    });
    up.on("error", () => { res.writeHead(502); res.end("PocketScore's dev server isn't running on " + UPSTREAM); });
    req.pipe(up);
}).listen(PORT, "localhost", () => console.log(`stand-in website: http://localhost:${PORT}/host`));
