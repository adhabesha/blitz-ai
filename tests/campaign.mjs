// Exercise the real dashboard modules against synthetic accounts. No live provider calls.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome"});
const company={id:"company-1",name:"Sample Studio",website:"https://company.test/book?ref=demo"};
const account={id:"act_123456",name:"Example Ads",currency:"USD"};
const campaign={id:"123456789",name:"Spring trial",objective:"TRAFFIC",effective_status:"PAUSED"};
const pages=new Map(),errors=[],requests=[];
const plan={
  summary:"Plan ready",split:{meta:300},
  weeks:[1,2,3,4].map(week=>({week,title:"Test week "+week,steps:[{id:"verify",title:"Check the campaign"}]}))
};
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
  if(p.endsWith("/chart.umd.min.js"))return js("window.Chart=class{destroy(){}}");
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
  if(p==="/api/rag/context")return json({accounts:[{id:"facebook",name:"Facebook",connected:true,status:"ok",handle:"Sample Page"}]});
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
  if(p==="/api/rag/plan")return json({result:plan});
  if(p==="/api/rag/script")return json({script:{title:"A test title",primaryText:"A test message"},searched:true});
  if(p==="/api/adcreative")return json({concepts:[{adCopy:{headline:"Try it",primary:"Book a demo",description:"Today"}}]});
  if(p==="/api/ads/accounts")return json({accounts:[account],maxDaily:20});
  if(p==="/api/ads/launch")return json({account:"123456",campaignId:campaign.id,dailyBudget:10,summary:"Test campaign"});
  if(p==="/api/publish"){assert.equal(request.headers()["x-approved"],p);return json({id:"pub1"})}
  if(p==="/api/publish/status")return json({done:true,items:[{platform:"facebook",state:"done"}]});
  if(p==="/api/rag/performance"){
    if(!q.get("id"))return json({campaigns:[campaign]});
    if(q.get("ad"))return json({title:"Original headline",body:"Verified test creative"});
    const total={spend:70,clicks:52,leads:1,purchases:0,impressions:2000,frequency:1};
    return json({campaign,from:q.get("from"),to:q.get("to"),currency:"USD",total,ads:[{...total,id:"654321",name:"Ad A"}]});
  }
  if(p==="/api/crm/me")return json({state:"ok",workspace:{name:"Test"},me:{uid:"test",role:"owner"},perms:{leads:"vcex",integrations:"vce",reports:"v"},leadStatus:["new","qualified"]});
  if(p==="/api/crm/dashboard")return json({kpis:{revenue:0,won:0,winRate:0,pipeline:0,forecast:0,leads:0,leadConv:0,avgDeal:0,tasksOpen:0,tasksOverdue:0}});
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
  assert(!((await root.innerText()).includes("undefined")));
  await root.getByLabel("Campaign name or offer").fill(campaign.name);
  await root.getByLabel("Monthly ad budget").fill("300");
  await root.getByLabel("Countries").fill("US");
  await root.locator("#rg-ack").check();
  await click("Analyze and build my 4-week plan");
  await expectText("Plan ready");
  await page.setViewportSize({width:390,height:844});
  await click("Campaign brief");
  await root.getByLabel("Monthly planning limit").fill("300");
  await root.getByLabel("Who should see it?").fill("Business owners");
  await root.locator("#rg-ack").check();
  const retry=()=>click("Re-analyze with these inputs");
  const next=root.getByRole("button",{name:"Next · Set up →"});
  async function holdAnalysis(){
    const {promise,resolve}=Promise.withResolvers();
    await page.route("**/api/rag/plan",resolve,{times:1});
    await retry();
    await expectText("Building your four-week plan");
    assert(await next.isDisabled());
    assert(await root.getByRole("button",{name:"Strategy & weeks"}).isDisabled());
    assert(await root.getByLabel("Saved campaigns").isDisabled());
    return promise;
  }
  const canceled=await holdAnalysis();
  await click("Cancel analysis");
  assert(await root.locator("#rg-ack").isChecked());
  assert.equal(await root.getByLabel("Who should see it?").inputValue(),"Business owners");
  await click("View saved plan");
  await expectText("Plan ready");
  await click("Campaign brief");
  await root.locator("#rg-ack").check();
  await page.clock.install();
  const timedOut=await holdAnalysis();
  await page.clock.fastForward(66000);
  await expectText("The request timed out");
  assert(await next.isEnabled());
  assert(await root.locator("#rg-ack").isChecked());
  const incomplete=await holdAnalysis();
  await incomplete.fulfill({json:{result:{weeks:[]}}});
  await expectText("incomplete plan");
  await click("View saved plan");
  await expectText("Plan ready");
  await click("Campaign brief");
  await root.locator("#rg-ack").check();
  const route=await holdAnalysis();
  assert.equal(route.request().postDataJSON().brief.audience,"Business owners");
  await route.fulfill({json:{result:{...plan,summary:"Updated strategy",channels:{meta:"Test"},risks:"Check access"}}});
  await expectText("Updated strategy");
  for(const stale of [canceled,timedOut])await stale.fulfill({json:{result:{...plan,summary:"Late reply"}}});
  await expectText("Updated strategy");
  assert(await root.getByText("Updated strategy").evaluate(el=>el.getBoundingClientRect().top<innerHeight));
  assert.equal(await root.getByRole("alert").count(),0);
  assert.equal(await root.getByText("Wait for the current analysis to finish.").count(),0);
  assert.equal(await root.locator(".rg-phase").count(),4);
  assert.equal(await root.locator(".rg-sub .selected").innerText(),"Strategy & weeks");
  assert(!requests.some(([p])=>p==="/api/ads/launch"||p==="/api/ads/action"||p==="/api/publish"));
  await next.click();
  await expectText("Setup guide ·");
  await page.setViewportSize({width:1370,height:920});
  await click("Tracking links");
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
  await page.setViewportSize({width:390,height:844});
  await root.getByLabel("Campaign name or offer").fill("Software demos");
  await root.getByLabel("Currency").selectOption("AED");
  await root.getByLabel("Monthly ad budget").fill("350");
  await root.getByLabel("Monthly planning limit").fill("300");
  await root.getByLabel("Countries").fill("AE");
  await root.getByLabel("Who should see it?").fill("Business owners");
  await root.getByLabel("LinkedIn Ads",{exact:false}).check();
  await root.getByLabel("Google Search ads",{exact:false}).check();
  await root.locator("#rg-ack").check();
  await page.route("**/api/rag/plan",r=>r.fulfill({status:503,body:"AI unavailable."}),{times:1});
  await click("Analyze and build my 4-week plan");
  await expectText("AI unavailable.");
  await click("Build a starter plan without AI");
  await expectText("Starter plan for Software demos");
  assert.equal(await root.locator(".rg-phase").count(),4);
  assert.equal(await root.locator(".rg-table tr td:nth-child(2)").allTextContents().then(values=>values.join(",")),"AED 100,AED 100,AED 100");
  await next.click();await expectText("Setup guide ·");
  await root.getByLabel("Saved campaigns").selectOption("state");
  await expectText("Build on a winning ad");
  await page.setViewportSize({width:390,height:844});
  for(let i=1;i<=6;i++){
    await step(i);
    await page.waitForTimeout(220);
    const overflow=await root.evaluate(e=>e.scrollWidth-e.clientWidth);
    assert(overflow<=2,"Overflow in stage "+i+" by "+overflow+"px");
  }
  for(const p of ["/api/ads/launch","/api/publish","/api/rag/state","/api/rag/plan","/api/rag/performance","/api/crm/list"]){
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

  for(const mobile of [false,true]){
    const chat={id:"wa-test",name:"Sample contact",senderId:"15550123456",pageId:"123456789",channel:"whatsapp",status:"error",
      lastError:"WhatsApp rejected this recipient (131030). Add and verify the recipient in Meta’s WhatsApp API Setup.",
      msgs:[{d:"in",t:"Test message",at}]};
    let attempts=0;
    await page.route("**/api/crm/chats",r=>r.fulfill({json:{chats:[chat]}}));
    await page.route("**/api/crm/chat/send",r=>{
      const {id,text}=r.request().postDataJSON();
      assert.equal(id,chat.id);
      assert.equal(text,"Test reply");
      if(++attempts===1)return r.fulfill({status:502,body:"WhatsApp rejected this recipient (131030). Verify in Meta."});
      chat.status="human";delete chat.lastError;
      chat.msgs.push({d:"out",t:text,at});
      return r.fulfill({json:{ok:true}});
    });
    await page.goto("about:blank");
    await page.setViewportSize({width:mobile?390:1100,height:844});
    await page.goto("https://ficx.test/crm");
    if(!mobile)await page.locator('#nav .tx').filter({hasText:'Inbox'}).click();
    await page.locator('[data-k="chats"]:visible').click();
    await page.getByText("WhatsApp · ID …6789",{exact:true}).click();
    const notice=page.locator(".crm-chat-notice");
    await notice.getByText("To · +15550123456").waitFor();
    assert.match(await notice.innerText(),/Phone Number ID 123456789/);
    assert.equal(await notice.getByRole("link").getAttribute("href"),"https://developers.facebook.com/apps/");
    assert(await notice.evaluate(e=>e.scrollWidth<=e.clientWidth));
    const reply=page.getByPlaceholder(/Reply as your team/);
    await reply.fill("Test reply");
    await reply.press("Enter");
    await notice.filter({hasText:"Verify in Meta"}).waitFor();
    assert.equal(await reply.inputValue(),"Test reply");
    await reply.press("Enter");
    await page.getByText("Test reply",{exact:true}).first().waitFor();
    assert.equal(await page.locator(".crm-chat-notice:visible").count(),0);
    assert.equal(attempts,2);
    await page.unroute("**/api/crm/chats");
    await page.unroute("**/api/crm/chat/send");
  }
  console.log("Verified WhatsApp test sender guidance, draft retention and reply recovery on desktop and mobile.");
  company.offerings=[
    {id:"1111111111111111",name:"First service",url:"https://company.test/first",keywords:"first"},
    {id:"2222222222222222",name:"Second service",keywords:"second"}
  ];
  await page.goto("https://ficx.test/dashboard");
  await page.getByTitle("Choose offerings").click();
  await page.getByLabel("First service").check();
  await page.getByLabel("Second service").check();
  const reports=page.waitForRequest(r=>r.url().endsWith("/api/reports"));
  await page.getByRole("button",{name:"Apply",exact:true}).click();
  await page.getByRole("button",{name:"2 offerings"}).waitFor();
  assert.equal((await reports).headers()["x-offerings"],company.offerings.map(o=>o.id).join(","));
  assert.equal(await page.locator("#seo-seed").inputValue(),"first, second");
  assert.equal(await page.locator("#w-url").inputValue(),company.offerings[0].url);
  pages.clear();
  if(page.viewportSize().width<=760)await page.locator('.ma-tab[data-k="menu"]').click();
  await page.locator('[data-kind="runadsgen"]').click();
  await expectText("Use for ads");
  await step(2);
  await click("Tracking links");
  const output=root.locator(".rg-copy textarea");
  const target=new URL(await output.inputValue());
  const ids=company.offerings.map(o=>o.id).join(",");
  assert.equal(target.searchParams.get("offering_id"),ids);
  assert.equal(target.pathname,"/first");
  await root.getByLabel("Destination",{exact:true}).selectOption("whatsapp");
  const phone=root.getByLabel("Business phone with country code");
  await phone.fill("1234567890");
  await phone.blur();
  const chat=new URL(await output.inputValue());
  assert.equal(chat.hostname,"wa.me");
  assert(chat.searchParams.get("text").includes("[ficx:"+target.searchParams.get("utm_campaign")+"] [offers:"+ids+"]"));
  await page.route("**/api/workspace",r=>r.fulfill({json:{mode:"ficx",companies:[company]}}));
  await page.goto("https://ficx.test/crm");
  await page.waitForURL("**/dashboard");
  await page.getByRole("button",{name:"Inbox",exact:true}).click();
  await page.getByText("Switch to Hybrid",{exact:true}).waitFor();
  await page.keyboard.press("Escape");
  await page.locator('.ma-tab[data-k="menu"]').click();
  await page.locator('.fx-popup [data-kind="website"]').click();
  await page.evaluate(async()=>{
    const {renderReport}=await import("/static/report.js");
    const data={target:"Demo data",kind:"website",pages:[{id:"fixes",title:"Fixes"},{id:"audit",title:"Audit"}],checks:[{status:"pass",category:"Speed",name:"Load time",value:"1s"}]};
    sessionStorage.setItem("bz-page-website","fixes");
    renderReport(document.querySelector("#result"),data,[]);
  });
  await page.locator(".stack-table td[data-column=Check]").waitFor();
  await page.getByLabel("Report section").selectOption("audit");
  await page.getByLabel("Report section").selectOption("fixes");
  await page.locator('.ma-tab[data-k="create"]').click();
  await page.locator('.post-compose').waitFor();
  await page.evaluate(()=>window.scrollTo(0,0));
  if(process.env.PREVIEW)await page.screenshot({path:process.env.PREVIEW+"/publish-390.png"});
  await page.locator(".post-tools summary").click();
  await page.locator(".post-tools input").first().fill("Trial");
  await page.locator(".post-destinations").waitFor();
  assert(await page.locator(".post-layout").evaluate(n=>n.scrollWidth<=n.clientWidth+1), "Publishing form overflow");
  await page.locator('.ma-tab[data-k="menu"]').click();
  await page.getByLabel("Find a tool").fill("Optimizer");
  await page.locator('.fx-popup [data-kind="optimizer"]').click();
  await page.locator("#o-title").waitFor();
  await page.setViewportSize({width:1280,height:880});
  await page.locator('[data-kind="publish"]').click();
  assert.equal(await page.locator(".post-tools input").first().inputValue(),"Trial");
  await page.evaluate(()=>window.scrollTo(0,0));
  if(process.env.PREVIEW)await page.screenshot({path:process.env.PREVIEW+"/publish-1280.png"});
  assert.deepEqual(errors,[]);
  console.log("Passed desktop and mobile campaign flow, company isolation and spending checks.");
}catch(e){
  console.log((await root.innerText({timeout:1500}).catch(()=>"")).slice(0,1700));
  for(const f of page.frames().slice(1))console.log((await f.locator("body").innerText().catch(()=>"")).slice(-600));
  throw e;
}finally{await browser.close()}
