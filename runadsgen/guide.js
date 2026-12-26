// Human checks cover steps only the platform owner can verify.
const urls={
  business:["Meta Business Suite","https://business.facebook.com/"],
  ads:["Meta Ads Manager","https://adsmanager.facebook.com/adsmanager/manage"],
  pixel:["Events Manager","https://business.facebook.com/events_manager2/"],
  metaHelp:["Meta Help","https://www.facebook.com/business/help"],
  wa:["WhatsApp Business","https://business.whatsapp.com/"],
  waLink:["Link a Page","https://www.facebook.com/business/help/1583303048513172"],
  waAds:["WhatsApp ads","https://business.whatsapp.com/products/create-ads-that-click-to-whatsapp"],
  apps:["Meta apps","https://developers.facebook.com/apps/"],
  gtm:["Tag Manager","https://tagmanager.google.com/"],
  ga:["Google Analytics","https://analytics.google.com/"],
  events:["Key event guide","https://support.google.com/analytics/answer/12844695"],
  linkedin:["Campaign Manager","https://www.linkedin.com/campaignmanager/"],
  insight:["Insight Tag help","https://www.linkedin.com/help/lms/answer/a415868"],
  leadgen:["LinkedIn forms","https://www.linkedin.com/help/lms/answer/79634"],
  lib:["Meta Ad Library","https://www.facebook.com/ads/library/"],
  google:["Google Ads","https://ads.google.com/"],
  tiktok:["TikTok Ads","https://ads.tiktok.com/"],
  design:["Canva","https://www.canva.com/"]
};
function steps({state,channels}){
  const active=channels(),dest=state.tracking.destination;
  const meta=active.includes("meta")||!active.length,web=dest==="website",wa=dest==="whatsapp",hosted=dest==="landing";
  return [
    ["access","Confirm ownership and billing",[
      "Choose the current company. Check the profile, Page and handle under Accounts & plan. Use Connect for any missing account and approve only the assets you manage.",
      "For Meta, open Business settings → Accounts. Add the Facebook Page and professional Instagram profile, then select the ad account. Check your role, currency, time zone and payment method in Billing.",
      "Run Check access. Treat missing permissions as a setup issue. Ask the business owner for access and reconnect the affected account."
    ],"The correct accounts appear and the intended person can manage ads.",["business","ads","metaHelp"],["Check access","setup","test"]],
    ["crm","Set up lead collection",[
      "Open Lead sources. Create a CRM workspace if prompted. Confirm the team has access to leads, assign a responder and agree who covers missed replies.",
      "Use Landing page to publish your offer and form with automatic CRM delivery. If using a form on your own site, send its fields to the company webhook in Lead sources.",
      "For Meta lead forms, connect the correct shared Pages under Lead sources, subscribe to lead notifications and use Sync to import existing submissions."
    ],"A new test contact appears once with an owner, source and campaign.",[],["Lead sources","setup","sources"]],
    hosted&&["hosted","Build your landing page and form",[
      "Open Landing page. Review the company website, upload a logo and offer photo if you have them, and match the headline to the ad. Add a real testimonial only with permission.",
      "Use Sections to add details or FAQs. In Form, require email or phone and add a single qualification question. In Thank you, explain when you will reply and optionally link to booking, WhatsApp or a download.",
      "Preview on phone and full width. Save your draft, then publish. Use Tracking links to test the public page with a fresh email. Check that the confirmation opens and the answers appear in Campaign leads."
    ],"You have a live campaign link and a successful test in CRM.",[],["Edit landing page","setup","landing"]],
    wa&&["wa","Connect WhatsApp and test a chat",[
      "Use the business number customers should reach. Complete its business profile, hours, greeting and away message. Link it to the correct Facebook Page.",
      "For chat inside Ficx, open the Meta app for that business. In WhatsApp API setup find the Phone number ID. Have an administrator create a system user token with access to the number.",
      "Open WhatsApp below. Enter the ID and token only in the connection form and select Connect number. Copy the callback address and verification value to the app’s webhook settings. Verify and subscribe to messages.",
      "Use Tracking links to make an opening message. From another phone send it with the campaign tag intact, then reply from Chats."
    ],"The business number appears in Lead sources, and the test message and reply appear in Chats.",["wa","waLink","apps"],["Connect WhatsApp","setup","whatsapp"]],
    web&&["page","Prepare a mobile landing page",[
      "Match the ad’s offer and headline. Ask only for the details needed to follow up, plus one question that identifies a likely customer.",
      "Explain how the contact information will be used. After a successful submission, redirect to a separate confirmation address with the next step and expected response time.",
      "Submit from a phone. Verify the form reaches CRM and an invalid submission does not show the confirmation page."
    ],"Only successful submissions reach the thank-you page.",[],["Make a test link","setup","links"]],
    web&&["analytics","Measure one successful submission",[
      "In Google Tag Manager, create a Web container for the domain. Give the installation snippets to your developer and check the container in Preview.",
      "In Google Analytics, create or select the company’s GA4 property and Web stream. Add its measurement ID to a Google tag in the container. Test across the site and publish with the required consent settings.",
      "In Analytics Admin → Events, create generate_lead from page_view filtered to the confirmation URL. Mark it as a key event. Use one tracking method and check for duplicates."
    ],"Realtime shows a visit and one generate_lead for a successful test.",["gtm","ga","events"]],
    web&&meta&&["pixel","Verify the Meta conversion",[
      "In Events Manager, choose the correct web dataset or connect a new one. Follow its current installation instructions in Tag Manager. Check the ad account can use the dataset.",
      "Configure the Lead event only on successful completion. Preview, test, then publish. In Test events open the tagged landing page and submit once.",
      "If no event arrives, check the published container, consent, blockers, the dataset and the exact confirmation path. If adding server events later, deduplicate them with browser events."
    ],"Test events shows the page view and a single Lead after one submission.",["pixel","metaHelp"]],
    active.includes("linkedin")&&["linkedin","Verify LinkedIn lead capture",[
      "In Campaign Manager, check the company Page, billing and currency. For a website campaign, install the Insight Tag in Tag Manager with the Partner ID, then create and test a confirmation-page conversion.",
      "For native lead generation, open Assets → Lead Gen Forms. Add a few work details, one qualification question, a privacy link and a useful next step. Preview and submit.",
      "Download test leads and import the CSV in CRM leads. Check the campaign tag before importing."
    ],"The correct account receives the conversion or test form.",["linkedin","insight","leadgen"],["CRM leads","leads","leads"]],
    ["labels","Test the whole path",[
      "Create a tracking link for each variation. Keep the campaign tag stable. Give each creative its own short content label.",
      "Test the actual link on a phone with a fresh contact. For a website, check that the form forwards attribution. For WhatsApp, send the opening message. For a native form, sync or import the test.",
      "Check the source, campaign and status under Follow up. If a contact was already known, check their existing record. Remove test data from reporting before launch."
    ],"You can identify the campaign and respond to the test lead.",[],["Tracking links","setup","links"]],
    ["creative","Prepare the first test",[
      "Use Research & script for examples or Similar ads to build on a winner. Try a short video, a single image or a checklist. Start with one clear benefit and action.",
      "Check claims, prices, dates, rights and any special category requirements. Preview the first line and vertical video on a phone.",
      "Change one variable between versions. Use a small initial budget that fits the account minimum. Avoid splitting it across too many audiences."
    ],"The offer, call to action, destination and approved budget agree.",["lib","design"],["Create ads","create","ideas"]],
    ["review","Review delivery and follow up",[
      "Check the audience, currency, daily amount, duration and destination. Use Run ads to create a paused Meta image campaign. Review it before confirming spend. Other ad formats has the native launch steps.",
      "Each working day, check for rejections or no delivery. Reply promptly, ideally within 15 minutes during working hours. Ask about fit, decision authority and need, then record qualification and book the next step.",
      "Every week, compare the same dates and channel in Track results. Check spend, link clicks, matched leads, qualification and cost per booked outcome. Record one change to test next week."
    ],"The assigned person can see delivery, answer leads and review cost per outcome.",[],["Launch options","launch","paid"]]
  ].filter(Boolean);
}
function references(x,keys){
  return keys.map(key=>x.link(urls[key][1],urls[key][0]));
}
// Available explicitly after an unsuccessful analysis. Uses only the brief.
export function starterPlan(b,destination){
  const goal=({leads:"leads",sales:"purchases",traffic:"website visits",awareness:"people reached",followers:"new followers",installs:"app installs"})[b.goal]||"results";
  const target=({whatsapp:"the tagged WhatsApp chat",form:"the hosted form",landing:"the Ficx landing page"})[destination]||b.url||"your destination";
  const cents=Math.floor(Math.min(b.budget,b.cap)*100),n=b.channels.length;
  const split={},dailyBudget={};
  b.channels.forEach((id,i)=>{
    const share=Math.floor(cents/n)+(i<cents%n?1:0);
    split[id]=share/100;
    dailyBudget[id]=Math.floor(share/30)/100;
  });
  const week=(number,title,items)=>({week:number,title,steps:items.map(([title,how],i)=>({id:"starter-"+i,title,how}))});
  return {
    summary:"Starter plan for "+b.name+". This template uses your brief without AI analysis or live account data. Track "+goal+" and review the "+b.currency+" "+cents/100+" monthly limit before launch.",
    audience:{primary:[b.audience,b.countries].filter(Boolean).join(" · ")||"Confirm your audience before launch."},
    monthlyBudget:cents/100,split,dailyBudget,
    channels:b.channels.map(id=>({id,why:n>1?"Equal test allocation. Check the platform minimum first.":"Selected in your brief."})),
    weeks:[
      week(1,"Test the customer journey",[
        ["Verify access","In Set up, check the accounts for "+b.channels.join(", ")+". Confirm the currency is "+b.currency+"."],
        ["Check the destination","Open "+target+" on a phone. Verify tracking and confirm a test result is recorded once before any spend."],
        ["Prepare two ads","Start with "+(b.title||b.name)+". Keep the offer and audience fixed. Change just the opening line in the second version."]
      ]),
      week(2,"Measure the first test",[
        ["Review before launch","Check the link, duration and total cost. Only start a test after separate approval and a successful tracking check."],
        ["Log the first week","In Track results, enter spend, clicks and "+goal+" by channel for the same dates."],
        ["Check cost per result",b.target?"Compare actual cost per result with "+b.currency+" "+b.target+".":"Set a target from your observed cost per result and what each result is worth."]
      ]),
      week(3,"Improve one variable",[
        ["Verify results","Compare reported "+goal+" with your own records. Investigate discrepancies before changing spend."],
        ["Review each version","Compare cost and result quality. If the sample is too small, keep collecting data."],
        ["Test one change","Try a new opening line if clicks are low. If clicks produce no results, check the destination first."]
      ]),
      week(4,"Decide what to keep",[
        ["Reconcile spend","Add up costs across all selected channels and check the remaining monthly limit."],
        ["Review quality","Compare "+goal+" and cost per result across the same dates. Flag any tracking gaps."],
        ["Plan the next test","Keep the strongest verified version. Choose one change for the next cycle and review the budget before any new launch."]
      ])
    ]
  };
}
export function setupGuide(x){
  const {state,card,$,add,row,btn,go,save,render}=x;
  const list=steps(x),done=id=>state.done["setup:"+id];
  const count=list.filter(([id])=>done(id)).length;
  const c=card("Setup guide · "+count+" of "+list.length+" checked","Start with a Ficx landing page or choose another destination in Tracking links. Check off each step after testing it.");
  add(c,row(btn(state.landing?.live?"Edit landing page":"Build a landing page","pri",()=>go("setup","landing")),btn("Choose destination","",()=>go("setup","links"))));
  const progress=$("progress");progress.max=list.length;progress.value=count;add(c,progress);
  for(const [i,[id,title,instructions,check,refs,action]] of list.entries()){
    const d=$("details","rg-detail");d.open=list.find(([k])=>!done(k))?.[0]===id;
    const li=$("ol");for(const instruction of instructions)add(li,$("li",null,instruction));
    const verify=btn(done(id)?"Undo check":"I verified this",done(id)?"":"pri",()=>{
      if(done(id))delete state.done["setup:"+id];else state.done["setup:"+id]=new Date().toISOString();
      save();render();
    });
    add(d,$("summary",null,(done(id)?"✓ ":i+1+". ")+title),li,$("p","rg-check",check),
      row(...references(x,refs),action&&btn(action[0],"",()=>go(action[1],action[2])),verify));
    add(c,d);
  }
  return c;
}
export function checklist(x){
  const left=steps(x).filter(([id])=>id!=="review"&&!x.state.done["setup:"+id]);
  return left.length?x.row(x.btn(left.length+" open setup checks · review before spending","warn",()=>x.go("setup"))):null;
}
export function launchHelp(x){
  const {card,$,add,row,btn,go}=x;
  const c=card("Launch with the provider","Ficx runs Meta traffic and awareness image ads directly. Use these steps for native lead, messaging, video and other paid campaigns. Return here to link the Meta campaign or record weekly totals.");
  for(const [title,steps,keys] of [
    ["Meta · lead forms, video or WhatsApp",[
      "Select the ad account in Ads Manager. Choose Create → Leads and review the special category options. Name the campaign with your tracking tag.",
      "At ad set level choose the intended destination. Select the linked number for WhatsApp, a tested dataset and Lead event for website conversions, or a reviewed instant form.",
      "Choose location and audience, check placements, set a daily amount and review the schedule. At ad level choose the Page and Instagram identity, upload media and add copy. Preview the form or message prompts.",
      "Review and publish only when approved. Check delivery and any rejection reason. Select the campaign under Track results."
    ],["ads","waAds","metaHelp"]],
    ["LinkedIn · lead generation",[
      "Open Campaign Manager. Select the company account, group and Lead generation objective. Prepare and test the form under Assets.",
      "Choose location, job roles and company size. Check audience estimates. Add a document or single image, attach the form and review budget and schedule before approving.",
      "Check delivery and download leads regularly. Import them in CRM leads with this campaign’s tag. Record spend and results in Weekly review."
    ],["linkedin","leadgen"]],
    ["Google Ads or TikTok",[
      "Select the correct advertiser account. Create a campaign for the intended objective and verify conversion reporting before setting the budget.",
      "Choose the audience or search terms, add approved creative and the tagged link, then check schedule and placements. Review and publish on the platform.",
      "Test a lead and verify its source. Copy the same reporting period into Weekly review."
    ],["google","tiktok"]]
  ]){
    const d=$("details","rg-detail"),ol=$("ol");for(const step of steps)add(ol,$("li",null,step));
    add(c,add(d,$("summary",null,title),ol,row(...references(x,keys))));
  }
  return add(c,row(btn("Link Meta campaign","pri",()=>go("track")),btn("Weekly review","",()=>go("track","score"))));
}

export function linksPanel({state,save,render,trackedLink,card,chooser,inp,field,$,add,btn,row,copyBox,go,api,problem,link}){
  const t=state.tracking,c=card("Where should a click go?","Use a unique campaign tag across your ads, CRM and website. Keep it unchanged once links are shared.");
  const refresh=()=>{save();render()};
  const dest=chooser([["landing","Ficx landing page"],["website","Your website"],["form","Ficx lead form"],["whatsapp","WhatsApp chat"]],t.destination,v=>{t.destination=v;refresh()},"Destination");
  const label=inp("tag","campaign-name","text",state);
  label.onchange=()=>{
    const value=label.value.trim().toLowerCase();
    if(!/^[a-z0-9_-]{1,80}$/.test(value)){label.value=state.tag;return problem("Use 1–80 letters, numbers, hyphens or underscores.")}
    if(state.tag!==value&&!confirm("Existing links will keep their old tag. Change this campaign tag?")){label.value=state.tag;return}
    state.tag=value;refresh();
  };
  add(c,add($("div","rg-grid"),field("Destination",dest),field("Campaign tag",label)));
  const g=$("div","rg-grid");
  if(t.destination==="whatsapp"){
    add(g,field("Business phone with country code",inp("phone","+…","tel",t)),field("Opening message",inp("greeting","Hi, I would like more information.","text",t)));
    add(c,$("p","rg-mut","Use the number connected in Lead sources. The customer must send the message with its campaign tag for automatic matching."),btn("Connect WhatsApp","",()=>go("setup","whatsapp")));
  }else{
    if(t.destination==="landing")add(c,btn(state.landing?.live?"Edit landing page":"Build and publish a landing page","",()=>go("setup","landing")));
    else if(t.destination==="form")add(c,btn("Use this company’s hosted form","",async()=>{
      try{const d=await api("GET","/api/crm/integrations");t.form=d.formUrl;refresh()}catch(e){problem(e.message)}
    }));
    else add(g,field("Landing page",inp("url","https://…")));
    add(g,field("Source",inp("source","meta","text",t)),field("Medium",inp("medium","paid-social","text",t)),field("Creative",inp("content","video-a","text",t)));
    if(t.destination==="website")add(c,$("p","rg-mut","Ask your developer to forward utm_source, utm_medium, utm_campaign, utm_content and offering_id with the form fields to your Lead sources webhook."));
  }
  const result=$("div");
  const show=()=>{const url=trackedLink();result.replaceChildren();
    if(url)add(result,copyBox("Campaign link",url),row(link(url,"Test destination"),btn("Fill Run ads","pri",()=>go("launch","paid",true)),btn("Fill Publish to all","",()=>go("launch","post",true))));
    else add(result,$("p","rg-mut",t.destination==="landing"&&!state.landing?.live?"Publish a landing page to create the tracked link.":"Complete the fields above. Website links must start with https://."))};
  g.addEventListener("change",show);add(c,g,result);show();return c;
}
