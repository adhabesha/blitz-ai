// Modes and company workspaces (see companies.go).
// ficx = analytics only · hybrid = analytics + CRM, shared · company = everything for one company.
import{h,add,api,offeringIDs}from"./ui.js";
const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k)||"";if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){}return""};
export const coId=()=>LS("ficx.co");
export const getMode=()=>LS("ficx.mode");
export function activeCompany(){try{return JSON.parse(LS("ficx.coinfo")||"null")}catch(e){return null}}
const MODES=[
 ["ficx","ficx Analytics","Fast analysis tools: website, social, YouTube, ads, SEO and reports. No CRM.","Best for a quick audit or a one-off report."],
 ["hybrid","Hybrid","Analytics and CRM together, shared across all your companies. The layout you know.","Best when you manage many accounts yourself."],
 ["company","Company workspace","Everything for ONE company in one place: analyze, optimize, publish, ads, messaging, outbound and CRM.","Best for a client or your own business."]];
export const modeName=m=>(MODES.find(x=>x[0]===m)||["","Choose mode"])[1];
const shortMode=m=>({ficx:"Analytics",hybrid:"Hybrid",company:"Company"}[m]||"Choose mode");

export async function loadWorkspace(){
  const w=await api("GET","/api/workspace");const list=w.companies||[];
  let id=coId();if(id&&!list.some(c=>c.id===id)){id="";LS("ficx.co",null)}
  const mode=w.mode||"hybrid";LS("ficx.mode",mode);
  if(mode==="company"&&!id&&list.length){const l=LS("ficx.lastco");id=list.some(c=>c.id===l)?l:list[0].id;LS("ficx.co",id)}
  const c=list.find(x=>x.id===id);
  if(c){
    const valid=selectedOfferings(c).map(o=>o.id).join(",");
    if(valid!==offeringIDs(id))sessionStorage.setItem("ficx.offerings."+id,valid);
  }
  LS("ficx.coinfo",c?JSON.stringify(c):null);
  return{mode,companies:list,active:c||null}}

function overlay(title,body,closable){
  const o=h("div","ws-ov"),b=h("div","ws-box");const hd=h("div","ws-hd");add(hd,h("h3",null,title));
  if(closable){const x=h("button","bz-mini","Close");x.onclick=()=>o.remove();hd.appendChild(x);o.onclick=e=>{if(e.target===o)o.remove()}}
  add(b,hd,body);o.appendChild(b);document.body.appendChild(o);return o}

// Instant switch: remember the choice, tell the server (so phone and web agree), then go.
export async function switchMode(ws,k,destination){
  if(k===ws.mode)return;
  if(ws.mode==="company"&&coId())LS("ficx.lastco",coId());
  LS("ficx.mode",k);
  if(k==="company"){const list=ws.companies;if(!list.length){companyDialog(ws,null,"company");return}const l=LS("ficx.lastco");LS("ficx.co",list.some(c=>c.id===l)?l:list[0].id)}
  else LS("ficx.co",null);
  try{await Promise.race([api("POST","/api/workspace/mode",{mode:k}),new Promise(r=>setTimeout(r,900))])}catch(e){}
  if(destination)location.href=destination;else if(k==="ficx")location.href="/dashboard";else if(k==="company")location.href="/crm";else location.reload()}

export function companyDialog(ws,co,goMode){
  const body=h("div","ws-form");const f={};
  const fld=(k,l,ph,v)=>{const i=h("input");i.placeholder=ph||"";i.value=v||"";f[k]=i;const r=h("label",null,l);r.appendChild(i);body.appendChild(r)};
  fld("name","Company name","e.g. Noor Dental",co&&co.name);fld("website","Website","example.com",co&&co.website);
  const dl=h("datalist");dl.id="ws-ind";for(const x of["Real estate","Clinic / healthcare","Education / training","E-commerce / retail","Restaurant / hospitality","Automotive","B2B software / IT","Agency","Recruitment","Fitness / wellness","Finance / insurance","Logistics / trading","Construction / interiors","Legal / consulting","Travel / events"])dl.appendChild(new Option(x));
  fld("industry","Industry","Choose or type",co&&co.industry);f.industry.setAttribute("list","ws-ind");body.appendChild(dl);
  let um;if(!co){const lb=h("label","ws-chk");um=h("input");um.type="checkbox";um.checked=!ws.companies.length;lb.append(um," This is my existing business: use the accounts I already connected and the leads, deals and contacts I already have");body.appendChild(lb);
    body.appendChild(h("p","bz-mut","Leave it off for a different company with its own Facebook, Instagram, TikTok, YouTube or Google accounts and its own customers. You connect those once, inside the company."))}
  const err=h("p","bz-err");err.hidden=true;const go=h("button","bz-btn",co?"Save":"Create company workspace");
  go.onclick=async()=>{go.disabled=true;err.hidden=true;try{const r=await api("POST","/api/workspace/company",{id:co&&co.id,name:f.name.value,website:f.website.value,industry:f.industry.value,useMain:um?um.checked:false});
    LS("ficx.co",r.id);if(goMode){await api("POST","/api/workspace/mode",{mode:goMode});LS("ficx.mode",goMode)}
    location.href=goMode||!co?"/crm?an=website":location.pathname+location.search}catch(e){err.textContent=e.message;err.hidden=false;go.disabled=false}};
  add(body,err,go);return overlay(co?"Edit company":"New company",body,true)}

const SEG=[["ficx","Analytics","Socials, SEO, ads and reports","Social & marketing specialists"],["hybrid","Hybrid","Analytics and CRM together","Managers & team leads"],["company","Company workspace","One company, everything in one place","Owners, CEOs & agencies"]];

export function selectedOfferings(c=activeCompany()){
  const ids=offeringIDs(c?.id).split(",");
  return (c?.offerings||[]).filter(o=>ids.includes(o.id));
}
export function offeringControl(host,c,onApply){
  const chosen=selectedOfferings(c);
  const button=h("button","bz-mini",chosen.length===1?chosen[0].name:chosen.length?chosen.length+" offerings":"Whole company");
  button.title="Choose offerings";
  button.style.cssText="max-width:160px;overflow:hidden;text-overflow:ellipsis";
  button.onclick=()=>{
    const body=h("div"), inputs=[];
    const whole=h("button","bz-mini","Whole company");
    whole.onclick=()=>inputs.forEach(i=>i.checked=false);
    body.append(whole,h("p","bz-mut","Select one or more offerings. Leave all unchecked for the whole company."));
    for(const o of c.offerings||[]){
      const row=h("label"), input=h("input");
      row.style.cssText="display:block;padding:8px;cursor:pointer";
      input.type="checkbox";input.value=o.id;input.checked=chosen.includes(o);
      inputs.push(input);row.append(input," "+o.name);body.append(row);
    }
    if(!inputs.length)body.append(h("p","bz-mut","Add active offerings in company setup."));
    const apply=h("button","bz-btn","Apply");
    apply.onclick=()=>{
      const ids=inputs.filter(i=>i.checked).map(i=>i.value).join(",");
      if(ids===offeringIDs(c.id)){dialog.remove();return}
      sessionStorage.setItem("ficx.offerings."+c.id,ids);
      if(onApply){dialog.remove();onApply();return}
      location.reload();
    };
    body.append(apply);const dialog=overlay("Choose offerings",body,true);
  };
  host.append(button);
  return button;
}
function companyControls(host,ws){
  const sel=h("select","ws-sel");sel.title="Company";
  if(ws.mode!=="company")sel.appendChild(new Option("All companies",""));
  for(const c of ws.companies)sel.appendChild(new Option(c.name+(c.shared?" (team)":""),c.id));
  sel.value=coId();sel.onchange=()=>{LS("ficx.co",sel.value||null);location.reload()};host.appendChild(sel);
  if(ws.active)offeringControl(host,ws.active);
  if(ws.mode==='ficx')return;
  const nb=h("button","bz-mini","+ New");nb.title="New company";nb.onclick=()=>companyDialog(ws,null,ws.mode==="company"?"company":"");host.appendChild(nb);
  if(ws.active){const eb=h("button","bz-mini","Edit");eb.onclick=()=>companyDialog(ws,ws.active);host.appendChild(eb);
    const db=h("button","bz-mini","\u00d7");db.title="Delete company";db.onclick=async()=>{if(!confirm("Delete "+ws.active.name+"? Accounts connected only to this company are disconnected. Its CRM records are kept and stay visible under All companies."))return;
      try{await api("POST","/api/workspace/company/delete",{id:ws.active.id});LS("ficx.co",null);location.reload()}catch(e){alert(e.message)}};host.appendChild(db)}}

function segment(ws){
  const g=h("div","ws-seg");g.setAttribute("role","tablist");
  for(const[k,t,d,who]of SEG){const b=h("button","ws-tab"+(ws.mode===k?" on":""));b.setAttribute("role","tab");b.setAttribute("aria-selected",ws.mode===k?"true":"false");b.title=d+" \u00b7 "+who;
    add(b,h("b",null,t),h("small",null,who));b.onclick=()=>switchMode(ws,k);g.appendChild(b)}
  return g}

// Sign-in pop-up: once per sign-in, ask how they want to work today (their last choice is highlighted).
function pickedNow(){try{return sessionStorage.getItem("ficx.picked")==="1"}catch(e){return true}}
function markPicked(){try{sessionStorage.setItem("ficx.picked","1")}catch(e){}}
export function clearPicked(){try{sessionStorage.removeItem("ficx.picked")}catch(e){}}
function welcomePicker(ws,name){
  const body=h("div"),grid=h("div","ws-modes");
  for(const[k,t,d,who]of SEG){const c=h("button","ws-mode"+(ws.mode===k?" on":""));add(c,h("em",null,"I am a"),h("b",null,who.replace(/^Social & marketing specialists$/,"Social media or marketing specialist").replace(/^Managers & team leads$/,"Manager or team lead").replace(/^Owners, CEOs & agencies$/,"Owner, CEO or agency")),h("span",null,t+": "+d.toLowerCase()+"."),ws.mode===k?h("small",null,"Your last choice"):null);
    c.onclick=async()=>{markPicked();ov.remove();await switchMode(ws,k)};grid.appendChild(c)}
  add(body,h("p","bz-mut","Same app, different view: choose the one that matches your job and you see only what you need. Switch any time from the bar at the top. Accounts and settings are shared, so nothing needs connecting again."),grid);
  const ov=overlay("Welcome"+(name?", "+name:"")+". How do you want to work today?",body,true);
  ov.addEventListener("click",e=>{if(e.target===ov)markPicked()});const x=ov.querySelector(".ws-hd .bz-mini");if(x)x.addEventListener("click",markPicked)}

// The top-most strip on every page: pick how you work, then the company.
export function mountTopBar(ws){
  if(document.getElementById("ws-top"))return;
  const bar=h("div","ws-top");bar.id="ws-top";add(bar,h("span","ws-lbl","View"),segment(ws));
  const r=h("div","ws-bar");companyControls(r,ws);bar.appendChild(r);document.body.prepend(bar);document.body.classList.add("ws-on")}

// Phone: the same controls inside the Menu tab.
export function workspaceBar(host,ws){host.innerHTML="";host.classList.add("ws-phone");host.appendChild(segment(ws));const r=h("div","ws-bar");companyControls(r,ws);host.appendChild(r)}

// Called first on every page. Returns the workspace state, or null when a redirect is under way.
export async function initWorkspace(page,{embed}={}){
  if(embed)return{mode:getMode()||"hybrid",companies:[],active:activeCompany(),embed:true};
  const ws=await loadWorkspace();
  if(ws.mode==="ficx"&&page==="crm"){location.replace("/dashboard");return null}
  if(ws.mode==="company"&&page==="dashboard"){location.replace("/crm");return null}
  if(!pickedNow()&&ws.mode!=="company"&&coId()){LS("ficx.co",null);LS("ficx.coinfo",null);ws.active=null}
  if(page==="dashboard"&&!matchMedia("(max-width:760px)").matches)mountTopBar(ws);
  if(ws.mode==="company"&&!ws.companies.length)companyDialog(ws,null,"company");
  else if(!pickedNow())welcomePicker(ws,((window.FBUSER&&window.FBUSER.displayName)||"").split(" ")[0]);
  return ws}
