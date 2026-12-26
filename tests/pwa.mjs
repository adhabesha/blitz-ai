import {connect} from "node:net";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {chromium} = createRequire(import.meta.url)("playwright-core");
let disconnected = false;
const server = createServer((req,res) => {
  if (disconnected) return req.socket.destroy();
  const path = req.url === "/sw.js" ? "/static/sw.js" : req.url.split("?")[0];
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
// Chrome's offline emulation can leave service workers online. For the
// live test, disconnect the test browser's HTTPS tunnels without reading TLS.
const proxy = createServer();
const sockets = new Set();
proxy.on("connect",(req,client,head)=>{
  if (disconnected) return client.destroy();
  const [host,port]=req.url.split(":");
  if (port!=="443" || !/^[a-z0-9.-]+$/.test(host)) return client.destroy();
  const upstream = connect(443,host,()=>{
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    upstream.write(head);
    upstream.pipe(client).pipe(upstream);
  });
  for(const socket of [client,upstream]){
    sockets.add(socket);
    socket.on("error",()=>socket.destroy());
    socket.on("close",()=>sockets.delete(socket));
  }
});
if (process.env.PWA_SITE) await new Promise(resolve=>proxy.listen(0,"127.0.0.1",resolve));
const context = await chromium.launchPersistentContext("",{
  proxy:process.env.PWA_SITE ? {server:"http://127.0.0.1:"+proxy.address().port} : undefined,
  executablePath:process.env.CHROME_BIN,viewport:{width:390,height:844}});
try {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(base+"/crm",{waitUntil:"domcontentloaded",timeout:120000});
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const {installabilityErrors:errors} = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(errors,[]);
  if (process.env.PWA_SITE) await page.waitForURL(base+"/app");
  disconnected = true;
  for (const socket of sockets) socket.destroy();
  await context.setOffline(true);
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByText("You're offline").waitFor({timeout:4000});
  const files = await page.evaluate(async () => (await (await caches.open("ficx-offline-v3")).keys()).map(r=>new URL(r.url).pathname));
  assert.deepEqual(files.sort(),["/static/ficx-symbol.svg","/static/ficx-tab-72fc8858.png","/static/fonts/inter.woff2","/static/offline.html"]);
  disconnected = false;
  await context.setOffline(false);
  await Promise.all([page.waitForEvent("domcontentloaded"),page.getByText("Try again").click()]);
  assert.equal(await page.getByText("You're offline").count(),0);
  console.log("Chrome installability, offline cache and reconnect passed",base);
} finally {
  await context.close();
  server.close();
  if (proxy.listening) proxy.close();
}
