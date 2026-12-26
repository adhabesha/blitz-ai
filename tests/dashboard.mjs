// Local browser test with simulated authentication, sales, AI and Meta.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:850}});
    const errors=[],requests=[];
    page.setDefaultTimeout(4000);
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>sessionStorage.setItem("ficx.picked","1"));
    await page.route("**/*",async route=>{
      const req=route.request(),{pathname:p,search}=new URL(req.url());
      const js=body=>route.fulfill({contentType:"application/javascript",body});
      if(p==="/crm")return route.fulfill({contentType:"text/html",body:(await readFile("templates/crm.html","utf8")).replace(/{{.*?}}/g,'""')});
      if(p.startsWith("/static/"))return route.fulfill({path:p.slice(1)});
      if(p.endsWith("/firebase-app.js"))return js("export function initializeApp(){}");
      if(p.endsWith("/firebase-auth.js"))return js("export const getAuth=()=>({currentUser:{getIdToken:async()=>''}}),onAuthStateChanged=(a,f)=>f(a.currentUser),signOut=()=>{}");
      if(p.startsWith("/api/")){
        const perms=Object.fromEntries("reports leads tasks deals contacts companies team integrations".split(" ").map(k=>[k,"v"]));
        const data={
          "/api/workspace":{mode:"company",companies:[{id:"one",name:"Example",offerings:[{id:"abcd",name:"Service"}]}]},
          "/api/crm/me":{state:"ok",workspace:{name:"Example",currency:"USD"},me:{uid:"one",role:"owner"},perms},
          "/api/crm/team":{members:[]},
          "/api/crm/dashboard":req.method()==="POST"?{insight:"Sample insight"}:{growthMonth:"May",kpis:{tasksOpen:0,tasksOverdue:0,leads:4,qualified:3,appointments:2,won:1,revenue:500,leadConv:25,winRate:100,avgCycleDays:1,monthlyGrowth:25}},
          "/api/crm/ads":req.headers()["x-offerings"]?{unavailable:true}:{connected:true,roi:150,roas:2.5,adCurrency:"USD",spend:200}
        };
        requests.push([p+search,req.headers()["x-offerings"]]);
        return route.fulfill({json:data[p]||{}});
      }
      return route.abort();
    });
    try{
      await page.goto("https://local.test/crm");
      if(width<760)await page.getByText("Revenue and daily reports").click();
      else await page.locator("#nav .tx").first().waitFor();
      if(width>=760)assert.deepEqual(await page.locator("#nav .tx").allTextContents(),["Home","Inbox","Leads","Agents","Content","Ads","Reports","Settings"]);
      await page.getByText("150.0%",{exact:true}).waitFor();
      await page.locator(".sales-bar select").selectOption("1");
      await page.locator(".sales-bar input").fill("2025-06-03");
      await page.getByText("Daily report for 2025-06-03").waitFor();
      await page.getByText("AI insights",{exact:true}).click();
      await page.getByText("Sample insight").waitFor();
      await page.evaluate(()=>sessionStorage.setItem("ficx.offerings.one","abcd"));
      await page.locator(".sales-bar button").click();
      await page.getByText(/ROI needs whole-company/).waitFor();
      assert.ok(requests.some(([u,id])=>u==="/api/crm/dashboard?days=1&through=2025-06-03"&&id==="abcd"));
      assert.ok(await page.locator(".sales-body").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      assert.deepEqual(errors,[]);
    }catch(e){console.error(errors,(await page.locator("body").innerText()).slice(-450));throw e}
    await page.close();
  }
}finally{await browser.close()}
