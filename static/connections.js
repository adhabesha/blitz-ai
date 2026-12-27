import {providers,stepsFor,portfolioStep} from "./connection_steps.js";
import {api as defaultApi,connectionUser} from "./ui.js";

export function connectionWizard(id,{api=defaultApi,refresh,returnKey,failure=false,returned=false}={}){
 if(!Object.hasOwn(providers,id))return;
 const [name,,portal]=providers[id],wa=id==="whatsapp",meta=["facebook","instagram"].includes(id);
 // The analytics view is a tall iframe. Place the dialog in the visible workspace.
 const doc=window.top.document;
 const box=doc.createElement("dialog");
 box.className="fx-glass fx-popup fx-connect";
 box.setAttribute("aria-label",name+" connection");
 doc.body.append(box);
 const company=localStorage.getItem("ficx.co")||"";
 const key=["ficx.connect",connectionUser(),company,id].join(".");
 let companyName="";
 try{companyName=JSON.parse(localStorage.getItem("ficx.coinfo"))?.name||""}catch{}
 let state={},admin=false,index=-1,path="",busy=false,warning="",changed=false;
 const steps=()=>stepsFor(id,path==="admin",path==="new",path==="test");
 function el(tag,text,cls){
  const n=doc.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;
 }
 function button(label,fn,primary=false){
  const b=el("button",label,"bz-btn"+(primary?"":" ghost"));b.type="button";
  b.onclick=()=>{if(!busy)fn()};return b;
 }
 function link(label,url){
  const a=el("a",label,"bz-btn ghost");a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;
 }
 function field(label,secret=false,value){
  const l=el("label",label),i=el("input");l.append(i);i.type=secret?"password":"text";i.autocomplete="off";
  if(value!==undefined){i.value=value;i.readOnly=true;l.append(button("Copy "+label,async()=>{
   try{await navigator.clipboard.writeText(value);notice.textContent=label+" copied."}catch{i.select();notice.textContent="Select and copy the highlighted value."}
  }))}
  body.append(l);return i;
 }
 const head=el("div",null,"fx-row"),body=el("div",null,"cx-body"),notice=el("p",null,"cx-notice"),bar=el("div",null,"cx-actions");
 notice.setAttribute("role","status");
 head.append(el("h2",name),button("Close",()=>box.close()));
 box.append(head,body,notice,bar);
 box.onclose=()=>{box.remove();if(changed)refresh?.()};
 box.showModal();
 function checkCompany(){
  if(company!==(localStorage.getItem("ficx.co")||""))throw Error("The selected company changed. Close and reopen setup.");
 }
 async function run(fn){
  if(busy)return;
  busy=true;bar.inert=true;notice.textContent="Checking...";
  try{checkCompany();await fn()}catch(e){notice.textContent=e.message||"Please try again."}
  finally{busy=false;bar.inert=false}
 }
 async function read(){
  if(wa)state=await api("GET","/api/crm/whatsapp");
  else if(id==="google")state=await api("GET","/api/google/status");
  else{
   const st=await api("GET","/api/social/status");
   state=st.providers?.[id]||{};admin=!!st.admin;
  }
  checkCompany();
 }
 function save(){
  try{if(index<0)sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify({path,index}))}catch{}
 }
 function go(i,next=path){path=next;index=i;save();render()}
 function entry(){
  let prev;
  try{prev=JSON.parse(sessionStorage.getItem(key))}catch{}
  body.append(el("h3",wa?"Which number are you setting up?":"What do you want to connect?"));
  if(meta&&state.connected)body.append(button("Review Page and inbox setup",connected));
  if(wa){
   body.append(el("p","Use WhatsApp Cloud API for incoming chats. A business profile alone does not connect the inbox."));
   for(const n of state.numbers||[])body.append(el("p","Already linked: "+(n.display||n.name)));
  }else{
   body.append(el("p",state.connected?"ficx has a saved connection. Reconnecting may replace it.":state.configured?"Ready for account setup. Only the integration administrator needs developer access.":"The ficx administrator needs to finish app setup. You can prepare your account now."));
  }
  if(prev?.index>=0)body.append(button("Resume setup",()=>go(prev.index,prev.path)));
  body.append(button(wa?"Use a test number":meta?"Use an existing Page":"Use my account",()=>go(0,wa?"test":"owner"),true));
  if(wa)body.append(button("Use a business number",()=>go(0,"business")));
  if(meta){
   body.append(button("Create a Page",()=>go(0,"new")),button("Set up a business portfolio",()=>go(0,"portfolio")));
  }
  if(!wa&&portal)body.append(button("Set up the developer app",()=>go(0,"admin")));
  if(!wa&&state.configured&&portal)body.append(button("Already ready? Sign in",()=>go(stepsFor(id,false,false,false).length-1,"owner")));
  if(meta)body.append(button("Facebook login unavailable?",()=>go(0,"help")));
 }
 function explain(s){
  body.append(el("h3",s.title));
  const list=el("ol");for(const line of s.items)list.append(el("li",line));body.append(list);
  if(s.link)body.append(link(s.label,s.link));
 }
 function connected(){
  index=-1;save();
  body.replaceChildren(el("h3",name+" authorization saved"));
  body.append(el("p","Use Analyze now to confirm that the intended account and its data are available."));
  if(meta){
   body.append(el("p","For inbox messages or lead forms, finish the Page setup for this company. Instagram also needs its linked Facebook Page authorized through Facebook."));
   body.append(button("Set up messages and leads",()=>run(async()=>{
    const {metaWebhook:hook}=await api("GET","/api/crm/integrations");
    checkCompany();
    if(!hook)throw Error("Ask a workspace administrator to open Lead sources.");
    notice.textContent="";
    body.replaceChildren(el("h3","Connect the Page to Inbox"));
    explain({title:"In ficx",items:[
     "Open Lead sources and choose Connect my Pages. This imports all Pages you shared. If another client?s Page is included, change access on Facebook first.",
     "Review the connected names and any warnings. For lead forms, choose Sync lead forms now."
    ]});
    explain({title:"In the Meta app",items:[
     "Open Webhooks and choose Page. Edit the subscription, paste the two values below and select Verify and save.",
     "Subscribe to messages, leadgen for lead forms and feed for comments as needed. For Instagram select Instagram and subscribe to messages and comments.",
     "Send a test message from an allowed account. Check the Meta activity log under Lead sources, then Inbox. If only testers work, review the app?s permissions and publication status."
    ],link:"https://developers.facebook.com/apps/",label:"Open Meta apps"});
    if(hook.url)field("Callback URL",false,hook.url);
    if(hook.verifyToken)field("Verify token",true,hook.verifyToken);
    box.scrollTop=0;
   })));
  }
  bar.replaceChildren(button("Done",()=>box.close(),true));
 }
 function callbacks(){
  const url=state.redirect||location.origin+"/auth/"+id+"/callback";
  if(!/^https:\/\//.test(url)){body.append(el("p","Set the public HTTPS address in ficx Admin first."));return}
  field("Redirect URL",false,url);
  if(meta)field("Other Meta callback",false,url.replace("/"+id+"/callback","/"+(id==="facebook"?"instagram":"facebook")+"/callback"));
 }
 function developer(){
  body.append(el("h3","Save the app settings in ficx"));
  body.append(el("p","Open Admin, find "+(meta?"Facebook and Instagram":name)+" and enter the matching values. Save each field. Keep secrets out of chats and screenshots."));
  if(meta)body.append(el("p","Use the Facebook app ID and app secret, then enter the login configuration ID for this platform. Set the public app URL without a trailing slash."));
  if(state.needs?.length)body.append(el("p","Missing in ficx: "+state.needs.map(x=>x.label).join(", ")));
  if(admin||id==="google")body.append(link("Open ficx Admin","/admin"));
  else body.append(el("p","Ask the ficx administrator to complete this step."));
  bar.append(button("Check settings",()=>run(async()=>{
   await read();changed=true;
   if(!state.configured)throw Error("Setup is incomplete. Check the keys and public URL, then retry.");
   go(0,"owner");notice.textContent="Settings found. Sign in to verify provider access.";
  }),true));
 }
 function authorize(){
  if(!state.configured){
   body.append(el("p","App settings are missing. Ask the ficx administrator to complete setup."));
   bar.append(button("Developer setup",()=>go(0,"admin"),true));return;
  }
  if(/BlitzMobile|BlitzDesktop/.test(navigator.userAgent)){
   body.append(el("p","For provider sign-in, open the following address in your device browser, sign into ficx and select this same company. Come back and refresh after approval."));
   field("Browser address",false,location.origin+(localStorage.getItem("ficx.mode")==="ficx"?"/dashboard?tab=socialc":"/crm?an=socialc"));
  }
  if(meta)body.append(button("Facebook login unavailable?",()=>go(0,"help")));
  bar.append(button("Continue to "+(meta?"Facebook":name),()=>run(async()=>{
   const result=id==="google"?await api("POST","/api/google/start"):await api("POST","/api/social/start",{provider:id});
   checkCompany();
   const url=new URL(result.url);
   if(url.protocol!=="https:")throw Error("Invalid sign-in address. Check the app settings.");
   if(window.top!==window||location.pathname==="/crm")sessionStorage.setItem("bz-crm","1");
   if(returnKey)sessionStorage.setItem(returnKey,"1");
   notice.textContent="Opening sign-in...";
   window.top.location.assign(url.href);
  }),true));
 }
 function credentials(){
  const inputs={};
  const fields=wa?[{k:"phoneId",label:"Phone number ID"},{k:"token",label:"Access token",secret:true}]:state.keyForm;
  if(!fields?.length){notice.textContent="Account fields unavailable. Reopen the wizard.";return}
  for(const f of fields)inputs[f.k]=field(f.label,f.secret);
  bar.append(button(wa?"Connect number":"Connect "+name,()=>run(async()=>{
   const payload={};
   for(const [k,i] of Object.entries(inputs)){
    if(!i.value.trim()){i.focus();throw Error("Complete both fields first.")}
    payload[k]=i.value.trim();
   }
   const result=wa?await api("POST","/api/crm/whatsapp/connect",payload):await api("POST","/api/social/connectkey",{provider:id,...payload});
   changed=true;index=-1;save();
   body.replaceChildren(el("h3","Connected "+(result.display||name)),el("p",wa?"Send a test message from an allowed phone and confirm it arrives in Inbox. Check the messages subscription if nothing arrives.":"Return to Connected accounts and select Analyze now to check access."));
   bar.replaceChildren(button("Done",()=>box.close(),true));notice.textContent="";
  }),true));
 }
 function render(){
  body.replaceChildren();bar.replaceChildren();notice.textContent=warning;warning="";
  if(company&&companyName)body.append(el("small",companyName));
  if(index<0){entry();return}
  const list=path==="portfolio"?[portfolioStep]:path==="help"?[stepsFor(id,true).at(-1)]:steps();
  const count=list.length+Number(path==="admin");
  index=Math.min(index,count-1);
  const last=index===count-1;
  const progress=el("progress");progress.max=count;progress.value=index+1;progress.setAttribute("aria-label","Setup progress");
  body.append(el("small","Step "+(index+1)+" of "+count),progress);
  bar.append(button(index?"Back":"Options",()=>go(index-1)));
  if(list[index])explain(list[index]);
  if(meta && path==="owner" && index===1)body.append(button("Set up a business portfolio",()=>go(0,"portfolio")));
  if(path==="admin" && index===(meta?2:list.length-1))callbacks();
  if(wa&&index===3){
   if(state.webhookUrl)field("Callback URL",false,state.webhookUrl);
   if(state.verifyToken)field("Verify token",true,state.verifyToken);
   if(!state.appSecretSet)body.append(el("p","Ask the ficx administrator to set the Facebook app secret before testing messages."));
  }
  if(!last)bar.append(button("Next",()=>go(index+1),true));
  else if(path==="admin")developer();
  else if(path==="portfolio")bar.append(button("Use my Page",()=>go(0,"owner"),true));
  else if(path==="help"){
   body.append(el("p","If Facebook refused to open inside ficx, retry below. Sign-in will open in the full browser window. A Feature Unavailable notice on Facebook requires the app checks above."));
   bar.append(button("Developer setup",()=>go(0,"admin")),button("Retry login",()=>go(stepsFor(id,false).length-1,"owner"),true));
  }else if(wa||!portal)credentials();
  else authorize();
  box.scrollTop=0;
 }
 function start(){run(async()=>{
  try{await read()}catch(e){
   body.replaceChildren(el("h3","Could not check access"),el("p",wa?"Choose a CRM workspace and ask its owner for Lead sources access.":"Sign into ficx and check the selected workspace, then retry."));
   throw e;
  }
  if(returned&&state.connected){notice.textContent="";connected();return}
  if(failure){warning="Authorization did not finish. Check the account and app settings, then retry.";if(meta){go(0,"help");return}}
  render();
 })}
 bar.append(button("Retry",start));start();
}
