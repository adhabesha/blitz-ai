export const $=i=>document.getElementById(i);
export const h=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
export const add=(p,...k)=>{for(const x of k)if(x)p.appendChild(x);return p};
const ICONS={
 home:'<path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
 inbox:'<path d="M3 13 6 4h12l3 9v7H3zM3 13h5l2 3h4l2-3h5"/>',
 plus:'<path d="M5 12h14M12 5v14"/>',
 more:'<path stroke-width="4" d="M5 12h.01M12 12h.01M19 12h.01"/>',
 sparkle:'<path d="M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Zm9-2v6m-3-3h6"/>',
 pen:'<path d="M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/>',
 ads:'<path d="M3 10h5l12-5v14L8 14H3zM8 10v4l2 7H6l-2-7"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M10 3h4l1 2 2 1h2l2 4-2 2 2 2-2 4h-2l-2 1-1 2h-4l-1-2-2-1H5l-2-4 2-2-2-2 2-4h2l2-1z"/>',
 down:'<path d="m6 9 6 6 6-6"/>',
 arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
 panel:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
 moon:'<path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>',
 refresh:'<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/>',
 usercheck:'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2q0-5 7-5t7 5v2m0-11 2 2 4-4"/>',
 bag:'<rect x="4" y="7" width="16" height="14" rx="3"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
 exit:'<path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/>',
 building:'<path d="M4 21V4l11-2v19M15 8h5v13M2 21h20M8 7h3m-3 4h3m-3 4h3"/>',
 globe:'<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
 play:'<polygon points="5 3 19 12 5 21 5 3"/>',
 link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
 users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
 phone:'<rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
 eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
 clock:'<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
 userplus:'<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
 userminus:'<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="23" y1="11" x2="17" y2="11"/>',
 trend:'<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
 thumb:'<path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>',
 bars:'<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
 grid:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
 film:'<rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/>',
 tag:'<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
 check:'<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
 search:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
 cal:'<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
 layers:'<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
 star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
 send:'<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
 zap:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'
};
export function icon(n,size=18){const s=document.createElementNS("http://www.w3.org/2000/svg","svg");for(const[k,v]of Object.entries({viewBox:"0 0 24 24",width:size,height:size,fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round"}))s.setAttribute(k,v);s.innerHTML=ICONS[n]||"";return s}
export const connectionUser=()=>authRef?.currentUser?.uid||"";
let authRef;export const setAuth=a=>{authRef=a};
export function offeringIDs(company=localStorage.getItem("ficx.co")){
  try{return company ? sessionStorage.getItem("ficx.offerings."+company)||"" : ""}catch{return ""}
}
export async function api(m,path,b,signal){
  if(!authRef.currentUser&&authRef.authStateReady)await authRef.authStateReady();
  if(!authRef.currentUser)throw new Error("Please sign in again.");
  const tok=await authRef.currentUser.getIdToken();
  const hd={Authorization:"Bearer "+tok,"Content-Type":"application/json"};
  try{const co=localStorage.getItem("ficx.co");if(co){hd["X-Company"]=co;const ids=offeringIDs(co);if(ids&&path!=="/api/workspace"&&path!=="/api/crm/ai")hd["X-Offerings"]=ids}}catch(e){}
  const approvals={
    "/api/crm/sequence/save":b?.active&&"Approve these emails for automatic sending to enrolled leads?",
    "/api/crm/sequence/enroll":"Approve this sequence for "+b?.leadIds?.length+" selected leads?",
    "/api/crm/sequence/test":"Send this test email?",
    "/api/crm/inbox/reply":"Approve and send this email reply?",
    "/api/publish/scheduled/now":"Approve publishing this scheduled post now?",
    "/api/social/post/apply":"Approve these changes to the live post?",
    "/api/ads/action":b?.type!=="pause"&&"Approve this ad change and its spending?",
    "/api/ads/optimize":!b?.dry&&"Approve applying these changes to the ad account?"
  };
  if(approvals[path]){
    if(!confirm(approvals[path]))throw new Error("Cancelled before approval.");
    hd["X-Approved"]=path;
  }
  const r=await fetch(path,{method:m,headers:hd,body:b?JSON.stringify(b):undefined,signal});
  if(!r.ok){
    if(r.status===401&&!location.pathname.startsWith("/pending")){try{const a=await fetch("/api/approval",{headers:{Authorization:"Bearer "+tok},signal});if(a.ok&&!(await a.json()).approved){(window.top||window).location.href="/pending";return new Promise(()=>{})}}catch(e){}}
    throw new Error(await r.text())}
  return r.json();
}
export function copy(text,btn){
  const done=()=>{if(btn){const o=btn.dataset.l||btn.textContent;btn.dataset.l=o;btn.textContent="Copied \u2713";setTimeout(()=>{btn.textContent=o},1500)}};
  const fb=()=>{const t=document.createElement("textarea");t.value=text;document.body.appendChild(t);t.select();try{document.execCommand("copy")}catch(e){}t.remove();done()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done,fb);else fb();
}
// titled textbox with a Copy button
export function copyBox(title,text,editable){
  const w=h("div","bz-copy"),hd=h("div","bz-copy-h"),ta=document.createElement("textarea");
  ta.value=text||"";ta.readOnly=!editable;ta.rows=Math.min(Math.max((text||"").split("\n").length,2),12);
  const b=h("button","bz-mini","Copy");b.onclick=()=>copy(ta.value,b);
  add(hd,h("span",null,title),b);add(w,hd,ta);w.ta=ta;return w;
}
