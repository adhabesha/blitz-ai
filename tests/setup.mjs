// Run with playwright-core and CHROME_BIN. No live services or credentials.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const seed="docs/seed/topform.company.json";
const source=JSON.parse(await readFile(seed,"utf8"));
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  const page=await browser.newPage({viewport:{width:390,height:800}});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("dialog",d=>{if(d.type()!=="confirm") errors.push(d.message); return d.accept()});
  await page.addScriptTag({path:"static/ai_wizard.js"});
  await page.evaluate(()=>{
    const st={companyId:"demo",name:"Sample",ready:true,token:"private-value"};
    window.openWizard=()=>window.aiWizard(async(method,path,data)=>{
      if(path.endsWith("whatsapp")) return {verifyToken:"private-value"};
      if(method==="GET") return structuredClone(st);
      if(data.companyId!=="demo") throw Error("Missing company");
      if(data.draftURL) return {name:"Review me",url:data.draftURL,active:true};
      window.saved=structuredClone(data.setup);
      Object.assign(st,data.setup.company,{setup:window.saved});
      return {ok:true};
    });
  });
  const open=async()=>{
    await page.locator("dialog").waitFor({state:"detached"});
    await page.evaluate(()=>window.openWizard());
  };
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  await open();
  await page.locator("input[type=file]").setInputFiles(seed);
  await page.waitForFunction(name=>document.querySelector("input:not([type=file])").value===name,source.company.name);
  assert.equal(await page.evaluate(()=>window.saved),undefined);
  await click("Save and next");
  assert.equal(await page.locator("details").count(),source.offerings.length);
  await click("Import from URL");
  await page.getByText("Review website draft").waitFor();
  await click("Save and close");
  await open();
  assert.equal(await page.locator("details").count(),source.offerings.length);
  await click("Import from URL");
  await click("Approve offering");
  assert.equal(await page.locator("details").count(),source.offerings.length+1);
  await click("Back");
  const pending=page.waitForEvent("download");
  await click("Export JSON");
  const raw=await readFile(await (await pending).path(),"utf8");
  assert(!raw.includes("private-value"));
  const exported=JSON.parse(raw);
  for(const [k,v] of Object.entries(source.company)) assert.deepEqual(exported.company[k],v);
  source.offerings.forEach((o,i)=>{
    for(const [k,v] of Object.entries(o)) assert.equal(exported.offerings[i][k],v);
  });
  assert.equal(exported.offerings.at(-1).name,"Review me");
  await click("IT services");
  await click("Save and next");
  assert.equal(await page.locator("details").count(),1);
  await click("Save and next");
  await page.getByText("Connected accounts",{exact:false}).waitFor();
  await click("Save and next");
  await page.getByLabel("WhatsApp number (for reference)").fill("+123456");
  await click("Save and next");
  await click("Add company and active offerings to knowledge");
  const knowledge=await page.getByLabel("Knowledge base").inputValue();
  assert(knowledge.includes(source.company.name) && !knowledge.includes("IT support"));
  await click("Save and next");
  assert((await page.getByLabel("Questions",{exact:true}).inputValue()).includes("systems"));
  await click("Save and next");
  await page.getByText("Try it",{exact:true}).waitFor();
  await click("Save and close");
  await open();
  await page.getByText("Try it",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.saved.whatsapp),"+123456");
  assert.deepEqual(errors,[]);
  console.log("Setup import, resume, draft review and export passed");
} finally { await browser.close() }
