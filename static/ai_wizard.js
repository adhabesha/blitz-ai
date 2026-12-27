// Step-by-step setup for the AI auto-reply, opened from Chats.
window.aiWizard = async function (api) {
  const el = (tag, text, style) => { const n = document.createElement(tag); if (text) n.textContent = text; if (style) n.style.cssText = style; return n };
  const link = (text, href) => { const a = el("a", text + " ↗", "display:block;margin:8px 0;color:#4b8dff"); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a };
  const field = "width:100%;box-sizing:border-box;padding:10px;margin:8px 0;font:inherit";
  const box = el("dialog");
  box.className="fx-glass fx-popup setup-wizard";
  document.body.appendChild(box);
  box.onclose = () => box.remove();
  let st = {}, wa = {};
  try { st = await api("GET", "/api/crm/ai") } catch (x) { alert(x.message); box.remove(); return }
  try { wa = await api("GET", "/api/crm/whatsapp") } catch (x) {}
  const fields = {name:"Name", type:"Type (product or service)", url:"Offering URL", description:"Description", audience:"Audience", areas:"Areas served", priceNotes:"Price notes", keywords:"Keywords", questions:"Questions for this offering"};
  const profile = {name:"Company name", website:"Main website", country:"Country", timezone:"Time zone", languages:"Languages (comma separated)", branches:"Branches (comma separated)", contacts:"Contacts", brandVoice:"Brand voice"};
  const rules = {questions:"Questions", scoring:"Scoring rules", followUp:"Follow-up plan", templates:"Message templates"};
  const starters = {
    "Blank": {"offerings":[]},
    "IT services": {
      "offerings":[{"name":"IT support","type":"service","active":false}],
      "questions":"What systems do you use? How many users need support?",
      "scoring":"Prioritize urgent outages.",
      "followUp":"Check whether the issue is resolved.",
      "templates":"When would you like to discuss your support needs?"
    },
    "Real estate": {
      "offerings":[{"name":"Property viewings","type":"service","active":false}],
      "questions":"Are you buying or renting? Which areas and budget suit you?",
      "scoring":"Prioritize requests for viewings.",
      "followUp":"Ask for feedback after a viewing.",
      "templates":"What time would suit you for a viewing?"
    }
  };
  // Build a fresh allowlist for file imports and downloads. Never serialize API responses.
  function portable(x) {
    if (!x?.company || typeof x.company.name !== "string" || !Array.isArray(x.offerings))
      throw Error("Choose a setup file with a company name and an offerings list.");
    const pick = (src, keys) => Object.fromEntries(Object.keys(keys).map(k => {
      const v = src[k];
      if (["languages","branches"].includes(k)) {
        if (v == null) return [k, []];
        if (Array.isArray(v) && v.every(i => typeof i === "string")) return [k,v];
      } else if (v == null || typeof v === "string") return [k,v || ""];
      throw Error("Check the format of " + k);
    }));
    const company = pick(x.company, profile);
    const offerings = x.offerings.map(o => {
      if (typeof o?.name !== "string" || (o.active != null && typeof o.active !== "boolean")) throw Error("Check offering names and active flags.");
      return {...pick(o,fields), id:typeof o.id==="string"?o.id:"", active:o.active !== false};
    });
    for (const address of [company.website,...offerings.map(o=>o.url)]) {
      if (!address) continue;
      const u = new URL(address.includes("://") ? address : "https://" + address);
      if (!["http:","https:"].includes(u.protocol) || u.username || u.password || u.search || u.hash)
        throw Error("Use public URLs without passwords, query strings or fragments.");
    }
    return {company,offerings,...pick(x,{...rules,whatsapp:1,knowledge:1})};
  }
  const companyMode = !!st.companyId;
  const booking = st.booking || {};
  let setup = {...(st.setup || {}), company:{...st.setup?.company,name:st.name || "",website:st.website || ""}, offerings:st.setup?.offerings || []};
  let info = setup.knowledge ?? st.info ?? "", sites = "", step = st.setup?.step || 0;
  const post = body => api("POST","/api/crm/ai",{...body, companyId:st.companyId});
  const snapshot = () => portable({...setup,knowledge:info});
  const button = (label,fn) => { const b=el("button",label,"margin:4px;padding:8px"); b.onclick=fn; return b };
  function inputs(p,obj,labels,long=false) {
    for (const [key,label] of Object.entries(labels)) {
      const wrap=el("label",label,"display:block;margin-top:8px");
      const input=el(long || key==="description" ? "textarea":"input","",field);
      const list=["languages","branches"].includes(key);
      input.value=list ? (obj[key] || []).join(", ") : obj[key] || "";
      input.dir="auto";
      input.oninput=()=>obj[key]=list ? input.value.split(",").map(s=>s.trim()).filter(Boolean) : input.value;
      wrap.append(input); p.append(wrap);
    }
  }
  function companyPage(p) {
    p.append(el("p","Only enter public business details. Never include passwords or tokens. Saving updates " + st.name + "."));
    const file=el("input"); file.type="file"; file.accept=".json,application/json"; file.hidden=true;
    file.onchange=async()=>{
      try {
        const imported=portable(JSON.parse(await file.files[0].text()));
        if (!confirm("Load "+imported.company.name+" with "+imported.offerings.length+" offerings into this form? Saving will replace setup for "+st.name+".")) return;
        setup=imported; info=setup.knowledge; draw();
      } catch(e) { alert(e.message) } finally { file.value="" }
    };
    p.append(file,button("Import JSON",()=>file.click()),button("Export JSON",()=>{
      try {
        const a=el("a"); a.download="company.json";
        a.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot(),null,2)],{type:"application/json"}));
        a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      } catch(e) { alert(e.message) }
    }));
    p.append(el("p","Optional starting templates for offerings and follow-up. Edit the examples before activating them."));
    for(const [name,values] of Object.entries(starters)) p.append(button(name,()=>{
      if(!confirm("Replace offerings, questions, scoring, follow-up and messages in the form?")) return;
      setup=portable({...setup,...Object.fromEntries(Object.keys(rules).map(k=>[k,""])),...values});
      draw();
    }));
    inputs(p,setup.company,profile);
  }
  function offeringsPage(p) {
    const list=el("div");
    function editor(o,draft=false,open=false) {
      const row=el("details","","padding:10px 0;border-bottom:1px solid #8886");
      row.open=open;
      const title=el("summary",draft ? "Review website draft" : o.name || "New offering");
      row.append(title); inputs(row,o,fields);
      const active=el("input"); active.type="checkbox"; active.checked=o.active;
      active.onchange=()=>o.active=active.checked;
      const label=el("label"," Active "); label.prepend(active); row.append(label);
      if (draft) {
        row.append(button("Approve offering",()=>{setup.offerings.push(o); draw()}),button("Discard",()=>row.remove()));
      } else {
        row.oninput=()=>title.textContent=o.name || "New offering";
        row.append(button("Remove",()=>{if(confirm("Remove this offering?")) {setup.offerings.splice(setup.offerings.indexOf(o),1);row.remove()}}));
      }
      list.append(row);
      if(open) row.scrollIntoView();
    }
    const url=el("input","",field); url.placeholder="Public product or service URL"; url.value=setup.company.website;
    const note=el("p");
    const draft=button("Import from URL",async()=>{
      if(!url.value.trim()) return url.focus();
      draft.disabled=true; note.textContent="Reading the website…";
      try {
        const o=await post({draftURL:url.value.trim()});
        note.textContent="Check each detail. Only approved drafts are saved."; editor(o,true,true);
      } catch(e) {note.textContent=e.message} finally {draft.disabled=false}
    });
    p.append(url,draft,button("Add offering",()=>{
      const o={name:"",active:true}; setup.offerings.push(o); editor(o,false,true);
    }),note,list);
    setup.offerings.forEach(o=>editor(o));
  }
  function rulesPage(p) {
    p.append(el("p","Adjust points with fit=20 timeline=25 area=15 budget=15 decision=10 meeting=15. Hot starts at 70 and warm at 40. Follow-up notes and templates do not send automatically."));
    inputs(p,setup,rules,true);
    p.append(el("h3","WhatsApp appointments"),el("p","Enter one available start per line in UTC, like 2030-05-21 14:30. Hot leads can reply BOOK. Use approved templates without variables (name en_US) for opted-in customers. Leave a template blank to disable that series."));
    inputs(p,booking,{slots:"Available times (UTC)"},true);
    inputs(p,booking,{follow:"Follow-up template · days 0, 1, 3, 7, 14",reminder:"Reminder template · 24 hours, 2 hours and 15 minutes before"});
    p.append(button("Save appointment settings",async()=>{try{await post({booking});alert("Appointment settings saved.")}catch(x){alert(x.message)}}));
  }
  async function persist(index) {
    if(companyMode) {
      const saved=await post({setup:{...snapshot(),step:index}});
      if(saved?.offerings){
        setup.offerings=saved.offerings;
        box.onclose=()=>location.reload();
      }
    }
  }
  const copy = (label, value) => { const w = el("div"); w.append(el("b", label)); const i = el("input", "", field); i.readOnly = true; i.value = value || "(ask your admin)"; const b = el("button", "Copy"); b.onclick = () => { navigator.clipboard.writeText(i.value); b.textContent = "Copied" }; w.append(i, b); return w };

  const guide=(id,label)=>{
    const b=el("button",label);
    b.onclick=async()=>{
      try{await persist(step)}catch(e){alert(e.message);return}
      const {connectionWizard}=await import("./connections.js");
      connectionWizard(id,{api,refresh:async()=>{wa=await api("GET","/api/crm/whatsapp");draw()}});
    };
    return b;
  };
  const steps = [
    ["Company",companyPage],
    ["Products and services",offeringsPage],
    ["Connect Facebook and Instagram", p => {
      p.append(guide("facebook","Facebook setup"),guide("instagram","Instagram setup"),link("Connected accounts","/dashboard?tab=socialc"));
      p.append(el("p", "Skip this if your Pages already show under Lead sources. Otherwise open the menu, choose Lead sources, and follow the Facebook connection there."));
      p.append(el("p", "Until Meta approves the app, only people added as testers can be answered."));
    }],
    ["Connect WhatsApp", p => {
      p.append(guide("whatsapp","WhatsApp setup wizard"));
      if (companyMode) {
        setup.whatsapp ??= wa.numbers?.[0]?.display || "";
        inputs(p,setup,{whatsapp:"WhatsApp number (for reference)"});
        p.append(el("p","Connected numbers: " + (wa.numbers?.map(n=>n.display).join(", ") || "None shown")));
      }
      p.append(el("p", "1. Open your Meta app and add the WhatsApp product."), link("Meta apps", "https://developers.facebook.com/apps/"));
      p.append(el("p", "2. In WhatsApp > Configuration, paste these two values, save, then subscribe to \"messages\"."), copy("Callback URL", wa.webhookUrl), copy("Verify token", wa.verifyToken));
      p.append(el("p", "3. Create a system user token and plan its renewal. The temporary test token stops working after about a day."), link("Business settings", "https://business.facebook.com/settings/system-users"));
      p.append(el("p", "4. In Lead sources > WhatsApp, enter the Phone number ID and that token. A Meta test number only talks to numbers you have verified; use your own number for real customers."), link("Meta's WhatsApp guide", "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started"));
    }],
    ["Tell the AI about your business", p => {
      p.append(el("p", "Write what you sell, prices you want quoted, opening hours, websites and contact numbers. The AI answers only from this."));
      const t = el("textarea", "", field); t.rows = 9; t.value = info; t.dir = "auto";
      t.setAttribute("aria-label","Knowledge base");
      t.placeholder = "Example: We are ... in Dubai. We offer ... Contact ... Website ...";
      t.oninput = () => info = t.value;
      const u = el("textarea", "", field); u.rows = 3; u.value = sites; u.placeholder = "Your website addresses, one per line"; u.oninput = () => sites = u.value;
      const g = el("button", "Generate from website and socials"), note = el("p");
      g.onclick = async () => { g.disabled = true; note.textContent = "Reading your websites and Pages. This can take a minute..."; try { const r = await post({ generate: true, sites, info }); info = r.info; t.value = info; note.textContent = "Draft ready. Check every line, especially prices and phone numbers, then save." } catch (x) { note.textContent = x.message } g.disabled = false };
      const s = el("button", "Apply knowledge to replies"); s.onclick = async () => { try { await persist(step); await post({ on: !!st.on, info }); note.textContent = "Saved." } catch (x) { note.textContent = x.message } };
      u.value = sites || setup.company.website;
      sites = u.value;
      p.append(u, g, note);
      if (companyMode) p.append(button("Add company and active offerings to knowledge",()=>{
        const lines = obj => Object.entries(obj).filter(([,v])=>v && String(v).trim())
          .map(([k,v])=>k+" — "+v).join("\n");
        const active = setup.offerings.filter(o=>o.active).map(({active,id,...o})=>lines(o));
        t.value = info = [info,lines(setup.company),...active].filter(Boolean).join("\n\n");
      }));
      p.append(t, s);
      if (!st.ready) p.append(el("p", "No AI key is set yet. Ask your admin to add a free Gemini or Groq key."), link("Get a Gemini key", "https://aistudio.google.com/apikey"), link("Get a Groq key", "https://console.groq.com/keys"));
    }],
    ["Questions and follow-up",rulesPage],
    ["Try it", p => {
      p.append(el("p", "Ask a question in English or Arabic. Nothing is sent to any customer."));
      const q = el("input", "", field); q.dir = "auto"; q.placeholder = "What services do you offer?";
      const b = el("button", "Ask"), out = el("p"); out.dir = "auto";
      const history=[], transcript=el("div");
      const reset=button("New chat",()=>{ history.length=0; transcript.replaceChildren(); out.textContent=""; b.disabled=false });
      b.onclick = async () => {
        const test=q.value.trim();
        if (!test || b.disabled) return;
        b.disabled=reset.disabled=true;
        out.textContent="Thinking…";
        try {
          const r=await post({info,test,history});
          history.push({d:"in",t:test},{d:"out",t:r.reply});
          transcript.append(el("p",test),el("p",r.reply));
          out.textContent=[r.intent,r.rating && r.rating+" · "+r.score+"/100",r.handoff && "Paused for the team"].filter(Boolean).join(" · ");
          q.value=""; b.disabled=!!r.handoff;
        } catch(x){ out.textContent=x.message; b.disabled=false }
        finally { reset.disabled=false }
      };
      q.onkeydown=e=>{if(e.key==="Enter") b.click()};
      p.append(transcript,q,b,reset,out);
    }],
    ["Turn it on", p => {
      p.append(el("p", "The AI will answer every direct message on WhatsApp, Messenger and Instagram. WhatsApp pauses until you resume it after a handoff or manual reply. Other chats pause for 24 hours. Public comments are still handled by your automations."));
      const save = on => async () => { try { await post({ on, info }); st.on = on; draw() } catch (x) { alert(x.message) } };
      const a = el("button", "Turn on"), z = el("button", "Turn off", "margin-left:8px"); a.onclick = save(true); z.onclick = save(false);
      p.append(el("p", st.on ? "Status: ON" : "Status: OFF", "font-weight:bold"), a, z);
    }],
  ];

  if (!companyMode) {
    steps.splice(5,1);
    const [knowledge] = steps.splice(4,1);
    steps.splice(0,2,knowledge);
  }
  function draw() {
    box.innerHTML = "";
    const [title, fill] = steps[step], p = el("div");
    const progress=el("progress");progress.max=steps.length;progress.value=step+1;progress.setAttribute("aria-label","Setup progress");
    box.append(progress,el("small", "Step " + (step + 1) + " of " + steps.length), el("h3", title), p);
    if (!companyMode) box.append(el("p","Select a company you manage for the full company setup."));
    fill(p);
    box.scrollTop=0;
    const nav = el("div", "", "display:flex;justify-content:space-between;margin-top:16px");
    const back = el("button", "Back"), close = el("button", "Close"), next = el("button", "Next");
    back.disabled = !step; next.disabled = step === steps.length - 1;
    nav.className="setup-actions";next.className="bz-btn";
    nav.style.flexWrap="wrap";
    const move = index => async () => {
      box.inert=true;
      try {
        await persist(index);
        if(index===step) box.close();
        else { step=index; draw() }
      } catch(e) { alert(e.message) } finally { box.inert=false }
    };
    back.onclick=move(step-1); next.onclick=move(step+1); close.onclick=()=>box.close();
    if(companyMode) {
      close.textContent="Discard changes";
      next.textContent="Save and next";
      nav.append(button("Save and close",move(step)));
    }
    nav.append(back, close, next); box.append(nav);
  }
  draw(); box.showModal();
};
