// Exercise the real dashboard modules against synthetic accounts. No live provider calls.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright-core";
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome"});
const company={id:"company-1",name:"Sample Studio",website:"https://company.test/book?ref=demo"};
const account={id:"act_123456",name:"Example Ads",currency:"USD"};
const campaign={id:"123456789",name:"Spring trial",objective:"TRAFFIC",effective_status:"PAUSED"};
const pages=new Map(),errors=[],requests=[];
const firebase=`
export const initializeApp=x=>x,signOut=async()=>{};
const user={uid:"tester",displayName:"Sample",getIdToken:async()=>"fixture"};
export const getAuth=()=>({currentUser:user});
export const onAuthStateChanged=(a,fn)=>setTimeout(()=>fn(user),10);`;
const at=new Date(Date.now()-2*86400000).toISOString();
async function respond(route){
  const request=route.request(),{pathname:p,searchParams:q,origin}=new URL(request.url());
  const js=body=>route.fulfill({body,contentType:"application/javascript"});
  const json=data=>route.fulfill({json:data});
  if(p.includes("firebase")&&p.endsWith(".js"))return js(firebase);
  if(origin!=="https://ficx.test")return route.fulfill({body:""});
  if(p==="/dashboard"||p==="/crm"){
    const body=(await readFile("templates"+p+".html","utf8")).replace(/\{\{\.\w+\}\}/g,'"fixture"');
    return route.fulfill({body,contentType:"text/html"});
  }
  if(/^\/(static|runads|runadsgen)\//.test(p))return route.fulfill({path:"."+p});
  requests.push([p,request.method(),request.headers()["x-company"]]);
  if(p==="/api/rag/page" && process.env.FICX_TEST_ORIGIN){
    const response=await route.fetch({url:process.env.FICX_TEST_ORIGIN+p+new URL(request.url()).search});
    return route.fulfill({response});
  }
  if(p==="/api/workspace")return json({companies:[company],mode:"hybrid"});
  if(p==="/api/reports"||p==="/api/publish/scheduled")return json([]);
  if(p==="/api/social/status")return json({providers:{facebook:{connected:true}}});
  if(p==="/api/rag/context")return json({accounts:[{id:"facebook",name:"Facebook",connected:true,status:"ok"}]});
  if(p==="/api/rag/state"){
    if(q.get("list"))return json({items:[...pages.keys()].map(id=>({id}))});
    const key=q.get("id");
    if(request.method()==="POST"){
      const {state,revision}=request.postDataJSON();
      if(revision!==(pages.get(key)?.revision||0))return route.fulfill({status:409,body:"revision mismatch"});
      pages.set(key,{state,revision:revision+1});
    }
    return json(pages.get(key)||{state:null,revision:0});
  }
  if(p==="/api/rag/plan")return json({result:{
    summary:"Plan ready",split:{meta:300},risks:"Check access first",channels:{id:"meta",why:"Test"},
    audience:{targeting:"Local buyers"},weeks:[{week:1,kpis:{name:"Leads",target:4},steps:[
      {id:"access",title:"Check Page access",needs:"meta"},
      {id:"both",title:"Check two accounts",needs:"Facebook, Instagram"},
      {id:"unsupported",title:"Review extra channel",needs:42},
      {id:"network",title:"Network",needs:{platform:"linkedin"}},
      {id:"regular",title:"Confirm campaign",needs:["facebook","meta","none",null]},null
    ]}]
  }});
  if(p==="/api/rag/script")return json({script:{title:"A test title",primaryText:"A test message"},searched:true});
  if(p==="/api/adcreative")return json({concepts:[{adCopy:{headline:"Try it",primary:"Book a demo",description:"Today"}}]});
  if(p==="/api/ads/accounts")return json({accounts:[account],maxDaily:20});
  if(p==="/api/ads/launch")return json({account:"123456",campaignId:campaign.id,dailyBudget:10,summary:"Test campaign"});
  if(p==="/api/publish")return json({id:"pub1"});
  if(p==="/api/publish/status")return json({done:true,items:[{platform:"facebook",state:"done"}]});
  if(p==="/api/rag/performance"){
    if(!q.get("id"))return json({campaigns:[campaign]});
    if(q.get("ad"))return json({title:"Original headline",body:"Verified test creative"});
    const total={spend:70,clicks:52,leads:1,purchases:0,impressions:2000,frequency:1};
    return json({campaign,from:q.get("from"),to:q.get("to"),currency:"USD",total,ads:[{...total,id:"654321",name:"Ad A"}]});
  }
  if(p==="/api/crm/me")return json({state:"ok",workspace:{name:"Test"},me:{uid:"test",role:"owner"},perms:{leads:"vcex",integrations:"vce",reports:"v"},leadStatus:["new","qualified"]});
  if(p==="/api/crm/list")return json({items:[
    {id:"l1",name:"Matched lead",campaignId:campaign.id,status:"qualified",createdAt:at},
    {id:"l2",name:"Other campaign",campaignId:"987654",status:"new",createdAt:at}
  ]});
  if(p==="/api/crm/integrations")return json({formUrl:"https://ficx.test/crm/form/example/form?c=company-1",metaPages:[],metaWebhook:{},hookLog:[]});
  if(p==="/api/crm/whatsapp")return json({numbers:[]});
  if(p==="/api/crm/chats")return json({chats:[]});
  return json({});
}
const page=await browser.newPage({viewport:{width:1370,height:920}});
page.setDefaultTimeout(8500);
page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
page.on("dialog",d=>d.accept());
await page.route("**/*",respond);
await page.addInitScript(c=>{
  if(location.origin!=="https://ficx.test")return;
  localStorage.setItem("ficx.co",c.id);
  localStorage.setItem("ficx.coinfo",JSON.stringify(c));
  sessionStorage.setItem("ficx.picked","1");
},company);
const root=page.locator("#campaign-workspace"),click=name=>root.getByRole("button",{name,exact:true}).click();
const step=i=>root.locator(".rg-steps button").nth(i-1).click();
const expectText=t=>root.getByText(t,{exact:false}).first().waitFor();
const image={name:"test.jpg",mimeType:"image/jpeg",buffer:Buffer.from("test media")};
try{
  await page.goto("https://ficx.test/dashboard");
  await page.locator('[data-kind="runadsgen"]').click();
  await expectText("Use for ads");
  await root.getByLabel("Campaign name or offer").fill(campaign.name);
  await root.getByLabel("Monthly ad budget").fill("300");
  await root.getByLabel("Countries").fill("US");
  await root.locator("#rg-ack").check();
  await click("Analyze and build my 4-week plan");
  await expectText("Plan ready");
  await expectText("Targets: Leads 4");
  const openStep=async title=>{
    const card=root.locator(".rg-step").filter({hasText:title});
    await card.locator(".rg-sh").click();
    return card;
  };
  const access=await openStep("Check Page access");
  await access.getByText("Facebook connected").waitFor();
  assert.equal(await (await openStep("Check two accounts")).locator(".rg-chip").count(),2);
  await (await openStep("Review extra channel")).getByText(/Check which accounts/).waitFor();
  await (await openStep("Network")).getByText(/LinkedIn/).waitFor();
  assert.equal(await (await openStep("Confirm campaign")).locator(".rg-chip").count(),1);
  await access.getByRole("button",{name:"Mark done"}).click();
  await expectText("1/5");
  await root.locator(".rg-save").click();
  await root.locator(".rg-save:text-is('Saved')").waitFor();
  // Reopen a pre-fix record, including a phase with a single step and a mixed needs value.
  const legacy=pages.get("state").state;
  legacy.phases=[{id:"p",label:"Next month",steps:{title:"Review assets",needs:{instagram:true,facebook:false}}}];
  await page.reload();
  await page.locator('[data-kind="runadsgen"]').click();
  await expectText("Plan ready");await expectText("1/5");
  await root.locator("summary").filter({hasText:"Next month"}).click();
  await (await openStep("Review assets")).getByText(/instagram needed/).waitFor();
  assert.equal(await root.getByText(/is not a function|couldn’t load|\[object Object\]/).count(),0);
  console.log("Recovered a saved plan and preserved completed steps.");

  await step(2);await click("Tracking links");
  await expectText("Campaign link");
  assert.match(await root.locator(".rg-copy textarea").inputValue(),/ref=demo&.*utm_campaign=/);
  await root.getByLabel("Destination",{exact:true}).selectOption("form");
  await click("Use this company’s hosted form");
  assert.match(await root.locator(".rg-copy textarea").inputValue(),/c=company-1&.*utm_campaign=/);
  await click("WhatsApp");
  await page.frameLocator(".rg-frame").getByText("Connect number",{exact:true}).waitFor();
  await step(3);
  await click("Research & script");await click("Research top ads and write the script");await click("Generate similar ads");
  await click("Write brief, scripts and ads");await click("Use in Run ads");
  await root.getByPlaceholder("Headline (max 40 characters)").waitFor();
  await page.waitForFunction(()=>document.querySelector(".rg-tool input[placeholder^=Headline]")?.value==="Try it");
  await root.locator("input[type=file]").setInputFiles(image);
  await click("Create campaign (paused)");
  await expectText("Campaign created (PAUSED)");
  await click("Activate and start spending");await expectText("amount does not match");
  await click("Publish to all");
  await click("Image");await root.locator("input[type=file]").setInputFiles(image);
  assert.equal(await root.locator(".rg-tool .chip.on").count(),0);
  await click("Facebook Page");await click("Publish");await expectText("Finished.");
  await step(5);await expectText("Matched lead");
  assert.equal(await root.getByText("Other campaign").count(),0);
  await click("Chats");
  await page.frameLocator(".rg-frame").getByText("No conversations yet.",{exact:false}).waitFor();
  await step(6);await expectText("Best cost per result");
  await click("Save as a scorecard week");await expectText("Weekly report");
  await click("Edit");
  await root.getByLabel("Demos / orders").fill("1");await click("Add these numbers");
  await step(6);await click("Create similar ads");
  await page.waitForFunction(()=>Array.from(document.querySelectorAll(".rg-tool textarea")).some(e=>e.value.includes("Verified test creative")));
  await click("+ New campaign");await root.getByLabel("Campaign name or offer").waitFor();
  assert.equal(await root.getByLabel("Campaign name or offer").inputValue(),"");
  await root.getByLabel("Saved campaigns").selectOption("state");
  await expectText("Build on a winning ad");
  await page.setViewportSize({width:390,height:844});
  for(let i=1;i<=6;i++){
    await step(i);
    await page.waitForTimeout(220);
    const overflow=await root.evaluate(e=>e.scrollWidth-e.clientWidth);
    assert(overflow<=2,"Overflow in stage "+i+" by "+overflow+"px");
  }
  for(const p of ["/api/ads/launch","/api/publish","/api/rag/state","/api/rag/performance","/api/crm/list"]){
    const relevant=requests.filter(([path])=>path===p);
    assert(relevant.length&&relevant.every(([,method,c])=>c===company.id),"Company scope missing on "+p);
  }
  assert(!requests.some(([path])=>path==="/api/ads/action"),"Unconfirmed activation");
  assert.equal(pages.get("state").state.actuals.length,1);
  assert.equal(pages.get("state").state.actuals[0].outcomes,1);
  if(process.env.FICX_TEST_ORIGIN){
    await page.setViewportSize({width:1480,height:1050});
    await step(2);await click("Build a landing page");
    const maker=root.locator(".lp-maker");
    await maker.getByLabel("Headline",{exact:true}).fill("A tailored spring trial");
    await maker.getByLabel("Company logo",{exact:false}).setInputFiles({
      name:"logo.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64")
    });
    await maker.getByRole("button",{name:"Remove image"}).waitFor();
    await click("Sections");
    await maker.getByLabel("section type").selectOption("faq");await click("Add section");
    await maker.getByLabel("Question",{exact:true}).fill("What happens next?");
    await maker.getByLabel("Answer",{exact:true}).fill("We will send suggested times.");
    await click("Form");
    await maker.getByLabel("field type").selectOption("select");await click("Add field");
    await maker.getByLabel("Field label").last().fill("Team size");
    await maker.getByLabel("Choices",{exact:false}).last().fill("Small team\nLarge team");
    await maker.getByLabel("field type").selectOption("number");await click("Add field");
    await maker.getByLabel("Field label").last().fill("Seats");
    await maker.getByLabel("Submit button").fill("Request trial");
    await click("Thank you");
    await maker.getByLabel("Thank-you heading").fill("Your trial request is in");
    await click("Phone preview");
    await page.frameLocator(".lp-frame").getByText("Your trial request is in").waitFor();
    await click("Full screen");
    await page.frameLocator(".lp-expanded").getByText("Your trial request is in").waitFor();
    await click("Close preview");
    await click("Save draft");await expectText("Draft saved");
    await click("Publish page");await expectText("Page published");
    const campaignURL=new URL(await maker.getByRole("link",{name:/Open live page/}).getAttribute("href"));
    assert.match(campaignURL.pathname,/^\/p\/[0-9a-f]{32}$/);
    assert.equal(campaignURL.searchParams.get("utm_source"),"meta");
    const visitor=await browser.newPage({viewport:{width:390,height:844}});
    visitor.setDefaultTimeout(6000);
    await visitor.goto(process.env.FICX_TEST_ORIGIN+campaignURL.pathname+campaignURL.search);
    await visitor.getByText("A tailored spring trial").waitFor();
    assert.equal(await visitor.locator(".brand img").evaluate(e=>e.complete&&e.naturalWidth>0),true);
    assert.equal(await visitor.locator("main.split").evaluate(e=>getComputedStyle(e).display),"grid");
    await visitor.setViewportSize({width:1360,height:880});
    assert(await visitor.locator("form").evaluate(e=>e.getBoundingClientRect().x>innerWidth/2));
    await visitor.setViewportSize({width:390,height:844});
    await visitor.locator("summary").click();
    await visitor.getByText("We will send suggested times.").waitFor();
    assert(await visitor.evaluate(()=>document.body.scrollWidth<=innerWidth));
    assert.equal(await visitor.locator(".brand").getAttribute("href"),company.website);
    await visitor.getByLabel("Email").fill("mobile@example.com");
    await visitor.getByLabel("Team size").selectOption("Small team");
    await visitor.getByLabel("Seats").fill("25");
    await visitor.getByRole("button",{name:/Request trial/}).click();
    await visitor.waitForURL("**/thank-you?ref=*");
    await visitor.getByText("Your trial request is in").waitFor();
    await visitor.close();
    await click("Use in Run ads");
    assert.equal(await root.getByPlaceholder("https://yourwebsite.com/landing-page").inputValue(),campaignURL.href);
    await step(6);await expectText("Submission rate");await expectText("100.0%");
    await step(2);await click("Landing page");
    assert.equal(await maker.getByLabel("Headline",{exact:true}).inputValue(),"A tailored spring trial");
    await maker.getByLabel("Headline",{exact:true}).fill("Revised campaign");
    await click("Publish changes");await expectText("Page published");
    assert.equal(await maker.getByRole("link",{name:/Open live page/}).getAttribute("href"),campaignURL.href);
    await click("Unpublish");await expectText("Page offline");
    assert(requests.filter(([path])=>path==="/api/rag/page").every(([,method,c])=>c===company.id));
    console.log("Published, submitted, measured, edited and unpublished a campaign landing page.");
  }
  await page.waitForTimeout(500);
  await page.goto("https://ficx.test/crm?an=runadsgen");
  await page.frameLocator("#anframe").locator(".rg-steps").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Passed desktop and mobile campaign flow, company isolation and spending checks.");
}catch(e){
  console.log((await root.innerText({timeout:1500}).catch(()=>"")).slice(0,1700));
  for(const f of page.frames().slice(1))console.log((await f.locator("body").innerText().catch(()=>"")).slice(-600));
  throw e;
}finally{await browser.close()}
