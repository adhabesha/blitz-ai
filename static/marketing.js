import {h,add,api,copy} from "./ui.js";

export async function marketing(view,nav,canWrite){
  const path="/api/crm/marketing",today=new Date().toISOString().slice(0,10);
  const field=(type,value,label)=>Object.assign(h("input"),{type,value,ariaLabel:label});
  const month=field("month",today.slice(0,7),"Calendar month"),date=field("date",today,"Draft date");
  const role=h("select"),brief=h("textarea"),hint=h("p","bz-mut"),run=h("button","bz-btn","Create draft");
  const panel=h("section","bz-card"),bar=h("div","crm-row"),list=h("div"),status=h("p","bz-mut");
  role.setAttribute("aria-label","Marketing role");
  Object.assign(brief,{rows:4,maxLength:4000,placeholder:"Describe the goal and include any facts or results the team should use."});
  brief.style.width="100%";
  add(bar,add(h("label",null,"Team role"),role),add(h("label",null,"Plan for"),date));
  add(panel,h("h3",null,"New brief"),bar,hint,add(h("label",null,"What should the team create?"),brief),run);
  panel.hidden=!canWrite;
  const refresh=h("button","bz-mini","Refresh");
  const calendar=add(h("section","calendar"),status,add(h("div","crm-row"),h("h3",null,"Shared calendar"),month,refresh),
    h("p","bz-mut","Dates are for planning. Review each draft before copying it into a tool. Nothing is sent automatically."),list);
  view.replaceChildren(add(h("div",canWrite?"studio":"studio readonly"),panel,calendar));
  let revision=0;
  async function load(){
    const id=++revision;
    list.textContent="Loading calendar…";
    try{
      const data=await api("GET",path+"?month="+encodeURIComponent(month.value));
      if(id!==revision)return;
      if(!role.length){
        for(const name of Object.keys(data.roles))role.add(new Option(name,name));
        role.onchange=()=>hint.textContent=data.roles[role.value];
        role.onchange();
      }
      list.replaceChildren();
      if(!data.items.length)list.textContent="No drafts this month.";
      let day;
      for(const item of data.items){
        if(day!==item.date)list.appendChild(h("h3",null,day=item.date));
        const card=h("section","bz-card"),actions=h("div","crm-row"),text=h("textarea");
        Object.assign(text,{value:item.draft,rows:6,ariaLabel:"Review draft"});
        text.style.width="100%";
        const reuse=h("button","bz-mini","Use as next brief");
        reuse.onclick=()=>{brief.value=text.value;brief.focus()};
        if(canWrite)actions.appendChild(reuse);
        for(const [label,key] of [["Publish","publish"],["Run Ads","runads"],["Post Booster","postbooster"]]){
          const button=h("button","bz-mini","Copy to "+label);
          button.onclick=()=>{
            if(!confirm("Approve this draft for copying? Paste it in "+label+" to continue."))return;
            copy(text.value);
            nav("an:"+key);
          };
          actions.appendChild(button);
        }
        add(card,h("b",null,item.role+" · Draft"),h("p","bz-mut",item.brief),text,actions);
        list.appendChild(card);
      }
    }catch(e){if(id===revision)list.textContent=e.message}
  }
  month.onchange=refresh.onclick=load;
  run.onclick=async()=>{
    if(!brief.value.trim()||!date.value||!role.value){status.textContent="Complete the brief, role and date first.";return}
    run.disabled=true;
    status.textContent="Writing draft…";
    const input={role:role.value,date:date.value,brief:brief.value};
    try{
      await api("POST",path,input);
      status.textContent="Draft saved. Edits below apply only to the copy you take into another tool.";
      month.value=input.date.slice(0,7);
      await load();
    }catch(e){status.textContent=e.message}
    finally{run.disabled=false}
  };
  await load();
}
