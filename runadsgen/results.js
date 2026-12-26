import {audienceFix,scaleFix} from "/static/adsopt.js";

const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return localDay(d)};
const localDay=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const n=v=>Number(v||0).toLocaleString(undefined,{maximumFractionDigits:2});
const rate=(a,b,s="")=>b?n(a/b)+s:"—";
const pct=(a,b)=>rate(100*a,b,"%");
const qualified=l=>["qualified","converted"].includes(l.status);
const clean=s=>String(s||"").toLowerCase().trim();
const isMatch=(l,s)=>s.landing?.id&&l.landingPages?.includes(s.landing.id)?true:l.campaignId&&s.meta?.id?l.campaignId===s.meta.id:
  !!clean(l.campaign)&&[s.tag,s.meta?.name].filter(Boolean).some(v=>clean(v)===clean(l.campaign));
const handle=(el,e)=>{el.textContent=e.message||String(e)};
const source=l=>l.utmSource||l.source||"manual";
function stats({$,add},pairs){
  const panel=$("div","rg-metrics");
  for(const [title,value] of pairs)add(panel,add($("div"),$("span","rg-lab",title),$("strong",null,value)));
  return panel;
}
async function getLeads({state,api}){
  const data=await api("GET","/api/crm/list?e=leads");
  return (data.items||[]).filter(l=>isMatch(l,state));
}
export function crmSummary(x){
  const {state,$,add,btn,card,go,row,api}=x;
  const c=card("Campaign leads","Matches campaign tag "+state.tag+(state.meta?.name?" or linked Meta campaign "+state.meta.name:"")+". Only CRM records visible to you are included. Open a record to qualify it, log a reply, schedule a task or convert it to a deal.");
  const summary=$("div"),status=$("p","rg-mut");
  async function refresh(){
    summary.textContent="Checking leads…";
    try{
      const leads=await getLeads(x);
      summary.replaceChildren(stats(x,[["Matched",leads.length],["New",leads.filter(l=>l.status==="new").length],
        ["Qualified or converted",leads.filter(qualified).length],["Converted",leads.filter(l=>l.status==="converted").length]]));
      if(leads.length){
        const value=$("div");add(summary,value);
        api("GET","/api/crm/list?e=deals").then(d=>{
          const ids=new Set(leads.map(l=>l.id));
          const deals=(d.items||[]).filter(d=>ids.has(d.leadId));
          const won=deals.filter(d=>d.stage==="won");
          add(value,stats(x,[["Open deals",deals.filter(d=>!["lost","won"].includes(d.stage)).length],["Won deals",won.length],["Won value · CRM currency",n(won.reduce((sum,d)=>sum+Number(d.value||0),0))]]));
        }).catch(()=>{value.textContent="Deal totals unavailable."});
      }
      if(!leads.length)add(summary,$("p","rg-mut","No matches yet. Send a test form, sync Meta or assign this tag in the Campaign field on an existing CRM lead."),row(btn("Test a link","",()=>go("setup","links")),btn("Lead sources","",()=>go("setup","sources"))));
      for(const l of leads){
        const line=$("div","rg-row"),left=$("div");
        add(left,$("b",null,l.name||l.company||"Lead"),$("div","rg-mut",[source(l),l.adName,l.company,l.createdAt&&new Date(l.createdAt).toLocaleDateString()].filter(Boolean).join(" · ")));
        add(line,left,$("span","rg-chip "+(qualified(l)?"ok":l.status==="new"?"warn":""),l.status||"new"),btn("Open lead","",()=>go("leads","leads",false,l.id)));
        add(summary,line);
      }
    }catch(e){summary.replaceChildren($("p","rg-stop",e.message),btn("Set up CRM","",()=>go("setup","sources")))}
  }
  const sync=btn("Sync Meta forms","",async()=>{
    if(!confirm("Import new form leads from the connected Pages in this workspace? Existing contacts are deduplicated."))return;
    sync.disabled=true;status.textContent="Importing…";
    try{const r=await api("POST","/api/crm/meta/sync",{});status.textContent=r.added+" added from "+r.checked+" checked. "+(r.warnings||[]).join(" ");await refresh()}
    catch(e){handle(status,e)}finally{sync.disabled=false}
  });
  add(c,row(btn("Open chats","pri",()=>go("leads","chats")),btn("Add or import leads","",()=>go("leads","leads")),sync,btn("Refresh","",refresh)),status,summary);
  refresh();return c;
}
function activity(x){
  const {state,card,$,add,link}=x;
  if(!state.posts?.length&&!state.launches?.length)return null;
  const c=card("Launch history","This log records requests and posting results. Refresh Meta above for current delivery.");
  for(const p of state.launches||[])add(c,$("p","rg-rec",new Date(p.at).toLocaleDateString()+" · "+p.summary+" · ID "+p.id));
  for(const p of state.posts||[]){
    const wrap=$("div","rg-rec");
    add(wrap,$("b",null,new Date(p.at).toLocaleDateString()+" · "+p.platforms.join(", ")),p.schedule&&$("p","rg-mut","Scheduled for "+new Date(p.schedule).toLocaleString()));
    if(!p.items)add(wrap,$("p","rg-mut","Submitted. Check Publish to all before resending."));
    for(const a of p.items||[])add(wrap,$("span","rg-chip",a.platform+" · "+a.state),/^https:\/\//.test(a.url||"")&&link(a.url,"View post"));
    add(c,wrap);
  }
  return c;
}
function testDecision(a, metric, currency, target){
  if(!a.spend || !a[metric])return "HOLD · no reliable result yet";
  const spend=a.spend, results=a[metric], cpr=spend/results;
  if(results<10)return "HOLD · only "+n(results)+" result(s); wait for at least 10";
  if(target>0&&cpr<=target)return "SCALE · result is at or below the target cost";
  if(target>0&&cpr>target*2)return "PAUSE · cost is more than twice the target";
  if(a.clicks&&a.impressions&&a.clicks/a.impressions<.008)return "TEST · CTR is below 0.8%; change only the hook";
  return "HOLD · keep and compare one more weekly sample";
}
function advice(f,target,results,days,crm){
  if(!f.spend)return "No spend yet. Check review status, billing, placement and audience size.";
  if(crm!==null&&Math.abs(crm-results)>results*.2)return "Counts differ by over 20%. Check attribution windows, test entries and duplicate contacts before increasing spend.";
  if(days<7)return "Review a full week before making a budget decision. Avoid edits in the first 72 hours unless pausing.";
  if(!results)return "Spend with no measured results. Test the destination, conversion event and offer before increasing spend.";
  if(target>0&&f.spend/results>target*2)return "Cost per result is more than twice your target. Review or pause the weakest ad before spending more.";
  if(f.impressions&&f.clicks/f.impressions<.008)return "Link CTR is below the 0.8% starting guideline. Test the opening line or first three seconds while keeping the audience fixed.";
  if(f.frequency>=4)return "People may be seeing the same ad often. Test a fresh creative before increasing spend.";
  return "Review qualified outcomes against your target cost before scaling. Change one variable and log the result.";
}
function report(x,data,selected,container){
  const {state,$,add,btn,card,field,row,go,api,save,record,chooser}=x;
  const {campaign,total,from,to,currency}=data,account=selected.account.replace(/^act_/,"");
  const days=1+Math.round((Date.parse(to)-Date.parse(from))/86400000);
  const panel=card(campaign.name,campaign.effective_status+" · "+campaign.objective+" · "+currency+" · "+from+" to "+to+" · Meta account dates");
  const status=$("p","rg-mut");
  const pause=btn("Pause campaign","warn",async()=>{
    if(!confirm("Pause "+campaign.name+" on Meta? This stops delivery for the whole campaign."))return;
    pause.disabled=true;
    try{await api("POST","/api/ads/action",{type:"pause",id:campaign.id,account});status.textContent="Pause submitted. Refresh to confirm current status."}
    catch(e){handle(status,e);pause.disabled=false}
  });
  pause.disabled=campaign.effective_status==="PAUSED";
  const tools=$("div"),preview=fn=>{tools.replaceChildren();fn(tools,{id:campaign.id,account})};
  add(panel,row(btn("Review audience","",()=>preview(audienceFix)),btn("Preview budget change","",()=>preview(scaleFix)),pause),status,tools);
  container.replaceChildren(panel);
  if(!total){add(panel,$("p","rg-mut","No delivery was reported in these dates. Check the schedule and review status."));return}
  const kpis=$("div"),crm=$("div"),leaders=$("div");
  const opts=[["leads","Meta leads"],["chats","New messaging conversations"],["purchases","Purchases"],["clicks","Link clicks"],["impressions","Impressions"]];
  const fallback=({sales:"purchases",traffic:"clicks",awareness:"impressions"})[state.brief.goal]||(state.tracking.destination==="whatsapp"?"chats":"leads");
  let matched=null;
  const choice=chooser(opts,state.resultType||fallback,value=>{state.resultType=value;save();draw()},"Result to measure");
  const week=$("input","rg-in");week.type="number";week.min=1;week.max=13;week.value=Math.min(13,1+Math.max(0,...state.actuals.filter(a=>a.channel==="meta").map(a=>a.week)));
  const keep=btn("Save as a scorecard week","pri",()=>{
    if(days>7||!Number.isInteger(+week.value)||+week.value<1||+week.value>13){status.textContent="Choose up to seven days and a week from 1 to 13.";return}
    if(currency!==state.brief.currency){status.textContent="Match the brief currency to "+currency+" before recording spend.";return}
    const compared=matched!==null&&choice.value==="leads";
    record({week:+week.value,channel:"meta",days,from,to,spend:total.spend,impressions:total.impressions,clicks:total.clicks,
      results:total[choice.value],metric:choice.value,qualified:compared?matched.filter(qualified).length:0,
      outcomes:0,sheetResults:compared?matched.length:0,compared});
  });
  function draw(){
    const metric=choice.value,results=total[metric],count=metric==="leads"&&matched?matched.length:null;
    const target=currency===state.brief.currency?state.brief.target:0;
    kpis.replaceChildren(stats(x,[["Spent",currency+" "+n(total.spend)],["Impressions",n(total.impressions)],["Link clicks",n(total.clicks)],["Link CTR",pct(total.clicks,total.impressions)],
      ["Cost per click",rate(total.spend,total.clicks)],["Frequency",n(total.frequency)],[choice.selectedOptions[0].text,n(results)],["Cost per result",rate(total.spend,results)],
      ["Tracked ROAS",total.revenue?rate(total.revenue,total.spend,"×"):"—"],["Clicks to result",["clicks","impressions"].includes(metric)?"—":pct(results,total.clicks)]]),
      $("p","rg-check",advice(total,target,results,days,count)));
    leaders.replaceChildren();
    const sorted=(data.ads||[]).filter(a=>a.spend>0&&a[metric]>0).sort((a,b)=>a.spend/a[metric]-b.spend/b[metric]);
    if(!sorted.length){add(leaders,$("p","rg-mut","No ad with measured results to rank yet."));return}
    add(leaders,$("h3",null,"Best cost per result"),$("p","rg-mut","Compare volume before choosing a winner. A small sample may be misleading."));
    for(const a of sorted.slice(0,5)){
      const line=a.name+" · "+n(a[metric])+" "+metric+" · "+currency+" "+rate(a.spend,a[metric])+" each · "+pct(a.clicks,a.impressions)+" link CTR";
      add(leaders,$("p","rg-mut",testDecision(a,metric,currency,target)));
      add(leaders,add($("div","rg-row"),$("div",null,line),btn("Create similar ads","",async e=>{
        const b=e.currentTarget;b.disabled=true;b.textContent="Reading ad copy…";x.lock(true);
        let copy="";
        try{
          const d=await api("GET","/api/rag/performance?"+new URLSearchParams({...selected,from,to,ad:a.id}));
          copy=[d.title,d.body].filter(Boolean).join("\n");
        }catch{}finally{x.lock(false);b.disabled=false;b.textContent="Create similar ads"}
        if(!container.isConnected||!b.isConnected)return;
        state.winner=campaign.name+" / "+line+"\n"+(copy||"Performance data only. Add the original copy if available.");
        go("create","ideas",true);
      })));
    }
  }
  add(panel,field("Result to measure",choice),kpis,crm,leaders,row(field("Week",week),keep,btn("Weekly review","",()=>go("track","score"))));
  draw();
  getLeads(x).then(leads=>{
    matched=leads.filter(l=>{
      const date=localDay(new Date(l.createdAt));
      return date>=from&&date<=to&&(l.campaignId===campaign.id||!l.campaignId&&["facebook","instagram","meta","meta_lead_ad"].includes(clean(source(l))));
    });
    const q=matched.filter(qualified).length;
    add(crm,stats(x,[["Matched Meta leads",matched.length],["Qualified or converted",q],["Cost per qualified",rate(total.spend,q)]]),
      $("p","rg-mut","CRM uses the date a contact was added, in your local time. Returning contacts and other channels are excluded. Platform reporting windows can differ."));
    draw();
  }).catch(()=>{crm.textContent="CRM comparison unavailable. Check your lead permissions."});
}
export function performancePanel(x){
  const {state,api,card,$,add,btn,row,chooser,field,go,save}=x;
  const box=$("div"),c=card("Meta performance","Select an account and a single campaign. Results refresh on demand. Use Weekly review for other channels and to add demos or orders.");
  const controls=$("div","rg-grid"),details=$("div"),status=$("p","rg-mut","Loading ad accounts…");
  const from=$("input","rg-in"),to=$("input","rg-in");
  from.type=to.type="date";from.value=state.from||day(-7);to.value=state.to||day(-1);
  let accounts,ads,seq=0;
  const load=btn("Refresh results","pri",async()=>{
    if(!accounts?.value||!ads?.value||!from.value||!to.value||from.value>to.value){status.textContent="Select a campaign and valid dates.";return}
    const request=++seq;
    const selected={account:accounts.value,id:ads.value};
    status.textContent="Loading campaign…";details.replaceChildren();
    try{
      const data=await api("GET","/api/rag/performance?"+new URLSearchParams({...selected,from:from.value,to:to.value}));
      if(request!==seq||!box.isConnected)return;
      state.meta={...selected,name:data.campaign.name,status:data.campaign.effective_status};
      state.from=data.from;state.to=data.to;save();
      status.textContent="Linked to this plan · refreshed "+new Date().toLocaleTimeString();
      report(x,data,selected,details);
    }catch(e){if(request===seq)handle(status,e)}
  });
  const reset=()=>{seq++;details.replaceChildren();status.textContent="Refresh results to link this selection."};
  from.onchange=to.onchange=reset;
  const loadList=async()=>{
    reset();const request=seq;
    controls.replaceChildren(field("Ad account",accounts));
    ads=null;
    if(!accounts.value){status.textContent="Select the ad account for this campaign.";return}
    status.textContent="Loading campaigns…";
    try{
      const d=await api("GET","/api/rag/performance?account="+encodeURIComponent(accounts.value));
      if(request!==seq||!box.isConnected)return;
      const list=d.campaigns||[];
      const options=list.map(a=>[a.id,a.name+" · "+a.effective_status]);
      if(state.meta?.account===accounts.value&&!list.some(a=>a.id===state.meta.id))options.unshift([state.meta.id,state.meta.name||state.meta.id]);
      ads=chooser([["","Select a campaign"],...options],accounts.value===state.meta?.account?state.meta.id:"",reset,"Meta campaign");
      add(controls,field("Meta campaign",ads),field("From",from),field("Through",to));
      status.textContent=options.length?"Choose a campaign, then refresh to link it.":"No campaigns yet. Create a paused ad under Launch.";
      if(ads.value)load.click();
    }catch(e){handle(status,e)}
  };
  api("GET","/api/ads/accounts").then(d=>{
    const list=d.accounts||[];
    accounts=chooser([["","Choose an account"],...list.map(a=>[a.id,a.name+" · "+a.currency])],state.meta?.account||state.selectedAccount||(list.length===1?list[0].id:""),loadList,"Ad account");
    loadList();
  }).catch(e=>handle(status,e));
  add(c,controls,row(load,btn("Create an ad","",()=>go("launch")),btn("Enter weekly numbers","",()=>go("track","score"))),status);
  return add(box,c,details,activity(x));
}
export function weeklySummary(x){
  const {state,card,add,$,field,inp,btn,row,copyBox}=x;
  const c=card("Cost and lead quality","Compare the same dates and result type. Decide using qualified leads and booked outcomes. Record only one change for the next review.");
  if(state.actuals.length){
    const rows=state.actuals.map(a=>{
      const r=a.metric||"results";
      return ["Week "+a.week,a.channel,a.from?a.from+" to "+a.to:"",state.brief.currency+" "+n(a.spend)+" spent",a.results+" "+r,
        "Cost per result "+rate(a.spend,a.results),"Qualified "+a.qualified,"Cost per qualified "+rate(a.spend,a.qualified),"Outcomes "+a.outcomes,"Cost per outcome "+rate(a.spend,a.outcomes)].filter(Boolean).join(" · ");
    });
    add(c,copyBox("Weekly report",rows.join("\n")));
  }
  add(c,field("Next test and why",inp("nextTest","What will change and what should improve?","text",state,true)));
  const d=$("details","rg-detail");
  add(d,$("summary",null,"How to decide"),$("p",null,"Check tracking first. If counts differ by over 20%, reconcile them before spending more. Check billing and review status if delivery stops."),
    $("p",null,"Allow a week to learn. If cost exceeds twice your target, review the weakest ad. Test the first line for low click-through. When fewer than one in four of at least ten leads qualify, refine the audience."),
    $("p",null,"Use your actual economics to set a target. If cost and quality hold, consider at most a 20% increase every three days. These are starting guidelines. No changes are automatic."));
  return add(c,d);
}
