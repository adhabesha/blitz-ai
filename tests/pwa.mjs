import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {chromium} = createRequire(import.meta.url)("playwright-core");
let disconnected = false;
const server = createServer((req,res) => {
  if (disconnected) return req.socket.destroy();
  const path = req.url === "/sw.js" ? "/static/sw.js" : req.url;
  if (path === "/crm") {
    res.setHeader("Content-Type","text/html");
    return res.end(readFileSync("templates/crm.html","utf8").split("<title>")[0]+"<title>ficx</title></head><body>Private</body>");
  }
  if (!/^\/static\/[\w./-]+$/.test(path) || path.includes("..")) return res.writeHead(404).end();
  const types = {js:"application/javascript",json:"application/manifest+json",html:"text/html",svg:"image/svg+xml",png:"image/png",woff2:"font/woff2"};
  try {
    res.setHeader("Content-Type",types[path.split(".").pop()] || "text/plain");
    res.end(readFileSync("."+path));
  } catch { res.writeHead(404).end(); }
});
if (!process.env.PWA_SITE) await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const base = process.env.PWA_SITE || "http://127.0.0.1:"+server.address().port;
const context = await chromium.launchPersistentContext("",{executablePath:process.env.CHROME_BIN,viewport:{width:390,height:844}});
try {
  if (process.env.PWA_SITE) await context.route(base+"/**", route => disconnected ? route.abort("internetdisconnected") : route.continue());
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(base+"/crm",{waitUntil:"domcontentloaded",timeout:120000});
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const {installabilityErrors:errors} = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(errors,[]);
  disconnected = true;
  await context.setOffline(true);
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByText("You're offline").waitFor({timeout:4000});
  const files = await page.evaluate(async () => (await (await caches.open("ficx-offline-v1")).keys()).map(r=>new URL(r.url).pathname));
  assert.deepEqual(files.sort(),["/static/ficx-symbol.svg","/static/fonts/inter.woff2","/static/offline.html"]);
  disconnected = false;
  await context.setOffline(false);
  await Promise.all([page.waitForEvent("domcontentloaded"),page.getByText("Try again").click()]);
  assert.equal(await page.getByText("You're offline").count(),0);
  console.log("Chrome installability, offline cache and reconnect passed",base);
} finally {
  await context.close();
  server.close();
}
