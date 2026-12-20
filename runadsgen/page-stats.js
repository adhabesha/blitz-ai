export function addPageStats(parent,x){
  const {$,add,btn,go,card,row,api,project,state}=x;
  if(!state.landing?.id)return;
  const c=card("Landing page","All-time page loads and successful submissions, including repeat visits and tests.");
  const metrics=$("div","rg-metrics");
  async function refresh(){
    metrics.textContent="Loading page results…";
    try{
      const d=await api("GET","/api/rag/page?stats=1&id="+encodeURIComponent(project));
      const {views=0,submissions=0,newLeads=0}=d.counts||{};
      metrics.replaceChildren();
      for(const [label,value] of [["Page views",views],["Submissions",submissions],["New contacts",newLeads],["Submission rate",views?(100*submissions/views).toFixed(1)+"%":"—"]]){
        add(metrics,add($("div"),$("span","rg-lab",label),$("strong",null,value)));
      }
    }catch(e){metrics.textContent=e.message}
  }
  add(c,metrics,row(btn("Edit page","",()=>go("setup","landing")),btn("Campaign leads","",()=>go("leads")),btn("Refresh page results","",refresh)));
  add(parent,c);refresh();
}
