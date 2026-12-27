// Local-only browser checks. No credentials or live services.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
const user={email:"demo@example.test",name:"Jamie",status:"pending",provider:"email"};
const screens={"/":"landing","/app":"auth","/pending":"pending","/admin":"admin","/crm":"crm"};
const leads=["new","qualified","converted"].map((status,i)=>({status,id:String(i),name:["Jordan Lee","Sam Patel","Avery Bell"][i],source:"web_form",company:"Sample Studio",ownerUid:"one",value:500}));
const data={
  "/api/workspace":{mode:"company",companies:[{id:"one",name:"Demo Studio"}]},
  "/api/crm/me":{state:"ok",workspace:{name:"Demo Studio"},me:{uid:"one",role:"owner"},leadStatus:leads.map(x=>x.status),perms:{leads:"vec",contacts:"v",companies:"v",tasks:"vc",deals:"v",team:"v"}},
  "/api/crm/outbound/settings":{finder:true,hunter:true,apollo:true,web:true},
  "/api/crm/team":{members:[{uid:"one",name:"Alex Morgan"}]},
  "/api/crm/chats":{chats:[{id:"one",name:"Jordan",channel:"instagram",msgs:[{t:"Can we book a demo?",d:"in"}]}]},
  "/api/admin/config":{items:[{group:"Analytics",source:"none",label:"Account",help:"Example"}],redirects:{}},
  "/api/admin/users":{users:[user]},"/api/approval":{email:user.email},
};
try{
  for(const width of [390,1280]){
    const mobile=width<760;
    const page=await browser.newPage({viewport:{width,height:844},locale:"en-US",isMobile:mobile,hasTouch:mobile});
    page.setDefaultTimeout(4500);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    await page.addInitScript(mobile=>{
      sessionStorage.setItem("ficx.picked","1");
      localStorage.setItem("bz-theme",mobile?"dark":"light");
    },mobile);
    await page.route("**/*",async r=>{
      const {pathname:p,searchParams:q}=new URL(r.request().url());
      const js=body=>r.fulfill({body,contentType:"application/javascript"});
      if(screens[p])return r.fulfill({body:(await readFile("templates/"+screens[p]+".html","utf8")).replace(/{{.*?}}/g,'""'),contentType:"text/html"});
      if(p.startsWith("/static/"))return r.fulfill({path:"."+p});
      if(p.endsWith("firebase-app.js"))return js("export function initializeApp(){}");
      if(p.endsWith("firebase-auth.js"))return js(`export const getAuth=()=>({currentUser:{getIdToken:async()=>""}}),onAuthStateChanged=(a,f)=>f(location.pathname==="/app"?null:a.currentUser),signOut=()=>{},createUserWithEmailAndPassword=()=>{},signInWithEmailAndPassword=()=>{},updateProfile=()=>{},sendPasswordResetEmail=()=>{},sendEmailVerification=()=>{},GoogleAuthProvider=class{},signInWithPopup=()=>{}`);
      if(p==="/api/crm/list")return r.fulfill({json:{items:q.get("e")==="leads"?leads:[]}});
      if(p.startsWith("/api/"))return r.fulfill({json:data[p]||{}});
      return r.abort();
    });
    const check=async name=>{
      await page.evaluate(()=>document.fonts.ready);
      assert.deepEqual(await page.locator('link[rel~="icon"]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href"))),["/static/ficx-tab-72fc8858.png"]);
      const logo=page.locator(".fx-brand:visible").first();
      if(await logo.count()){
        const img=logo.locator("img:visible");
        assert.equal(await img.count(),1);
        await img.evaluate(node=>node.decode());
        const theme=await page.evaluate(()=>document.documentElement.dataset.theme);
        assert.equal(await img.getAttribute("src"),"/static/ficx-logo-on-"+(theme==="dark"?"dark":"light")+".svg");
      }
      if(process.env.PREVIEW)await page.waitForTimeout(220);
      const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll(".ma-body,.adm-wrap,.auth-wrap,.studio")].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth]));
      assert.deepEqual(overflow,[],name+" at "+width+"px "+JSON.stringify(overflow));
      assert.deepEqual(errors,[]);
      if(process.env.PREVIEW)await page.screenshot({path:process.env.PREVIEW+"/"+name+"-"+width+".png"});
    };
    const visit=p=>page.goto("https://local.test"+p);
    await visit("/");
    await page.locator("#gbtn").click();
    await page.getByText(/Enter your website address/).waitFor();
    await page.evaluate(()=>window.scrollTo(0,0));await check("landing");
    await visit("/app");await check("login");
    await page.locator("#t-up").click();await page.locator("#i-name").waitFor();
    await check("signup");
    await visit("/pending");await page.getByText(/Still waiting/).waitFor();await check("pending");
    await visit("/admin");await page.getByText("Sign-ups",{exact:true}).first().click();
    await page.getByText("Approve",{exact:true}).waitFor();
    if(mobile)await page.locator(".stack-table td[data-column=Email]").waitFor();
    await check("admin");
    await page.getByText("Connections",{exact:true}).click();await check("settings");
    await visit("/crm");
    if(mobile)await page.locator('.ma-tab[data-k="crm"]').click();
    else {
      await page.locator("#nav .tx").filter({hasText:"Leads"}).click();
      await page.locator('#nav [data-k="leads"]').click();
      await page.getByLabel("Focus on stage").selectOption("qualified");
      assert.equal(await page.locator(".crm-card").count(),1);
      await page.getByLabel("Focus on stage").selectOption("");
    }
    await page.getByText("Jordan Lee",{exact:true}).first().waitFor();await check("leads");
    if(mobile){await page.locator(".ma-card").first().click();await page.getByText("Details",{exact:true}).waitFor();await check("record");
      await page.getByText("Details",{exact:true}).click();await page.locator(".ma-form").waitFor();await check("details");
      await page.getByLabel("Back",{exact:true}).click();await page.locator(".ma-tabs").waitFor()}
    if(mobile){
      await page.getByLabel("Filter by status").selectOption("qualified");
      assert.equal(await page.locator(".ma-card").count(),1);
      await page.locator('.ma-tab[data-k="chats"]').click();
    }
    else {await page.locator("#nav .tx").filter({hasText:"Inbox"}).click();await page.locator('#nav [data-k="chats"]').click()}
    await page.getByLabel("Search conversations").fill("missing");
    await page.getByText("No matching conversations").waitFor();
    await page.getByLabel("Search conversations").fill("Jordan");
    await page.getByLabel("Search conversations").blur();
    await check("inbox");
    if(!mobile){
      await page.locator("#nav .tx").filter({hasText:"Leads"}).click();
      await page.locator('[data-k="prospects"]').click();
      const source=page.getByLabel("Data source");
      await source.waitFor();
      assert.deepEqual(await source.locator("option").evaluateAll(list=>list.map(o=>o.value)),["auto","ai","site","web","hunter","apollo"]);
      await source.selectOption("site");
      await page.getByPlaceholder("example.com",{exact:true}).first().waitFor();
      assert.equal(await page.getByLabel(/Job titles/).isVisible(),false);
      await source.selectOption("ai");
      const search=page.waitForRequest(r=>r.url().endsWith("/prospect/search"));
      await page.getByRole("button",{name:"Search",exact:true}).click();
      assert.equal((await search).postDataJSON().mode,"ai");
      await source.selectOption("hunter");
      await page.getByLabel(/Full name/).waitFor();
      await source.selectOption("apollo");
      await page.getByLabel(/Job titles/).waitFor();
      await page.getByRole("button",{name:"Look up an email"}).click();
      await page.getByLabel(/Full name/).waitFor();
      await check("prospects");
    }
    await page.close();
  }
  console.log("Desktop and mobile public, account, admin, leads and inbox checks passed.");
}finally{await browser.close()}
