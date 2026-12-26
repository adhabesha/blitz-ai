import {h,add,api,icon} from "./ui.js";
import {button,tool,popup} from "./navigation.js";
import {offeringControl} from "./workspace.js";

const card=(cls="")=>h("section","fx-glass fx-card "+cls);
const row=(...nodes)=>add(h("div","fx-row"),...nodes);
const percent=v=>v==null?"N/A":v.toFixed(1)+"%";
const dateLabel=r=>new Date((r.date||r.month+"-01")+"T00:00:00Z").toLocaleDateString("en-US",{
  timeZone:"UTC",month:"short",...(r.date?{day:"numeric"}:{year:"2-digit"})
});
const colors=["#0ab48c","#5994ed","#a183ee","#f5a75b","#40bfd7","#e1799b"];

function svg(tag,attrs){
  const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  return el;
}

// Both sparklines and the full plot use the same series, with no interpolation of missing records.
function curve(values,max,key){
  const el=svg("svg",{viewBox:"0 0 100 100",preserveAspectRatio:"none","aria-hidden":true});
  const fill=svg("linearGradient",{id:"fill-"+key,x1:0,x2:0,y1:0,y2:1});
  fill.append(svg("stop",{offset:0,"stop-color":"currentColor","stop-opacity":".32"}),
              svg("stop",{offset:1,"stop-color":"currentColor","stop-opacity":"0"}));
  const dx=100/(values.length-1);
  let d="";
  values.forEach((v,i)=>{
    const y=100-100*v/max,x=dx*i;
    if(!i){d="M0 "+y;return}
    d+=" C"+(x-dx*.54)+" "+(100-100*values[i-1]/max)+" "+(x-dx*.46)+" "+y+" "+x+" "+y;
  });
  el.append(fill,svg("path",{d:d+" V100 H0 Z",fill:"url(#fill-"+key+")"}),
    svg("path",{d,fill:"none",stroke:"currentColor","stroke-width":key==="plot"?3:2,"stroke-linecap":"round","vector-effect":"non-scaling-stroke"}));
  return el;
}

function trend(d,money,num){
  const panel=card("fx-performance"),total=h("strong"),canvas=h("div","fx-canvas");
  let field="revenue",monthly=!d.daily?.length||d.daily.length>90;
  const measure=button("down","Revenue",()=>{
    field=field==="revenue"?"leads":"revenue";draw();
  },"fx-switch");
  measure.title="Switch between revenue and leads";
  const interval=button("down","Daily",()=>{monthly=!monthly;draw()},"fx-button fx-interval");
  interval.disabled=!d.daily?.length;
  panel.append(row(measure,interval),total,canvas);
  function draw(){
    const data=(monthly?d.monthly:d.daily)||[],fmt=field==="revenue"?money:num;
    measure.lastChild.textContent=field==="revenue"?"Revenue":"Total leads";
    interval.lastChild.textContent=monthly?"Monthly":"Daily";
    total.textContent=fmt(d.kpis[field]);
    canvas.replaceChildren();
    canvas.onblur=canvas.onfocus=canvas.onkeydown=canvas.onpointerdown=canvas.onpointermove=canvas.onpointerleave=null;
    canvas.removeAttribute("role");canvas.removeAttribute("tabindex");
    const values=data.map(r=>r[field]||0),peak=Math.max(0,...values);
    if(!peak){canvas.append(h("p","fx-empty","No "+field+" in this period."));return}
    if(data.length===1){canvas.append(h("p","fx-empty",dateLabel(data[0])+" · "+fmt(peak)));return}
    const unit=10**Math.floor(Math.log10(peak/4)),max=Math.max(4,Math.ceil(peak/4/unit)*unit*4);
    for(let n=0;n<=4;n++){
      const value=max*n/4;
      const line=add(h("div","fx-guide"),h("span",null,new Intl.NumberFormat("en",{notation:"compact"}).format(value)));
      line.style.bottom=n*25+"%";canvas.append(line);
    }
    canvas.append(curve(values,max,"plot"));
    const count=Math.min(data.length,matchMedia("(max-width:760px)").matches?4:6);
    for(let n=0;n<count;n++){
      const i=Math.round(n*(data.length-1)/(count-1));
      const tick=h("span","fx-tick",dateLabel(data[i]));
      tick.style.left=100*i/(data.length-1)+"%";canvas.append(tick);
    }
    const marker=h("div","fx-marker"),dot=h("i"),tip=h("output","fx-tip");
    marker.append(dot,tip);canvas.append(marker);
    const select=i=>{
      i=Math.max(0,Math.min(data.length-1,i));
      marker.style.left=100*i/(data.length-1)+"%";
      dot.style.bottom=values[i]/max*100+"%";
      tip.textContent=dateLabel(data[i])+" · "+fmt(values[i]);
      tip.style.left=i/(data.length-1)>.48?"auto":"12px";
      tip.style.right=i/(data.length-1)>.48?"12px":"auto";
      canvas.setAttribute("aria-valuenow",i);canvas.setAttribute("aria-valuetext",tip.textContent);
    };
    canvas.tabIndex=0;canvas.setAttribute("role","slider");canvas.setAttribute("aria-label",field+" by date");
    canvas.setAttribute("aria-valuemin",0);canvas.setAttribute("aria-valuemax",data.length-1);
    canvas.onpointerdown=canvas.onpointermove=e=>{
      const r=canvas.getBoundingClientRect();
      select(Math.round((e.clientX-r.left)/r.width*(data.length-1)));tip.hidden=false;
    };
    canvas.onkeydown=e=>{
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
      e.preventDefault();
      select(e.key==="Home"?0:e.key==="End"?data.length-1:+canvas.getAttribute("aria-valuenow")+(e.key==="ArrowRight"?1:-1));
    };
    canvas.onfocus=()=>tip.hidden=false;
    canvas.onpointerleave=canvas.onblur=()=>{tip.hidden=true;select(data.length-1)};
    canvas.onblur();
  }
  draw();
  return panel;
}

function breakdown(d,label,num){
  const panel=card("fx-sources"),content=h("div","fx-breakdown");
  let status=false;
  const toggle=button("down","Lead sources",()=>{status=!status;draw()},"fx-switch");
  toggle.title="Switch between lead sources and status";
  panel.append(toggle,content);
  function draw(){
    toggle.lastChild.textContent=status?"Lead status":"Lead sources";
    const entries=(status?Object.entries(d.leadStatus||{}):(d.bySource||[]).map(s=>[s.label,s.leads]))
      .filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
    const sum=entries.reduce((s,x)=>s+x[1],0);
    if(!sum){content.replaceChildren(h("p","fx-empty","No leads in this period."));return}
    const ring=h("div","fx-ring"),legend=h("div","fx-legend"),value=h("strong"),caption=h("span");
    const chart=svg("svg",{viewBox:"0 0 120 120","aria-hidden":true});
    const reset=()=>{value.textContent=num(sum);caption.textContent="Total leads";chart.removeAttribute("class")};
    reset();ring.append(chart,value,caption);content.replaceChildren(ring,legend);
    let start=0;
    for(const [i,[key,n]] of entries.entries()){
      const color=colors[i%colors.length],share=100*n/sum,gap=entries.length===1?0:Math.min(.75,share*.15);
      const arc=svg("circle",{cx:60,cy:60,r:51,pathLength:100,fill:"none",stroke:color,"stroke-width":16,
        "stroke-dasharray":(share-gap)+" 100","stroke-dashoffset":-start,transform:"rotate(-90 60 60)"});
      chart.append(arc);start+=share;
      const item=button(null,label(key),null,"fx-source");
      item.style.setProperty("--swatch",color);item.append(h("b",null,num(n)),h("small",null,Math.round(share)+"%"));
      const select=()=>{
        for(const a of chart.children)a.classList.toggle("chosen",a===arc);
        chart.setAttribute("class","selected");
        value.textContent=num(n);caption.textContent=label(key);
      };
      item.onclick=item.onfocus=item.onpointerenter=arc.onpointerenter=select;
      item.onblur=item.onpointerleave=arc.onpointerleave=reset;
      legend.append(item);
    }
  }
  draw();return panel;
}

function table(title,cols,rows){
  const panel=card("fx-report"),table=h("table"),head=h("thead"),body=h("tbody");
  panel.append(h("h2",null,title));
  if(!rows.length){panel.append(h("p",null,"No data yet."));return panel}
  head.append(add(h("tr"),...cols.map(c=>h("th",null,c))));
  for(const r of rows)body.append(add(h("tr"),...r.map((v,i)=>{
    const cell=h("td",null,v);cell.dataset.label=cols[i];return cell;
  })));
  table.append(head,body);panel.append(table);
  return panel;
}

export function overview(host,{S,money,num,label,nav,can}){
  const root=h("div","fx-dashboard"),bar=h("div","sales-bar"),body=h("div","sales-body");
  const today=new Date().toISOString().slice(0,10);
  const range=S.reportRange??={days:"30",through:today};
  const periods={"1":"Daily report","7":"Last 7 days","30":"Last 30 days","90":"Last 90 days","365":"Last 365 days","0":"All time"};
  const date=button("cal","Date",()=>{
    const form=h("form","fx-dates"),per=h("select"),end=h("input");
    for(const key of ["1","7","30","90","365","0"])per.add(new Option(periods[key],key));
    per.value=range.days;
    Object.assign(end,{type:"date",required:true,value:range.through,max:today,min:"1970-01-01"});
    const apply=button(null,"Apply",null,"fx-button fx-primary");apply.type="submit";
    form.append(add(h("label",null,"Period"),per),add(h("label",null,"Through (UTC)"),end),apply);
    const dlg=popup("Date range",form);
    form.onsubmit=e=>{e.preventDefault();range.days=per.value;range.through=end.value;dlg.close();run()};
  });
  date.append(icon("down",16));
  const refresh=tool("refresh","Refresh dashboard",()=>run());
  const heading=h("h1",null,"Dashboard");
  const title=row(heading);
  const filters=h("div","fx-filters");
  bar.append(title,filters);root.append(bar,body);host.replaceChildren(root);
  let revision=0;
  async function run(){
    const id=++revision;
    date.querySelector("span").textContent=range.through===today?periods[range.days]:range.through;
    filters.replaceChildren(date);
    if(S.ws?.active){
      const b=offeringControl(filters,S.ws.active,run);
      b.className="fx-button";b.removeAttribute("style");
      b.replaceChildren(icon("layers",20),h("span",null,b.textContent==="Whole company"?"All offerings":b.textContent),icon("down",16));
    }
    filters.append(refresh);
    const query="?days="+range.days+"&through="+range.through;
    body.replaceChildren(h("p",null,"Loading dashboard…"));
    let d;
    try{d=await api("GET","/api/crm/dashboard"+query)}
    catch(e){if(id===revision)body.textContent=e.message;return}
    if(id!==revision||!body.isConnected)return;
    title.replaceChildren(heading);
    if(d.demo)title.append(h("span","fx-demo","Demo data"));
    body.replaceChildren();
    if(range.days==="1"||range.through!==today)body.append(h("div","fx-period",range.days==="1"?"Daily report for "+range.through:periods[range.days]+" through "+range.through));
    const k=d.kpis,metrics=h("div","fx-metrics");
    for(const [field,text,name] of [["leads","Total leads","users"],["qualified","Qualified","usercheck"],["appointments","Appointments","cal"],["won","Sales","bag"]]){
      const item=card("fx-metric fx-"+field);
      item.append(add(h("div","fx-label"),add(h("i"),icon(name,20)),h("span",null,text)),h("strong",null,num(k[field])));
      const points=(d.daily||[]).map(r=>r[field]||0);
      const peak=Math.max(0,...points);
      if(points.length>1&&peak)item.append(curve(points,peak,field));
      metrics.append(item);
    }
    const charts=add(h("div","fx-charts"),trend(d,money,num),breakdown(d,label,num));
    const signals=card("fx-signals"),roi=h("strong",null,"…");
    for(const [name,v,desc] of [
      ["Conversion",percent(k.leadConv),"Leads to deals"],
      ["Marketing ROI",roi,"Meta lead ads"],
      ["Monthly growth",(k.monthlyGrowth>0?"+":"")+percent(k.monthlyGrowth),d.growthMonth]
    ])signals.append(add(h("div"),h("span",null,name),v===roi?roi:h("strong",null,v),h("small",null,desc)));
    const ai=card("fx-insights"),note=h("p",null,"Get two observations and a next step based on these results.");
    const ask=button("sparkle","Generate",async()=>{
      ask.disabled=true;note.textContent="Writing insights…";
      try{note.textContent=(await api("POST","/api/crm/dashboard"+query,{})).insight}
      catch(e){note.textContent=e.message}finally{ask.disabled=false}
    });
    note.setAttribute("aria-live","polite");
    ai.append(row(h("h2",null,"AI insights"),ask),note);
    const actions=h("div","fx-actions");
    if(can("leads","v"))actions.append(button("arrow","Review leads",()=>nav("leads")));
    if(can("tasks","v"))actions.append(button("arrow","Open tasks",()=>nav("tasks")));
    ai.append(actions);
    body.append(metrics,charts,add(h("div","fx-charts"),signals,ai));
    const info=card("fx-info"),ads=h("p",null,"Checking Meta spend…");
    info.append(h("h2",null,"Sales details"));
    for(const [text,v] of [["Win rate",percent(k.winRate)],["Average deal",money(k.avgDeal)],["Sales cycle",k.won?formatDays(k.avgCycleDays):"N/A"],
      ["Open pipeline",money(k.pipeline)],["Weighted forecast",money(k.forecast)],["Open tasks · all offerings",num(k.tasksOpen)+" ("+num(k.tasksOverdue)+" overdue)"]])
      info.append(row(h("span",null,text),h("b",null,v)));
    const funnel=card("fx-info");
    funnel.append(h("h2",null,"Sales funnel"));
    const max=Math.max(1,...(d.stages||[]).map(s=>s.count));
    for(const s of d.stages||[]){
      const progress=h("progress");progress.max=max;progress.value=s.count;
      progress.setAttribute("aria-label",label(s.stage));
      funnel.append(row(h("span",null,label(s.stage)),progress,h("b",null,num(s.count)+" · "+money(s.value))));
    }
    if(!d.stages?.length)funnel.append(h("p",null,"No deals yet."));
    body.append(add(h("div","fx-charts"),info,funnel),
      table("Revenue by lead source",["Source","Leads","Converted","Won deals","Revenue","Open pipeline"],(d.bySource||[]).map(s=>[label(s.label),num(s.leads),percent(s.convRate),num(s.won),money(s.wonValue),money(s.pipeline)])),
      table("Team performance",["Person","Leads","Won deals","Revenue","Open deals","Open pipeline"],(d.byOwner||[]).map(s=>[s.label,num(s.leads),num(s.won),money(s.wonValue),num(s.open),money(s.pipeline)])));
    const notes=card("fx-notes");
    notes.append(h("p",null,"Dates use UTC. Qualified leads include conversions. Growth compares revenue in the last two complete months. Meta ROI uses lead ad sales less spend, divided by spend."),ads);
    body.append(notes);
    try{
      const a=await api("GET","/api/crm/ads"+query);
      if(id!==revision)return;
      roi.textContent=percent(a.roi);
      if(a.connected){
        ads.textContent=a.multiple?"Spend shows the first Meta account. ROI requires a single account.":a.roi==null?"ROI needs spend and matching currencies.":"";
        notes.before(table("Meta ads vs CRM revenue",["Ad spend","Lead ad leads","Cost per lead","Won deals","Revenue","ROAS"],
          [[a.adCurrency+" "+num(a.spend),num(a.leads),a.leads?num(a.cpl):"N/A",num(a.won),money(a.revenue),a.roi==null?"N/A":a.roas.toFixed(2)+"x"]]));
      }else ads.textContent=a.unavailable?"ROI needs whole-company access, all offerings and a limited date range.":"Meta spend unavailable. Check Connected accounts.";
    }catch{roi.textContent="N/A";ads.textContent="Could not load Meta spend."}
  }
  run();
}
function formatDays(v){return v==null?"N/A":v.toFixed(1)+" days"}
