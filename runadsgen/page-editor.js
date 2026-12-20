// Keep editable content separate from the campaign brief and from the published snapshot.
const types={name:"Full name",email:"Email",tel:"Phone",company:"Company",text:"Short text",textarea:"Long text",number:"Number",date:"Date",select:"Dropdown",radio:"Single choice",checkbox:"Checkbox"};
const blockTypes={text:"Text",list:"List",faq:"FAQ",image:"Image"};
const unique=new Set(["name","email","tel","company"]);
const field=kind=>({
  kind,key:"q"+crypto.randomUUID().replaceAll("-",""),label:types[kind],placeholder:"",
  required:kind==="email",options:["select","radio"].includes(kind)?"Option A\nOption B":""
});
function defaults(x,company){
  const {brief:b}=x.state;
  const website=x.company?.website||b.url||"";
  return {
    company:x.company?.name||company||"",site:website&&!/^https?:/.test(website)?"https://"+website:website,
    logo:"",photo:"",alt:"",color:"forest",font:"modern",layout:"right",kicker:b.name||"",
    headline:b.title||b.name||"Let’s talk about your project",
    intro:b.text||"Tell us what you need. We’ll help you decide which option fits your goals.",
    benefits:"Recommendations based on your needs\nClear next steps and answers to your questions",
    quote:"",attribution:"",blocks:[],formTitle:"Talk to our team",
    hint:"Where should we send your reply?",fields:[field("name"),field("email")],
    button:"Send my request",notice:"We’ll use these details to respond to your request.",privacy:"",
    thanks:"Thank you. We’ve received your request.",next:"Our team will review your details and get in touch.",
    action:"",actionURL:"",whatsapp:""
  };
}

async function resizeUpload(file,logo){
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>12*1024*1024)
    throw Error("Choose a JPG, PNG or WebP image up to 12 MB.");
  const photo=await createImageBitmap(file);
  try{
    const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
    let scale=Math.min(1,(logo?520:1440)/Math.max(photo.width,photo.height));
    for(let i=0;i<8;i++){
      canvas.width=Math.max(1,Math.round(photo.width*scale));
      canvas.height=Math.max(1,Math.round(photo.height*scale));
      if(!logo){ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height)}
      ctx.drawImage(photo,0,0,canvas.width,canvas.height);
      const data=logo?canvas.toDataURL("image/png"):canvas.toDataURL("image/jpeg",.84);
      if(data.length<=(logo?90000:205000))return data;
      scale*=.78;
    }
    throw Error("Please choose a smaller image.");
  }finally{photo.close()}
}

export function pageBuilder(x){
  const {api,$,add,row,btn,chooser,go,state,copyBox,trackedLink,link,lock,flush,save}=x;
  const root=$("section","lp-maker");
  const url="/api/rag/page?id="+encodeURIComponent(x.project);
  const top=$("div","lp-top"),section=$("div","lp-fields"),side=$("div","lp-editor");
  const preview=$("div","lp-preview"),actions=$("div","lp-actions"),notice=$("p","lp-notice");
  const frame=$("iframe","lp-frame");
  const dialog=$("dialog","lp-enlarge"),large=$("iframe","lp-expanded");
  large.title="Full page preview";large.setAttribute("sandbox","");
  add(dialog,row(btn("Close preview","",()=>dialog.close())),large);
  dialog.onclose=()=>large.removeAttribute("srcdoc");
  frame.title="Campaign page preview";frame.setAttribute("sandbox","");
  const saveStatus=$("span","rg-mut","Loading page…"), liveStatus=$("span","rg-chip");
  saveStatus.setAttribute("role","status");notice.setAttribute("role","alert");
  const tabs=$("nav","lp-tabs"),stage=$("div","lp-stage"),mode=$("div","lp-mode");
  let data,p,current="Page",thanks=false,mobile=false,dirty=false,saving=false,waiting=false;
  let previewTimer,saveTimer,sequence=0;
  const error=msg=>{notice.textContent=msg;notice.hidden=!msg};
  const beforeLeave=()=>{
    if(waiting||saving){error("Please wait for the page to finish saving.");return false}
    return !dirty||confirm("This page has unsaved changes. Discard them?");
  };
  function drawStatus(){
    liveStatus.className="rg-chip "+(data.live?"ok":"open");
    liveStatus.textContent=data.live?(data.edited||dirty?"Live · draft changes":"Live"):"Draft";
  }
  async function showPreview(){
    const request=++sequence;
    try{
      const res=await api("POST",url,{op:"preview",page:p,thanks});
      if(request===sequence&&root.isConnected){frame.srcdoc=res.html;frame.removeAttribute("aria-busy")}
    }catch(e){if(request===sequence)error(e.message)}
  }
  function change(){
    dirty=true;error("");drawStatus();saveStatus.textContent="Unsaved changes";
    sequence++;clearTimeout(previewTimer);clearTimeout(saveTimer);
    frame.setAttribute("aria-busy","true");
    previewTimer=setTimeout(showPreview,450);
    saveTimer=setTimeout(()=>{if(root.isConnected&&dirty&&!waiting&&!saving)write("draft")},1600);
  }
  function syncCampaign(use=false){
    const prior=state.landing;
    if(data.id)state.landing={id:data.id,live:data.live};
    if(use){
      state.tracking.destination="landing";
      state.tracking.source||="meta";state.tracking.medium||="paid-social";state.tracking.content||="variant-a";
      x.invalidateLinks();
    }
    if(use||prior?.id!==state.landing?.id||prior?.live!==state.landing?.live)save();
  }
  async function write(op){
    if(!root.isConnected)return;
    if(saving||waiting){error("Finish saving before publishing. Please retry in a moment.");return}
    const publish=op==="publish",pause=op==="pause";
    if(publish&&!confirm(data.live?"Publish these changes at the current public link?":"Make this page public and use it as the campaign destination?"))return;
    if(pause&&!confirm("Take this page offline? Any ads using its URL will stop reaching the form."))return;
    clearTimeout(saveTimer);saving=true;lock(true);error("");
    const snapshot=JSON.stringify(p);
    saveStatus.textContent=publish?"Publishing…":pause?"Taking offline…":"Saving draft…";
    if(op!=="draft")section.inert=true;
    try{
      if(publish&&!await flush())throw Error("Save the campaign first, then publish.");
      const out=await api("POST",url,{op,revision:data.revision,page:pause?undefined:p});
      if(!root.isConnected)return;
      Object.assign(data,out);
      dirty=pause?dirty:snapshot!==JSON.stringify(p);
      syncCampaign(publish);
      if(pause)x.invalidateLinks();
      saveStatus.textContent=dirty?"Unsaved changes":publish?"Page published":pause?"Page offline":"Draft saved";
      drawStatus();drawActions();
      if(publish||pause)await flush();
      if(dirty)saveTimer=setTimeout(()=>write("draft"),1600);
    }catch(e){
      saveStatus.textContent=dirty?"Unsaved changes":"Action failed";
      error(e.message);notice.scrollIntoView({block:"nearest"});
    }finally{section.inert=false;saving=false;lock(false)}
  }
  function drawActions(){
    actions.replaceChildren();
    const group=row(btn("Save draft","",()=>write("draft")));
    if(data.canPublish){
      add(group,btn(data.live?"Publish changes":"Publish page","pri",()=>write("publish")));
      if(data.live)add(group,btn("Unpublish","warn",()=>write("pause")));
    }else add(group,btn("Set up CRM to publish","pri",()=>go("setup","sources")));
    add(actions,group);
    if(!data.live)return;
    const publicURL=location.origin+"/p/"+data.id;
    const campaignURL=trackedLink({...state.tracking,destination:"landing"})||publicURL;
    const embedURL=publicURL+"?utm_source=company-website&amp;utm_medium=referral&amp;utm_content=embedded-page";
    const details=$("details","lp-share");
    add(details,$("summary",null,"Share or embed on your website"),copyBox("Public link",publicURL),
      copyBox("Embed code",'<iframe title="Contact us" loading="lazy" src="'+embedURL+'" style="width:100%;height:960px;border:0"></iframe>'),
      $("p","rg-mut","Paste the embed code into your site’s HTML block. For ads, use the campaign link with source and creative labels."));
    add(actions,row(link(campaignURL,"Open live page ↗"),btn("Tracking links","",()=>go("setup","links")),
      btn("Use in Run ads","",()=>{syncCampaign(true);go("launch","paid",true)}),
      btn("Use in Publish to all","",()=>{syncCampaign(true);go("launch","post",true)})),
      copyBox("Tracked campaign link",campaignURL),details);
  }
  function text(obj,key,title,hint="",multi=false,limit=600){
    const node=$(multi?"textarea":"input","rg-in");
    if(multi)node.rows=3;
    node.maxLength=limit;
    node.placeholder=hint;node.value=obj[key]||"";
    node.oninput=()=>{obj[key]=node.value;change()};
    return x.field(title,node);
  }
  function choice(key,title,opts){
    return x.field(title,chooser(opts,p[key],v=>{p[key]=v;change()},title));
  }
  function upload(obj,key,title){
    const wrap=$("div","lp-upload"),input=$("input");
    input.type="file";input.accept="image/png,image/jpeg,image/webp";
    input.setAttribute("aria-label",title);
    const label=$("label");
    add(label,$("span","rg-lab",title),input);
    if(obj[key]){
      const img=$("img");img.src=obj[key];img.alt=title;
      add(wrap,img,btn("Remove image","",()=>{obj[key]="";change();drawEditor()}));
    }
    input.onchange=async()=>{
      if(!input.files[0])return;
      waiting=true;lock(true);input.disabled=true;
      try{
        const image=await resizeUpload(input.files[0],key==="logo");
        const total=(p.photo||"").length+(p.logo||"").length+p.blocks.reduce((n,b)=>n+(b.image||"").length,0);
        if(total-(obj[key]||"").length+image.length>680000)throw Error("This page is at its image limit. Remove a photo or choose a smaller file.");
        obj[key]=image;change();drawEditor();
      }catch(e){error(e.message)}finally{waiting=false;lock(false);input.disabled=false;input.value=""}
    };
    return add(wrap,label);
  }
  function moveControls(list,i,label){
    const controls=$("div","lp-order");
    const move=offset=>{const at=i+offset;[list[i],list[at]]=[list[at],list[i]];change();drawEditor()};
    const up=btn("↑","",()=>move(-1)),down=btn("↓","",()=>move(1));
    up.disabled=i===0;down.disabled=i===list.length-1;
    up.setAttribute("aria-label","Move "+label+" up");down.setAttribute("aria-label","Move "+label+" down");
    add(controls,up,down,btn("Remove","",()=>{list.splice(i,1);change();drawEditor()}));
    return controls;
  }
  function appendMenu(list,opts,title,create){
    const pick=chooser(opts,opts[0][0],()=>{},title+" type");
    const addButton=btn("Add "+title,"",()=>{
      list.push(create(pick.value));change();drawEditor();
      const last=section.querySelector(".lp-item:last-of-type");
      if(last)last.querySelector("input:not([type=file])")?.focus();
    });
    add(section,add($("div","lp-add"),pick,addButton));
  }
  function drawEditor(){
    tabs.replaceChildren();section.replaceChildren();
    for(const title of ["Page","Sections","Form","Thank you"]){
      const b=btn(title,current===title?"selected":"",()=>{
        current=title;thanks=title==="Thank you";drawEditor();drawMode();showPreview();
      });
      b.setAttribute("aria-pressed",String(current===title));add(tabs,b);
    }
    if(current==="Page"){
      add(section,$("h3",null,"Company & style"),text(p,"company","Company name","",false,100),
        text(p,"site","Company website","https://example.com",false,1000),
        upload(p,"logo","Company logo · optional"),
        choice("color","Brand color",[["forest","Forest green"],["blue","Cobalt blue"],["ink","Midnight"],["plum","Plum"],["clay","Terracotta"],["berry","Berry"]]),
        choice("layout","Layout",[["right","Form on right"],["left","Form on left"],["center","Centered"]]),
        choice("font","Headings",[["modern","Modern"],["editorial","Editorial"]]),
        $("h3",null,"The offer"),
        text(p,"kicker","Short label","Service or promotion",false,80),
        text(p,"headline","Headline","One clear customer benefit",true,150),
        text(p,"intro","Introduction","What will visitors receive?",true),
        text(p,"benefits","Benefits · one per line","Two or three clear benefits",true),
        upload(p,"photo","Offer image · optional"),
        p.photo&&text(p,"alt","Image description","Describe what’s shown"),
        text(p,"quote","Testimonial · optional","Use a real quote with permission",true),
        text(p,"attribution","Testimonial source","Customer name and role",false,125));
    }else if(current==="Sections"){
      add(section,$("h3",null,"Additional page content"),$("p","rg-mut","Add text, images, lists or FAQs below the main offer. Use the arrows to reorder sections."));
      p.blocks.forEach((b,i)=>{
        const box=$("section","lp-item");
        add(box,add($("div","lp-line"),$("b",null,(i+1)+". "+blockTypes[b.kind]),moveControls(p.blocks,i,"section "+(i+1))),
          text(b,"title",b.kind==="faq"?"Question":"Section heading","",false,140));
        if(b.kind==="image")add(box,upload(b,"image","Section image"),text(b,"alt","Image description"));
        add(box,text(b,"body",({image:"Caption · optional",list:"Items · one per line",faq:"Answer"})[b.kind]||"Body text","",true,1500));add(section,box);
      });
      if(p.blocks.length<10)appendMenu(p.blocks,Object.entries(blockTypes),"section",kind=>({kind,title:"",body:""}));
    }else if(current==="Form"){
      add(section,$("h3",null,"Lead form"),text(p,"formTitle","Form heading","",false,100),text(p,"hint","Short instruction","",false,240),
        $("p","rg-mut","Keep it short. Require an email or phone number and ask only what your team will use."));
      p.fields.forEach((f,i)=>{
        const box=$("section","lp-item"),check=$("input");check.type="checkbox";check.checked=f.required;
        check.onchange=()=>{f.required=check.checked;change()};
        add(box,add($("div","lp-line"),$("b",null,(i+1)+". "+types[f.kind]),moveControls(p.fields,i,"field "+(i+1))),
          text(f,"label","Field label","Question",false,160));
        if(!["checkbox","radio","date"].includes(f.kind))add(box,text(f,"placeholder","Placeholder","Example answer",false,120));
        if(["select","radio"].includes(f.kind))add(box,text(f,"options","Choices · one per line","",true,2000));
        add(box,add($("label","rg-chk"),check,$("span",null,"Required")));
        add(section,box);
      });
      if(p.fields.length<14)appendMenu(p.fields,Object.entries(types).filter(([k])=>!unique.has(k)||!p.fields.some(f=>f.kind===k)),"field",field);
      add(section,text(p,"button","Submit button","Request a quote",false,70),
        text(p,"notice","Privacy note","Tell visitors how you’ll use their information.",true),
        text(p,"privacy","Privacy policy link · optional","https://…",false,1000));
    }else{
      add(section,$("h3",null,"After successful submission"),
        text(p,"thanks","Thank-you heading","",true,140),
        text(p,"next","What happens next?","How and when will you follow up?",true),
        text(p,"action","Next-step button · optional","Book a meeting or get the guide",false,70),
        text(p,"actionURL","Next-step link","https://…",false,1000),
        text(p,"whatsapp","WhatsApp · optional","Country code and digits only",false,15),
        $("p","rg-mut","The confirmation opens after a successful CRM save. Your website and logo carry over automatically."));
    }
  }
  function drawMode(){
    mode.replaceChildren();
    const toggle=btn(mobile?"Full width":"Phone preview","",()=>{mobile=!mobile;frame.classList.toggle("phone",mobile);drawMode()});
    const which=chooser([["page","Landing page"],["thanks","Thank-you page"]],thanks?"thanks":"page",v=>{
      thanks=v==="thanks";showPreview();
    },"Preview screen");
    const enlarge=btn("Full screen","",async()=>{
      clearTimeout(previewTimer);
      enlarge.disabled=true;
      await showPreview();
      if(root.isConnected&&frame.srcdoc){
        large.srcdoc=frame.srcdoc;large.classList.toggle("phone",mobile);dialog.showModal();
      }
      enlarge.disabled=false;
    });
    add(mode,which,toggle,enlarge);
  }
  async function start(){
    try{
      data=await api("GET",url);
      if(!root.isConnected)return;
      p=data.page||defaults(x,data.company);
      p.blocks||=[];p.fields||=[];
      syncCampaign();
      saveStatus.textContent=data.page?"Draft saved":"Based on campaign brief";
      x.guard(beforeLeave,()=>dirty||waiting||saving);
      drawEditor();drawMode();drawActions();drawStatus();showPreview();
    }catch(e){
      error(e.message);
      saveStatus.textContent="Editor unavailable";
      add(actions,row(btn("Retry","",start),btn("Open lead sources","",()=>go("setup","sources"))));
    }
  }
  add(top,$("h3",null,"Landing page"),liveStatus,saveStatus);
  add(side,tabs,section);
  add(preview,mode,frame,$("small","rg-mut","Preview only. Links and submissions are disabled here."));
  add(stage,side,preview);
  add(root,top,notice,actions,stage,dialog);error("");start();
  return root;
}
