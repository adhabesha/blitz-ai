// All authorization, credentials and provider responses stay inside the test.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try{
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:844}});
  page.setDefaultTimeout(10000);
  const errors=[],starts=[],saves=[];
  let connected=false;
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async route=>{
   const req=route.request(),{pathname:p,origin}=new URL(req.url());
   const json=data=>route.fulfill({json:data});
   if(origin==="https://provider.test"){
    connected=true;starts.push(req.frame()===page.mainFrame());
    return route.fulfill({contentType:"text/html",body:"Provider sign-in"});
   }
   if(p==="/crm"){assert.equal(new URL(req.url()).searchParams.get("an"),"socialc");return route.fulfill({contentType:"text/html",body:`<html data-theme="light"><body class="bz"><iframe src="/dashboard?embed=1&kind=socialc&social=ok&p=facebook"></iframe></body></html>`})}
   if(p==="/host")return route.fulfill({contentType:"text/html",body:`<html data-theme="light"><link rel="stylesheet" href="/static/glass.css"><body class="bz"><iframe width="100%" height="700" src="/dashboard?embed=1&kind=socialc"></iframe></body></html>`});
   if(p==="/dashboard")return route.fulfill({contentType:"text/html",body:(await readFile("templates/dashboard.html","utf8")).replace(/{{.*?}}/g,'""')});
   if(p.includes("firebase")&&p.endsWith(".js"))return route.fulfill({contentType:"application/javascript",body:"export const initializeApp=x=>x,signOut=async()=>{},getAuth=()=>({currentUser:{uid:'test',getIdToken:async()=>''}}),onAuthStateChanged=(a,f)=>setTimeout(()=>f(a.currentUser),1)"});
   if(origin!=="https://ficx.test")return route.abort();
   if(/^\/(static|runads|runadsgen)\//.test(p))return route.fulfill({path:"."+p});
   if(p==="/api/crm/whatsapp")return json({webhookUrl:"https://ficx.test/api/crm/meta/webhook",verifyToken:"example-only",appSecretSet:true});
   if(p==="/api/crm/whatsapp/connect"){saves.push(req.postDataJSON());return json({display:"Test number"})}
   if(p==="/api/google/status")return json({configured:true});
   if(p==="/api/social/status")return json({admin:true,providers:{...Object.fromEntries(["tiktok","linkedin","reddit","threads","pinterest","x"].map(k=>[k,{configured:true}])),...Object.fromEntries(["telegram","bluesky"].map(k=>[k,{configured:true,keyForm:[{k:"a",label:"Account"},{k:"b",label:"Credential",secret:true}]}])),facebook:{connected,configured:true,redirect:"https://ficx.test/auth/facebook/callback"},instagram:{configured:false}}});
   if(p==="/api/crm/integrations")return json({metaWebhook:{url:"https://ficx.test/api/crm/meta/webhook",verifyToken:"test-webhook"}});
   if(p==="/api/social/start"){assert.equal(req.postDataJSON().provider,"facebook");return json({url:"https://provider.test/authorize"})}
   if(p==="/api/workspace")return json({mode:"hybrid",companies:[]});
   if(p==="/api/reports"||p==="/api/publish/scheduled")return json([]);
   return json({});
  });
  await page.addInitScript(()=>sessionStorage.setItem("ficx.picked","1"));
  await page.goto("https://ficx.test/host");
  const frame=page.frameLocator("iframe"),dialog=page.getByRole("dialog");
  const click=(loc,name)=>loc.getByRole("button",{name,exact:true}).click();
  const next=()=>click(dialog,"Next");
  await click(frame,"Connect Facebook");
  await click(dialog,"Use an existing Page");
  await next();await click(dialog,"Close");
  await click(frame,"Connect Facebook");
  await click(dialog,"Resume setup");
  await dialog.getByText("Check business access").waitFor();
  await next();await click(dialog,"Facebook login unavailable?");
  await dialog.getByText("Check app availability").waitFor();
  await click(dialog,"Developer setup");await next();await next();
  assert.equal(await dialog.locator("input").first().inputValue(),"https://ficx.test/auth/facebook/callback");
  assert.equal(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  await click(dialog,"Close");
  await click(frame,"Set up Instagram");await click(dialog,"Use an existing Page");await next();await next();await next();
  assert.equal(await dialog.getByText("Continue to Facebook").count(),0);
  await click(dialog,"Close");
  if(width===390){
   for(const label of ["TikTok","LinkedIn","Reddit","Threads","Pinterest","X (Twitter)","Google","Telegram","Bluesky"]){
    await click(frame,["Telegram","Bluesky"].includes(label)?"Set up "+label:"Connect "+label);
    await click(dialog,"Use my account");await next();
    if(["Telegram","Bluesky"].includes(label))assert.equal(await dialog.locator("input").count(),2);
    else await dialog.getByRole("button",{name:/Continue to/}).waitFor();
    await click(dialog,"Close");
   }
  }
  await click(frame,"Set up WhatsApp");await click(dialog,"Use a test number");
  await next();await next();await next();
  assert.equal(await dialog.locator('input[type="password"]').inputValue(),"example-only");
  await next();await next();
  await dialog.getByLabel("Phone number ID").fill("123456789");
  await dialog.getByLabel("Access token").fill("test-only");
  await click(dialog,"Connect number");
  await dialog.getByText("Connected Test number").waitFor();
  assert.deepEqual(saves,[{phoneId:"123456789",token:"test-only"}]);
  assert.equal(await page.evaluate(()=>JSON.stringify(sessionStorage).includes("test-only")),false);
  await click(dialog,"Done");
  await click(frame,"Facebook Page");
  await click(dialog,"Use an existing Page");await next();await next();
  await click(dialog,"Continue to Facebook");
  await page.waitForURL("https://provider.test/authorize");
  assert.deepEqual(starts,[true]);
  await page.goto("https://ficx.test/dashboard?social=ok&p=facebook");
  await click(dialog,"Set up messages and leads");
  await dialog.getByText("Connect the Page to Inbox").waitFor();
  assert.equal(await dialog.locator('input[type="password"]').inputValue(),"test-webhook");
  assert.deepEqual(errors,[]);
  console.log(width,"account setup, recovery, WhatsApp and top-level consent passed");
  await page.close();
 }
}finally{await browser.close()}
