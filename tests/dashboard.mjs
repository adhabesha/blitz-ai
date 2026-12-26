// Local browser test with simulated authentication, sales, AI and Meta.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  for(const width of [390,1440]){
    const page=await browser.newPage({locale:"en-US",viewport:{width,height:width===390?844:960}});
    const errors=[],requests=[],drafts=[];
    page.setDefaultTimeout(4000);
    page.on("pageerror",e=>errors.push(e.stack));
    await page.clock.setFixedTime(new Date("2026-11-30T12:00:00Z"));
    await page.addInitScript(()=>{sessionStorage.setItem("ficx.picked","1");localStorage.setItem("bz-theme","light")});
    await page.route("**/*",async route=>{
      const req=route.request(),{pathname:p,search}=new URL(req.url());
      const js=body=>route.fulfill({contentType:"application/javascript",body});
      if(p==="/crm")return route.fulfill({contentType:"text/html",body:(await readFile("templates/crm.html","utf8")).replace(/{{.*?}}/g,'""')});
      if(p.startsWith("/static/"))return route.fulfill({path:p.slice(1)});
      if(p.endsWith("/firebase-app.js"))return js("export function initializeApp(){}");
      if(p.endsWith("/firebase-auth.js"))return js("export const getAuth=()=>({currentUser:{getIdToken:async()=>''}}),onAuthStateChanged=(a,f)=>f(a.currentUser),signOut=()=>{}");
      if(p.startsWith("/api/")){
        const perms=Object.fromEntries("reports leads tasks deals contacts companies team integrations".split(" ").map(k=>[k,"v"]));
        perms.leads="vec";
        const series=[10,18,16,24,20,15,18,29,34,27,26,31,42,37,31,29,35,32,40,49,43,36,40,51,48,44,50,61,53,60];
        const daily=series.map((v,i)=>({date:new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10),revenue:v*100,leads:v+12,qualified:Math.round(v/2)+i%4,appointments:Math.round(v/6)+i%3,won:Math.round(v/9)+i%2}));
        const total=k=>daily.reduce((sum,r)=>sum+r[k],0);
        const bySource=["Instagram","Facebook","Website","WhatsApp","Referral"].map((label,i)=>({label,leads:[504,372,260,152,total("leads")-1288][i],convRate:10}));
        const sample={demo:true,daily,bySource,leadStatus:{new:total("leads")-total("qualified"),qualified:total("qualified")},growthMonth:"Nov 2026",monthly:[{month:"2026-11",leads:total("leads"),revenue:total("revenue")}],kpis:{...Object.fromEntries(["leads","qualified","won","revenue","appointments"].map(k=>[k,total(k)])),leadConv:12.8,monthlyGrowth:24.6,winRate:62,avgCycleDays:12,tasksOpen:5,tasksOverdue:1}};

        if(p==="/api/crm/marketing"&&req.method()==="POST")drafts.push({...req.postDataJSON(),draft:"Sample draft"});
        const data={
          "/api/crm/marketing":{roles:{Copywriter:"Write a post"},items:drafts},
          "/api/workspace":{mode:"company",companies:[{id:"one",name:"Studio North",offerings:[{id:"abcd",name:"Service"}]}]},
          "/api/crm/me":{state:"ok",workspace:{name:"Studio North",currency:"USD"},me:{uid:"one",role:"owner"},perms},
          "/api/crm/team":{members:[{uid:"one",name:"Alex Morgan"}]},
          "/api/crm/dashboard":req.method()==="POST"?{insight:"Sample insight"}:sample,
          "/api/crm/ads":req.headers()["x-offerings"]?{unavailable:true}:{connected:true,roi:150,roas:2.5,adCurrency:"USD",spend:200}
        };
        requests.push([p+search,req.headers()["x-offerings"]]);
        return route.fulfill({json:data[p]||{}});
      }
      return route.abort();
    });
    try{
      await page.goto("https://local.test/crm");
      await page.locator('.fx-dashboard').waitFor();if(width<760)assert.deepEqual(await page.locator(".ma-tab").allTextContents(),["Home","Inbox","Create","Leads","More"]);
      if(width>=760)assert.deepEqual(await page.locator("#nav .tx").allTextContents(),["Home","Inbox","Leads","Agents","Content","Ads","Reports","Settings"]);
      await page.getByText("150.0%",{exact:true}).waitFor();
      await page.evaluate(()=>document.fonts.ready);
      for(const theme of ["light","dark"]){
        if(theme==="dark")await page.getByRole("button",{name:"Change appearance"}).click();
        await page.waitForTimeout(300);
        if(process.env.CAPTURE)await page.screenshot({path:"docs/screens/"+theme+"-"+width+".png"});
        assert.ok(await page.locator(".sales-body").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      }
      await page.locator(".fx-canvas").press("ArrowLeft");
      assert.equal(await page.locator(".fx-canvas").getAttribute("aria-valuenow"),"28");
      await page.locator(".fx-switch").first().click();
      await page.locator(".fx-switch").last().click();
      await page.getByText("Lead status",{exact:true}).waitFor();
      await page.getByText("Last 30 days").click();
      await page.locator(".fx-dates select").selectOption("1");
      await page.locator(".fx-dates input").fill("2025-06-03");
      await page.getByText("Apply",{exact:true}).click();
      await page.getByText("Daily report for 2025-06-03").waitFor();
      await page.getByText("Generate",{exact:true}).click();
      await page.getByText("Sample insight").waitFor();
      await page.getByText("All offerings",{exact:true}).click();
      await page.getByLabel("Service",{exact:true}).check();
      await page.getByText("Apply",{exact:true}).click();
      await page.getByText(/ROI needs whole-company/).waitFor();
      assert.ok(requests.some(([u,id])=>u==="/api/crm/dashboard?days=1&through=2025-06-03"&&id==="abcd"));
      assert.ok(await page.locator(".sales-body").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if(width<760){
        await page.locator('.ma-tab[data-k="create"]').click();await page.locator(".ma-x").click();
        await page.locator('.ma-tab[data-k="menu"]').click();
        await page.locator(".ma-mrow").filter({hasText:"Marketing team"}).click();
      }else{
        await page.getByText("Content",{exact:true}).click();await page.locator('#nav [data-k="marketing"]').click();
      }
      await page.getByText("No drafts this month.").waitFor();
      await page.getByPlaceholder(/Describe the goal/).fill("Trial brief");
      await page.getByText("Create draft",{exact:true}).click();
      await page.getByText("Use as next brief").click();
      assert.equal(await page.getByPlaceholder(/Describe the goal/).inputValue(),"Sample draft");
      assert.equal(drafts.length,1);
      await page.getByText("Copy to Publish").click();
      assert.equal(await page.locator("#anwrap").isVisible(),false);
      assert.deepEqual(errors,[]);
    }catch(e){console.error(errors,(await page.locator("body").innerText()).slice(-450));throw e}
    await page.close();
  }
}finally{await browser.close()}
