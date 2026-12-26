import {h,add,icon} from "./ui.js";
import {workspaceBar} from "./workspace.js";

export function button(name,text,action,cls="fx-button"){
  const b=h("button",cls);
  b.type="button";
  if(name)b.append(icon(name,20));
  if(text)b.append(h("span",null,text));
  b.onclick=action;
  return b;
}

export function tool(name,title,action){
  const b=button(name,"",action,"fx-button fx-icon");
  b.title=title;b.setAttribute("aria-label",title);
  return b;
}

export function brand(){
  const a=h("a","fx-brand");
  a.href="/crm";
  for(const theme of ["light","dark"]){
    const mark=h("img");
    mark.src="/static/ficx-logo-on-"+theme+".svg";
    mark.alt="ficx";
    a.append(mark);
  }
  return a;
}

// Native modal focus trapping and Escape handling, presented as a sheet on phones.
export function popup(title,content){
  const dlg=h("dialog","fx-popup fx-glass");
  const close=tool("plus","Close",()=>dlg.close());
  close.classList.add("fx-close");
  dlg.append(add(h("div","fx-row"),h("h2",null,title),close),content);
  dlg.onclose=()=>dlg.remove();
  dlg.onclick=e=>{if(e.target===dlg){
    const r=dlg.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close();
  }};
  document.body.append(dlg);dlg.showModal();
  return dlg;
}

export function themeControl(){
  const b=tool("moon","Change appearance",()=>{
    const mode=document.documentElement.dataset.theme==="dark"?"light":"dark";
    document.documentElement.dataset.theme=mode;
    try{localStorage.setItem("bz-theme",mode)}catch{}
    update();
  });
  function update(){
    const dark=document.documentElement.dataset.theme==="dark";
    b.replaceChildren(icon(dark?"sun":"moon",20));
    b.title=dark?"Use light mode":"Use dark mode";
    document.querySelector('meta[name="theme-color"]').content=dark?"#0F1115":"#F2F5F7";
  }
  update();
  return b;
}

export function workspaceControl(ws,name){
  const b=button("building",ws?.active?.name||name,()=>{
    const host=h("div");
    workspaceBar(host,ws);
    popup("Workspace",host);
  },"fx-button fx-company");
  b.append(icon("down",16));b.title="Switch company or workspace";
  b.disabled=!ws;
  return b;
}

export function tabs(bar,active,go,enabled=()=>true){
  bar.setAttribute("aria-label","Main navigation");
  bar.replaceChildren();
  for(const [key,text,name] of [["home","Home","home"],["chats","Inbox","inbox"],["create","Create","plus"],["crm","Leads","users"],["menu","More","more"]]){
    if(!enabled(key))continue;
    const b=button(name,text,()=>go(key),"ma-tab");
    b.dataset.k=key;
    if(active===key)b.setAttribute("aria-current","page");
    bar.append(b);
  }
}

const symbols={Home:"home",Inbox:"inbox",Leads:"users",Agents:"sparkle",Content:"pen",Ads:"ads",Reports:"bars",Settings:"settings"};
export function desktopNav(host,sections,can,go){
  const groups=[];
  function expand(target){
    for(const {group,head} of groups){
      group.hidden=group!==target;
      head.setAttribute("aria-expanded",String(!group.hidden));
    }
  }
  for(const {t,items} of sections){
    const visible=items.filter(i=>can(i[2],"v"));
    if(!visible.length)continue;
    const head=button(symbols[t],t,null,"fx-nav");
    head.title=t;head.lastChild.className="tx";
    const group=h("div","fx-subnav");
    const home=t==="Home";
    if(home)head.onclick=()=>go(visible[0][0]);
    else {
      head.append(icon("down",16));
      head.onclick=()=>{
        if(document.body.classList.contains("rc"))document.getElementById("collapse").click();
        expand(group.hidden?group:null);
      };
    }
    for(const [k,l] of visible){
      const b=button(null,l,()=>go(k),"fx-nav");
      b.dataset.k=k;group.append(b);
    }
    host.append(head,group);
    groups.push({head,group,home});
  }
  expand(null);
  return k=>{
    const current=host.querySelector('[data-k="'+CSS.escape(k)+'"]');
    for(const {head,group,home} of groups){
      const on=group.contains(current);
      head.classList.toggle("on",on);
      for(const b of group.children)b.classList.toggle("on",b===current);
      if(on)expand(home?null:group);
    }
  };
}
