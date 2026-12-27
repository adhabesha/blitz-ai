import {connectionWizard} from "/static/connections.js";
import {tabs,button,popup,workspaceControl} from "./navigation.js";
import {switchMode,offeringControl} from "./workspace.js";
import{initializeApp}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import{getAuth,onAuthStateChanged,signOut}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import{$,h,add,icon,setAuth,api,copyBox}from"./ui.js";
import{renderReport,destroyCharts}from"./report.js";
import{mountPublish}from"./publish.js";
import{mountRunAds,analyzeButton,campaignsControls}from"./runads.js";
import{mountAdCreative}from"./adcreative.js";
import{renderMarketing}from"./mreport.js";
import{publishBtn,noApply}from"./apply.js";
import{initWorkspace,clearPicked,selectedOfferings}from"./workspace.js";

const auth=getAuth(initializeApp(window.FB));setAuth(auth);
const STEPS={seo:["Collecting data…","Comparing and clustering…","Writing recommendations…"],website:["Fetching your page…","Checking SEO tags…","Testing robots, sitemap and AI crawlers…","Running Google speed test (can take 30s)…","Asking AI what it recommends…","Writing your report…"],youtube:["Finding the channel…","Reading your latest videos…","Calculating KPIs…","Building projections and plan…"],google:["Reading your Google data…","Forecasting trends…","Writing your report…"],social:["Calculating engagement…","Comparing with benchmarks…","Building your projection…"],app:["Looking up your app…","Checking store listing…","Scoring reputation…"]};
let kind="website",hist=[],timer,current=null,gA=null,showAll=false;
const session={};
let campaignReady=false, campaignModule;
function openCampaigns(){
  if(!campaignReady)return;
  const root=$("campaign-workspace");
  if(!campaignModule)root.textContent="Loading campaigns…";
  (campaignModule ||= import("/runadsgen/runadsgen.js")).then(m=>m.mount(root,auth)).catch(e=>{
    campaignModule=null;root.textContent="Could not open campaigns. "+e.message;
  });
}
let refreshPub=null,refreshAds=null,refreshCreative=null;
const tabOf=k=>k==="social_connected"?"socialc":(k==="keywords"||k==="competitors"||k==="ads")?"seo":(k==="adsperf"||k==="campaigns")?"runads":k;

// theme
const setTheme=t=>{document.documentElement.dataset.theme=t;try{localStorage.setItem("bz-theme",t)}catch(e){}document.querySelectorAll(".bz-theme button").forEach(b=>b.classList.toggle("on",b.dataset.t===t));if(current)show(current,false)};
document.querySelectorAll(".bz-theme button").forEach(b=>{
  b.replaceChildren(icon(({slate:"panel",dark:"moon",light:"sun"})[b.dataset.t],20));
  b.onclick=()=>setTheme(b.dataset.t);
});
setTheme(document.documentElement.dataset.theme||"light");
document.querySelectorAll(".bz-nav").forEach(b=>b.prepend(icon(b.dataset.icon,18)));

const finder=$("tool-search");
finder.oninput=()=>{
  const term=finder.value.trim().toLowerCase();
  document.querySelectorAll(".bz-side [data-kind]").forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(term));
};
function setKind(k){
  if(k==="google")k="socialc";
  kind=k;
  if(!document.documentElement.classList.contains("embed"))window.scrollTo(0,0);
  const selected=[...document.querySelectorAll(".bz-side [data-kind]")].find(b=>b.dataset.kind===k);
  if(selected)$("tool-title").textContent=selected.textContent;
  finder.value="";finder.oninput();
  document.querySelectorAll(".bz-nav").forEach(x=>x.classList.toggle("on",x.dataset.kind===k));
  document.querySelectorAll("#formbox>.form").forEach(f=>f.hidden=f.id!=="f-"+k);
  $("formbox").classList.toggle("is-campaign",k==="runadsgen");
  if(k==="runadsgen")openCampaigns();
  $("runbox").hidden=(k==="runadsgen"||k==="optimizer"||k==="publish"||k==="mreport"||k==="runads"||k==="adcreative");
  $("runrow").hidden=(k==="google"||k==="socialc");
  $("optres").hidden=(k!=="optimizer");
  if(k==="optimizer"&&!$("optres").children.length){
    const t=copyBox("Title",$("o-title").value,true),d=copyBox("Description",$("o-desc").value,true),g=copyBox("Tags (comma separated)",$("o-tags").value,true);
    const c=h("div","bz-card");c.style.marginTop="16px";c.appendChild(h("h3",null,"Write the video details"));
    c.appendChild(h("p","bz-mut","Type them here, or use Generate above to get optimized ones, then upload below."));add(c,t,d,g);
    $("optres").appendChild(c);$("optres").appendChild(uploadCard(t,d,g));
  }
  $("msg").textContent="";
  if(session[k]){current=session[k];renderReport($("result"),current,hist)}else{current=null;destroyCharts();$("result").hidden=true;$("result").innerHTML=""}
  drawHistory();
  if(k==="socialc")loadGoogle(true).catch(e=>{$("msg").textContent=e.message});
  if(k==="publish"&&refreshPub)refreshPub();
  if(k==="runads"&&refreshAds)refreshAds();
  if(k==="adcreative"&&refreshCreative)refreshCreative();
  if(k==="socialc")loadSocial().catch(e=>{$("msg").textContent=e.message});
}
document.querySelectorAll(".bz-nav").forEach(b=>b.onclick=()=>setKind(b.dataset.kind));
document.addEventListener("bz-goto",e=>{setKind(e.detail.kind);window.scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"})});
$("a-store").onchange=()=>{const a=$("a-store").value==="android";$("a-manual").hidden=!a;$("a-ios").hidden=a};
const num=i=>parseFloat($(i).value)||0;

function live(){
  const f=num("s-followers"),box=$("live");
  if(!f){box.textContent="Live KPIs appear here as you type.";return}
  const BM={instagram:1,tiktok:2,youtube:.8,x:.25,linkedin:.8,facebook:.25,pinterest:.3,threads:.5,reddit:.4,bluesky:.5,telegram:.3},FQ={instagram:3,tiktok:5,youtube:1,x:10,linkedin:3,facebook:3,pinterest:5,threads:5,reddit:3,bluesky:5,telegram:5};
  const pl=$("s-platform").value,m=BM[pl]||1,base=f<1e4?[4,2]:f<1e5?[2.5,1]:[1.5,.5];
  const good=base[0]*m,ok=base[1]*m,er=(num("s-likes")+num("s-comments")+num("s-shares"))/f*100,pw=num("s-posts")/4.3,prev=num("s-prev");
  let t="Engagement "+er.toFixed(2)+"% ("+(er>=good?"good":er>=ok?"okay":"low")+", good \u2265 "+good.toFixed(1)+"%) \u00b7 "+pw.toFixed(1)+" posts/week (aim "+FQ[pl]+"+)";
  if(prev)t+=" \u00b7 30-day growth "+((f-prev)/prev*100).toFixed(1)+"%";
  if(num("s-views"))t+=" \u00b7 reach "+(num("s-views")/f*100).toFixed(0)+"%";
  box.textContent=t;
}
document.querySelectorAll("#f-social input,#f-social select").forEach(e=>e.addEventListener("input",live));live();

// ---------- Connected Google: one-click connect & analyze ----------
async function loadGoogle(force){
  const st=await api("GET","/api/google/status");
  $("g-setup").hidden=st.configured;$("g-connect").hidden=st.connected||!st.configured;$("g-connected").hidden=!st.connected;
  if(!st.connected){gA=null;return null}
  if(gA&&!force)return gA;
  const a=await api("GET","/api/google/assets");gA=a;
  const fill=(id,items,val,lab)=>{const s=$(id);s.length=1;for(const x of items){const o=h("option",null,lab(x));o.value=val(x);s.appendChild(o)}if(items.length)s.selectedIndex=1};
  fill("g-site",a.sites||[],x=>x,x=>x);fill("g-prop",a.properties||[],x=>x.id,x=>x.name+" ("+x.id+")");
  $("g-chan").checked=!!a.channel;$("g-chname").textContent=a.channel||"(no channel found)";
  const src=$("g-src");src.innerHTML="";
  for(const t of[a.channel?"YouTube: "+a.channel:"YouTube: none found",(a.sites||[]).length+" Search Console site(s)",(a.properties||[]).length+" GA4 propert"+((a.properties||[]).length===1?"y":"ies")])src.appendChild(h("span","bz-src",t));
  $("g-errs").textContent=(a.errors||[]).length?"Some sources unavailable: "+a.errors.join(" | "):"";
  return a;
}
async function autoAnalyze(){
  const ol=$("g-steps");ol.hidden=false;
  const S=[["Connected to Google","done"],["Finding your channel, Search Console sites and Analytics properties","active"],["Analyzing your data","wait"],["Ready","wait"]];
  const draw=()=>{ol.innerHTML="";for(const s of S){const li=h("li","bz-step "+s[1]);add(li,h("i"),h("span",null,s[0]));ol.appendChild(li)}};
  draw();
  try{
    const a=await loadGoogle(false);
    if(!a)throw new Error("Not connected yet. Click Connect & Analyze.");
    const found=[a.channel?"1 YouTube channel":null,(a.sites||[]).length?a.sites.length+" Search Console site(s)":null,(a.properties||[]).length?a.properties.length+" GA4 property(ies)":null].filter(Boolean);
    if(!found.length){S[1]=["Nothing to analyze: this Google account has no YouTube channel, verified Search Console site or GA4 property.","fail"];draw();return}
    S[1]=["Found "+found.join(", "),"done"];S[2][1]="active";draw();
    const r=await api("POST","/api/evaluate",{kind:"google",site:$("g-site").value,property:$("g-prop").value,channel:$("g-chan").checked,useAI:$("ai").checked});
    hist.unshift(r);drawHistory();try{for(const x of["g:yt","g:sc","g:ga"])reconcile(auth.currentUser.uid,x,r)}catch(x){}if(lvc)lvc.draw();S[2][1]="done";S[3]=["Ready \u2013 your report is below","done"];draw();show(r,true);
  }catch(e){const i=S.findIndex(s=>s[1]==="active");if(i>=0){S[i][1]="fail";S[i][0]=e.message}draw()}
}
$("g-btn").onclick=()=>connectionWizard("google",{refresh:loadSocial});
$("g-run").onclick=autoAnalyze;
$("g-off").onclick=async()=>{if(!confirm("Disconnect Google?"))return;await api("POST","/api/google/disconnect");gA=null;$("g-steps").hidden=true;loadGoogle(true)};

// ---------- standard evaluations ----------
function collect(){
  const ai=$("ai").checked,m=$("msg");m.textContent="";
  if(kind==="website"){const u=$("w-url").value.trim();if(!u){m.textContent="Enter a website address";return}return{kind,url:u,useAI:ai}}
  if(kind==="youtube"){const u=$("y-url").value.trim();if(!u){m.textContent="Paste a channel link or @handle";return}return{kind,query:u,exactSubs:num("y-subs"),useAI:ai}}
  if(kind==="seo"){
    const mode=$("seo-mode").value,o={kind:mode,country:$("seo-country").value.trim(),lang:$("seo-lang").value.trim(),useAI:true};
    if(mode==="competitors"){const own=$("seo-own").value.trim(),cm=$("seo-comp").value.trim();if(!own){m.textContent="Enter your website";return}o.url=own;o.query=cm;o.topic=$("seo-seed").value.trim();o.location=$("seo-loc").value.trim()}
    else{const q=$("seo-seed").value.trim();if(q.length<3){m.textContent="Describe the topic, product or service";return}o.query=q;o.goal=$("seo-goal").value;o.budget=num("seo-budget");o.url=$("seo-own").value.trim()}
    return o;
  }
  if(kind==="social"){
    if(!$("s-handle").value.trim()||!num("s-followers")){m.textContent="Enter the handle and follower count";return}
    return{kind,platform:$("s-platform").value,handle:$("s-handle").value.trim(),followers:num("s-followers"),prevFollowers:num("s-prev"),following:num("s-following"),posts30:num("s-posts"),likes:num("s-likes"),comments:num("s-comments"),shares:num("s-shares"),views:num("s-views"),bio:$("s-bio").value,captions:$("s-captions").value,goal:$("s-goal").value,useAI:ai};
  }
  const st=$("a-store").value;
  if(st==="ios"&&!$("a-query").value.trim()){m.textContent="Paste the App Store link or the app name";return}
  return{kind,store:st,query:$("a-query").value.trim(),title:$("a-title").value,rating:num("a-rating"),ratings:num("a-ratings"),daysSince:num("a-days"),descLen:num("a-desc"),shots:num("a-shots"),useAI:ai};
}
function busy(on){
  $("run").disabled=on;clearInterval(timer);
  if(!on){$("busy").textContent="";return}
  let i=0;const s=STEPS[kind]||["Working…"];$("busy").textContent=s[0];
  timer=setInterval(()=>{i=Math.min(i+1,s.length-1);$("busy").textContent=s[i]},4000);
}
function show(r,scroll){
  let t=tabOf(r.kind);if(t==="google")t="socialc";session[t]=r;
  if(t!==kind){setKind(t)}else{current=r;renderReport($("result"),r,hist)}
  if(scroll)$("result").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
}
$("run").onclick=async()=>{
  const b=collect();if(!b)return;
  busy(true);
  try{const r=await api("POST","/api/evaluate",b);hist.unshift(r);drawHistory();show(r,true)}
  catch(e){$("msg").textContent=e.message}
  busy(false);
};

// ---------- Optimizer & publish ----------
const splitTags=v=>v.split(",").map(x=>x.trim().replace(/^#/,"")).filter(Boolean);
$("o-go").onclick=async()=>{
  const m=$("o-msg");m.textContent="Generating…";$("o-go").disabled=true;
  try{
    const res=await api("POST","/api/optimize",{platform:$("o-platform").value,videoId:$("o-vid").value.trim(),title:$("o-title").value,description:$("o-desc").value,tags:splitTags($("o-tags").value),topic:$("o-topic").value,audience:$("o-aud").value,goal:$("o-goal").value});
    m.textContent="";renderOpt(res);
  }catch(e){m.textContent=e.message}
  $("o-go").disabled=false;
};
function renderOpt(res){
  const o=res.result,cur=res.current||{},pl=$("o-platform").value,vid=$("o-vid").value.trim();
  const box=$("optres");box.innerHTML="";box.hidden=false;
  const c=h("div","bz-card");c.style.marginTop="16px";c.appendChild(h("h3",null,"Optimized content (edit before using)"));
  const t=copyBox("Title / opener",(o.titles||[])[0]||cur.title||"",true),d=copyBox("Description / caption",o.description||"",true),g=copyBox("Tags",(o.tags||[]).join(", "),true),hs=copyBox("Hashtags",(o.hashtags||[]).join(" "),true);
  add(c,t,d,g,hs);
  if((o.titles||[]).length>1){c.appendChild(h("h4",null,"Other title options"));for(const x of o.titles.slice(1))c.appendChild(copyBox("Option",x))}
  for(const[label,items]of[["Hooks",o.hooks],["Visual / thumbnail ideas",o.ideas],["A/B testing tips",o.notes]])if((items||[]).length)c.appendChild(copyBox(label,items.join("\n")));
  const st=h("p","bz-mut");
  if(pl==="youtube"&&vid){const ap=h("button","bz-btn","Apply to my YouTube video");
    ap.onclick=async()=>{ap.disabled=true;st.textContent="Updating video…";
      try{await api("POST","/api/youtube/apply",{videoId:vid,title:t.ta.value,description:d.ta.value,tags:splitTags(g.ta.value)});st.textContent="Done. The video now uses the new title, description and tags."}
      catch(e){st.textContent=e.message}ap.disabled=false};add(c,ap,st)}
  box.appendChild(c);
  if(pl==="youtube")box.appendChild(uploadCard(t,d,g));
  else{const n=h("div","bz-card");n.style.marginTop="16px";
    if(["instagram","tiktok","facebook"].includes(pl)){
      n.appendChild(h("p","bz-mut","Fills the Publish form with this title, caption and hashtags. Choose your file and the accounts, and ficx posts it (or schedules it)."));
      n.appendChild(publishBtn("Use in Publish",()=>({title:t.ta.value,caption:(d.ta.value+((hs.ta.value||"").trim()?"\n\n"+hs.ta.value.trim():"")).trim(),topic:$("o-topic").value})));
    }else noApply(n,"ficx can't post to this platform or edit this item yet. Copy the text above.");
    box.appendChild(n)}
  box.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
}
// YouTube rejects the whole upload (400) for text it doesn't accept, so trim to its rules first.
const ytClean=s=>String(s||"").replace(/[<>]/g,"");
const ytTitle=s=>ytClean(s).replace(/\s+/g," ").trim().slice(0,100)||"Untitled video";
const ytDesc=s=>{let x=ytClean(s).trim();while(new TextEncoder().encode(x).length>4900)x=x.slice(0,-50);return x};
function ytTags(list){const out=[],seen=new Set();let n=0;for(let t of list||[]){t=ytClean(t).replace(/\s+/g," ").trim().replace(/^#/,"").slice(0,30);if(!t||seen.has(t.toLowerCase()))continue;const cost=t.length+(t.includes(" ")?2:0)+1;if(n+cost>450)break;seen.add(t.toLowerCase());out.push(t);n+=cost}return out}
function uploadCard(t,d,g){
  const c=h("div","bz-card");c.style.marginTop="16px";c.appendChild(h("h3",null,"Publish a new video to YouTube"));
  c.appendChild(h("p","bz-mut","Requires Connected Google. Choose a file, a visibility and (optional) a date and time: YouTube itself publishes it at that time. Keep this page open until the upload reaches 100%. New API projects may be limited to private uploads until Google audits them; you can switch to public in YouTube Studio."));
  const f=h("div","form"),file=h("input"),pv=h("select"),when=h("input");file.type="file";file.accept="video/*";when.type="datetime-local";
  for(const v of["private","unlisted","public"]){const o=h("option",null,v);o.value=v;pv.appendChild(o)}
  const lab=(x,el)=>{const l=h("label",null,x);l.appendChild(el);return l};
  add(f,lab("Video file",file),lab("Visibility",pv),lab("Schedule (optional)",when));c.appendChild(f);
  const st=h("p","bz-mut"),b=h("button","bz-btn","Upload");
  b.onclick=async()=>{
    if(!file.files[0]){st.textContent="Choose a video file first";return}
    b.disabled=true;st.textContent="Starting upload…";
    try{
      const tk=(await api("GET","/api/google/token")).accessToken,fl=file.files[0],status={privacyStatus:pv.value,selfDeclaredMadeForKids:false};
      if(when.value){status.privacyStatus="private";status.publishAt=new Date(when.value).toISOString()}
      const init=await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",{method:"POST",headers:{Authorization:"Bearer "+tk,"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":fl.type||"video/*","X-Upload-Content-Length":String(fl.size)},body:JSON.stringify({snippet:{title:ytTitle(t.ta.value),description:ytDesc(d.ta.value),tags:ytTags(splitTags(g.ta.value)),categoryId:"22"},status})});
      if(!init.ok){let why="";try{const j=await init.json(),e=(j.error&&j.error.errors&&j.error.errors[0])||{};why=(e.reason?e.reason+": ":"")+(e.message||(j.error&&j.error.message)||"")}catch(e){}throw new Error("Upload could not start ("+init.status+")"+(why?" \u2013 "+why:""))}
      const loc=init.headers.get("Location");if(!loc)throw new Error("Upload location missing");
      await new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open("PUT",loc);
        x.upload.onprogress=e=>{if(e.lengthComputable)st.textContent="Uploading… "+Math.round(e.loaded/e.total*100)+"%"};
        x.onload=()=>x.status<300?res():rej(new Error("Upload failed ("+x.status+")"));x.onerror=()=>rej(new Error("The browser blocked the upload. Upload manually in YouTube Studio."));x.send(fl)});
      st.textContent="Uploaded! Open YouTube Studio to check it (processing can take a few minutes).";
    }catch(e){st.textContent=e.message}
    b.disabled=false;
  };
  add(c,b,st);return c;
}

function drawHistory(){
  const box=$("hist");box.innerHTML="";
  const list=hist.filter(r=>showAll||tabOf(r.kind)===kind);
  $("hist-toggle").textContent=showAll?"Show this tab only":"Show all tabs";
  if(!list.length){box.appendChild(h("p","bz-mut",showAll?"No evaluations yet.":"No evaluations in this tab yet."));return}
  // one card per account/site and kind: latest score, trend, and the earlier runs tucked inside
  const groups=new Map();
  for(const r of list){const k=r.kind+"|"+r.target;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
  const tone=s=>s>=75?"pass":s>=50?"warn":"fail";
  const when=r=>new Date(r.createdAt).toLocaleDateString(undefined,{day:"numeric",month:"short"});
  const grid=h("div","hg-grid");
  for(const runs of groups.values()){
    runs.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
    const r=runs[0],prev=runs[1],card=h("div","hg-card");
    const top=h("div","hg-top");
    const ttl=h("div","hg-ttl");add(ttl,h("b",null,r.target),h("span","bz-mut",r.kind.replace("_"," ")+" \u00b7 "+when(r)));
    add(top,h("span","bz-score "+tone(r.score),String(r.score)),ttl);
    card.appendChild(top);
    if(prev){
      const d=r.score-prev.score,row=h("div","hg-trend");
      const pts=runs.slice(0,10).reverse().map(x=>x.score),W=120,H=28,mx=Math.max(...pts,1),mn=Math.min(...pts,0),rg=Math.max(mx-mn,1);
      const path=pts.map((v,i)=>(pts.length<2?0:i/(pts.length-1)*W).toFixed(1)+","+(H-2-(v-mn)/rg*(H-4)).toFixed(1)).join(" ");
      const sp=document.createElementNS("http://www.w3.org/2000/svg","svg");sp.setAttribute("viewBox","0 0 "+W+" "+H);sp.setAttribute("class","hg-spark");
      const pl=document.createElementNS("http://www.w3.org/2000/svg","polyline");pl.setAttribute("points",path);pl.setAttribute("fill","none");pl.setAttribute("stroke","currentColor");pl.setAttribute("stroke-width","2");pl.setAttribute("stroke-linecap","round");pl.setAttribute("stroke-linejoin","round");sp.appendChild(pl);
      add(row,sp,h("span","bz-chip "+(d>0?"up":d<0?"down":""),d===0?"no change":(d>0?"\u25B2 +":"\u25BC ")+d+" since "+when(prev)));
      card.appendChild(row);
      const dt=h("details","hg-more"),sm=h("summary",null,runs.length+" runs \u00b7 show all"),chips=h("div","hg-chips");
      for(const x of runs){const c=h("button","hg-chip "+tone(x.score));c.type="button";c.textContent=x.score+" \u00b7 "+when(x);c.onclick=e=>{e.stopPropagation();show(x,true)};chips.appendChild(c)}
      add(dt,sm,chips);card.appendChild(dt);
    }else card.appendChild(h("div","hg-trend bz-mut","First run"));
    const open=h("button","bz-mini hg-open","Open latest");open.type="button";open.onclick=e=>{e.stopPropagation();show(r,true)};card.appendChild(open);
    card.onclick=()=>show(r,true);grid.appendChild(card);
  }
  box.appendChild(grid);
}
$("hist-toggle").onclick=()=>{showAll=!showAll;drawHistory()};

// ---------- Connected social (Instagram, Facebook, TikTok) ----------
const PROV=[["instagram","Instagram","Business or Creator account"],["facebook","Facebook","A Facebook Page you manage"],["tiktok","TikTok","Your own TikTok account"],["x","X (Twitter)","Reading data needs an X API plan with read access (paid)"],["linkedin","LinkedIn","Connects your profile now; page analytics unlock once LinkedIn approves your app"],["pinterest","Pinterest","Business account; Pinterest API access"],["threads","Threads","Your Threads profile (same Instagram login), posts and insights"],["reddit","Reddit","Your Reddit profile and posts"],["bluesky","Bluesky","Handle plus an app password, no developer app needed"],["telegram","Telegram","Your channel or group, using your own bot token"]];
function keyBoxes(c,id,s,st,name){
  const wrap=h("div","bz-note");wrap.style.cssText="display:grid;gap:8px;margin-top:8px";
  wrap.appendChild(h("b",null,"Administrator setup for "+name+" is required"));
  const red=h("div","bz-mut","Redirect URL to register on "+name+": "+(s.redirect||""));red.style.fontSize="12px";wrap.appendChild(red);
  if(!st.admin){wrap.appendChild(h("p","bz-mut","Ask the ficx administrator to finish app setup for "+name+"."));c.appendChild(wrap);return}
  const ins={};for(const n of A0(s.needs)){const l=h("label",null,n.label);l.style.cssText="display:grid;gap:4px;font-size:12px";const i=h("input");i.type=n.secret?"password":"text";i.autocomplete="off";i.placeholder="Paste "+n.label.toLowerCase();l.appendChild(i);wrap.appendChild(l);ins[n.key]=i}
  const sv=h("button","bz-btn","Save keys"),m=h("div","bz-mut");sv.onclick=async()=>{sv.disabled=true;try{let n=0;for(const[k,i]of Object.entries(ins)){if(!i.value.trim())continue;await api("POST","/api/admin/config",{key:k,value:i.value.trim()});n++}if(!n){m.textContent="Paste the keys first.";sv.disabled=false;return}loadSocial()}catch(e){m.textContent=e.message;sv.disabled=false}};
  add(wrap,sv,m);c.appendChild(wrap)}
import{liveCards,reconcile}from"./live_cards.js";
let gCard,lvc=null,liveIds=new Set();
const A0=x=>Array.isArray(x)?x:[];
async function loadSocial(){
  const st=await api("GET","/api/social/status"),box=$("sc-cards");box.innerHTML="";
  for(const[id,name,sub]of PROV){
    const s=(st.providers||{})[id]||{},c=h("div","bz-card s4");
    add(c,h("h3",null,name),h("p","bz-mut",sub));
    const guide=h("button","bz-btn ghost","Set up "+name);
    guide.onclick=()=>connectionWizard(id,{refresh:loadSocial});c.appendChild(guide);
    if(!s.configured)keyBoxes(c,id,s,st,name);
    else if(!s.connected&&A0(s.keyForm).length){const wrap=h("div");wrap.style.cssText="display:grid;gap:8px;margin-top:8px";const ins={};for(const f of s.keyForm){const l=h("label",null,f.label);l.style.cssText="display:grid;gap:4px;font-size:12px";const i=h("input");i.type=f.secret?"password":"text";i.autocomplete="off";l.appendChild(i);wrap.appendChild(l);ins[f.k]=i}
      const b=h("button","bz-btn","Connect "+name),m=h("div","bz-mut");b.onclick=async()=>{b.disabled=true;m.textContent="";try{await api("POST","/api/social/connectkey",{provider:id,a:ins.a.value,b:ins.b.value});loadSocial()}catch(e){m.textContent=e.message;b.disabled=false}};add(wrap,b,m);c.appendChild(wrap)}
    else if(!s.connected){guide.textContent="Connect "+name;guide.className="bz-btn"}
    else{const b=h("button","bz-btn","Analyze now"),d=h("button","bz-btn ghost","Disconnect");d.style.marginLeft="8px";b.onclick=()=>analyzeSocial(id,name);
      d.onclick=async()=>{if(!confirm("Disconnect "+name+"?"))return;await api("POST","/api/social/disconnect",{provider:id});loadSocial()};add(c,b,d)}
    box.appendChild(c);
  }
  {const c=h("div","bz-card s4");add(c,h("h3",null,"YouTube"),h("p","bz-mut","Analyze any channel by link or @handle. To analyze your own channel with private stats, use the Google card below."));
    const b=h("button","bz-btn","Open YouTube analysis");b.onclick=()=>setKind("youtube");c.appendChild(b);box.appendChild(c)}
  if(!gCard){const gf=$("f-google");gCard=h("div","bz-card s4");gCard.style.gridColumn="1/-1";add(gCard,h("h3",null,"Google (YouTube channel, Search Console, Analytics)"),h("p","bz-mut","Connect once to analyze your own YouTube channel, Search Console sites and Google Analytics properties."));const body=h("div","form");while(gf.firstChild)body.appendChild(gf.firstChild);gCard.appendChild(body)}
  if(!gCard.querySelector("[data-connect-google]")){
    const b=h("button","bz-btn ghost","Google setup wizard");b.dataset.connectGoogle="1";b.onclick=()=>connectionWizard("google",{refresh:loadSocial});gCard.append(b);
  }
  box.appendChild(gCard);
  const wa=h("div","bz-card s4"),wb=h("button","bz-btn","Set up WhatsApp");
  wb.onclick=()=>connectionWizard("whatsapp");
  add(wa,h("h3",null,"WhatsApp Business"),h("p","bz-mut","Link a test or business number to Inbox."),wb);box.append(wa);
  liveIds=new Set(PROV.filter(p=>((st.providers||{})[p[0]]||{}).connected).map(p=>p[0]));
  const gOn=await loadGoogle(false).catch(()=>null);
  if(!lvc)lvc=liveCards($("sc-live"),{uid:auth.currentUser.uid,api,getHist:()=>hist,addHist:r=>{hist.unshift(r);drawHistory()},connected:liveIds,name:id=>(PROV.find(p=>p[0]===id)||[id,id])[1],open:r=>show(r,true),say:m=>{$("msg").textContent=m},googleInfo:()=>gA,googleRun:()=>api("POST","/api/evaluate",{kind:"google",site:$("g-site").value,property:$("g-prop").value,channel:$("g-chan").checked,useAI:false})});
  lvc.o.connected=liveIds;lvc.o.google=!!gOn;lvc.draw();
}
async function analyzeSocial(id,name){
  const ol=$("sc-steps");ol.hidden=false;
  const S=[["Connected to "+name,"done"],["Reading your profile and recent posts","active"],["Calculating KPIs, charts and fixes","wait"],["Ready","wait"]];
  const draw=()=>{ol.innerHTML="";for(const x of S){const li=h("li","bz-step "+x[1]);add(li,h("i"),h("span",null,x[0]));ol.appendChild(li)}};
  draw();
  try{
    const r=await api("POST","/api/evaluate",{kind:"social_connected",query:id,useAI:$("ai").checked});
    hist.unshift(r);try{reconcile(auth.currentUser.uid,id,r)}catch(x){}S[1][1]="done";S[2][1]="done";S[3]=["Ready \u2013 your report is below","done"];draw();if(lvc)lvc.draw();show(r,true);
  }catch(e){const i=S.findIndex(x=>x[1]==="active");if(i>=0){S[i][1]="fail";S[i][0]=e.message}draw()}
}

onAuthStateChanged(auth,async u=>{
  if(!u){location.href="/app";return}
  const embedded=/[?&]embed=1/.test(location.search);let WS=null;
  try{WS=await initWorkspace("dashboard",{embed:embedded});if(!WS)return}catch(e){console.error(e)}
  if(!embedded&&WS){
    const phone=matchMedia("(max-width:760px)");
    const top=add(h("header","ma-top fx-analytics"),workspaceControl(WS,"All companies"));
    if(WS.active)offeringControl(top,WS.active);
    document.body.prepend(top);
    const layout=()=>{
      if(phone.matches){
        analyticsPhone(WS);
      }else{
        document.querySelector(".ma-tabs")?.remove();
        document.querySelector(".fx-popup:has(.bz-side)")?.close();
      }
    };
    phone.onchange=layout;layout();
  }
  const home=document.querySelector('a[href="/crm"]');
  if(home&&WS&&!embedded){home.hidden=WS.mode==="ficx";home.title=WS.active?.name||"Home and CRM"}
  if(WS&&WS.active){const a=WS.active,fill=(id,v)=>{const e=$(id);if(e&&!e.value&&v)e.value=v};const items=selectedOfferings(a),site=items.find(o=>o.url)?.url||a.website;fill("w-url",site);fill("seo-own",site);fill("seo-seed",items.map(o=>o.keywords||o.name).join(", "));fill("mr-company",a.name)}
  $("name").textContent=(u.displayName||"").split(" ")[0];
  campaignReady=true;
  if(kind ==="runadsgen"||(!embedded&&sessionStorage.getItem("ficx.campaignReturn"))){
    sessionStorage.removeItem("ficx.campaignReturn");
    setKind("runadsgen");
  }
  refreshPub=mountPublish($("f-publish"),auth);
  refreshAds=mountRunAds($("f-runads"),auth,async acct=>{
    try{$("msg").textContent="Reading your Meta ads…";const r=await api("POST","/api/evaluate",{kind:"adsperf",site:acct,useAI:$("ai").checked});hist.unshift(r);drawHistory();show(r,true);$("msg").textContent=""}
    catch(e){$("msg").textContent=e.message}});
  $("f-runads").appendChild(analyzeButton());
  $("f-runads").appendChild(campaignsControls(async(acct,period)=>{
    try{$("msg").textContent="Reading your Meta campaigns…";const r=await api("POST","/api/evaluate",{kind:"campaigns",site:acct,query:period,useAI:$("ai").checked});hist.unshift(r);drawHistory();show(r,true);$("msg").textContent=""}
    catch(e){$("msg").textContent=e.message}}));
  refreshCreative=mountAdCreative($("f-adcreative"),()=>{
    const r=hist.find(x=>x.kind==="campaigns");if(!r)return"";
    const t=(r.tables||[]).find(x=>/winning/i.test(x.title));if(!t||!t.rows||!t.rows.length)return"";
    return t.rows.slice(0,4).map(x=>{const c=x.cells||x;return"Ad \""+c[0]+"\" (campaign "+c[1]+"): CPA "+c[4]+", conversion rate "+c[5]+", ROAS "+c[6]+", CTR "+c[7]}).join("\n")});
  try{hist=await api("GET","/api/reports")}catch(e){$("msg").textContent=e.message}
  drawHistory();
  if(kind==="runadsgen")return;
  const g=new URLSearchParams(location.search).get("google");
  if(g==="ok"){setKind("google");history.replaceState(null,"","/dashboard");autoAnalyze();connectionWizard("google",{returned:true})}
  else if(g){setKind("google");$("msg").textContent="Google sign-in was not completed.";connectionWizard("google",{failure:true,refresh:loadSocial})}
  const qp=new URLSearchParams(location.search),tabp=qp.get("tab");
  if(tabp&&!qp.get("google")&&!qp.get("social")){setKind(tabp);history.replaceState(null,"","/dashboard")}
  try{const me=await api("GET","/api/me");if(me.admin)$("admin-link").hidden=false}catch(e){}
  const sc=qp.get("social"),sp=qp.get("p");
  if(sc==="ok"&&sp){setKind("socialc");history.replaceState(null,"","/dashboard");const pv=PROV.find(x=>x[0]===sp);analyzeSocial(sp,pv?pv[1]:sp);connectionWizard(sp,{returned:true})}
  else if(sc){setKind("socialc");history.replaceState(null,"","/dashboard");{const why=qp.get("why");$("msg").textContent="Connection failed"+(why?": "+why:".");connectionWizard(sp,{failure:true,refresh:loadSocial})}}
});
$("out").onclick=()=>{clearPicked();signOut(auth)};

// ---- SEO & Ads form + marketing report ----
function seoMode(){const m=$("seo-mode").value;
  $("l-seed").hidden=false;$("l-seed").firstChild.textContent=(m==="competitors")?"Business type (optional, detected from your website if empty)":"Topic, product or service";$("l-loc").hidden=(m!=="competitors");$("l-own").hidden=(m==="keywords");$("l-comp").hidden=(m!=="competitors");$("l-goal").hidden=(m!=="ads");$("l-budget").hidden=(m!=="ads");}
$("seo-mode").onchange=seoMode;seoMode();
function showMReport(){$("runbox").hidden=true;$("result").hidden=false;renderMarketing($("result"),hist,$("mr-company").value,$("mr-by").value)}
document.querySelectorAll(".bz-nav").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.kind==="mreport")showMReport()}));
["mr-company","mr-by"].forEach(id=>$(id).addEventListener("input",()=>{if(kind==="mreport")showMReport()}));

// embedded inside the CRM: switch tools on request, follow the theme, report height
if(document.documentElement.classList.contains("embed")){
  const go=k=>{const b=document.querySelector('.bz-nav[data-kind="'+k+'"]');if(b)b.click()};
  const q=new URLSearchParams(location.search).get("kind");if(q==="postbooster")window.addEventListener("load",()=>go(q),{once:true});else if(q)go(q);
  window.addEventListener("message",e=>{if(e.origin===location.origin&&e.data&&e.data.bzKind)go(e.data.bzKind)});
  window.addEventListener("storage",e=>{if(e.key==="bz-theme"&&e.newValue)setTheme(e.newValue)});
  const post=()=>parent.postMessage({bzH:document.documentElement.scrollHeight},location.origin);
  new ResizeObserver(post).observe(document.body);post();
}

function analyticsPhone(ws){
  const bar=h("nav","ma-tabs"),side=document.querySelector(".bz-side");
  document.body.append(bar);
  tabs(bar,ws.mode==="ficx"?"home":"",key=>{
    if(key==="create"){document.querySelector('[data-kind="publish"]').click();return}
    if(key==="menu"){
      const dlg=popup("Analytics tools",side);
      const restore=()=>document.querySelector(".bz-shell").prepend(side);
      dlg.addEventListener("close",restore);
      side.onclick=e=>{if(e.target.closest(".bz-nav")){restore();dlg.close()}};
      return;
    }
    if(key==="home"&&ws.mode==="ficx"){document.querySelector('[data-kind="website"]').click();return}
    const url="/crm?section="+(key==="crm"?"leads":key);
    if(ws.mode!=="ficx"){location.href=url;return}
    popup("Open CRM",add(h("div","fx-choices"),h("p",null,"Inbox and Leads are available in Hybrid mode. Switching changes your workspace view across devices."),
      button("arrow","Switch to Hybrid",()=>switchMode(ws,"hybrid",url),"fx-button fx-primary")));
  });
}
