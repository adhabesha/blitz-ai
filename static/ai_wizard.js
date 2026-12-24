// Step-by-step setup for the AI auto-reply, opened from Chats.
window.aiWizard = async function (api) {
  const el = (tag, text, style) => { const n = document.createElement(tag); if (text) n.textContent = text; if (style) n.style.cssText = style; return n };
  const link = (text, href) => { const a = el("a", text + " ↗", "display:block;margin:8px 0;color:#4b8dff"); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a };
  const field = "width:100%;box-sizing:border-box;padding:10px;margin:8px 0;font:inherit";
  const box = el("dialog", "", "width:min(560px,94vw);max-height:90vh;overflow:auto;border:0;border-radius:14px;padding:20px");
  document.body.appendChild(box);
  box.onclose = () => box.remove();
  let st = {}, wa = {};
  try { st = await api("GET", "/api/crm/ai") } catch (x) { alert(x.message); box.remove(); return }
  try { wa = await api("GET", "/api/crm/whatsapp") } catch (x) {}
  let info = st.info || "", sites = "", step = 0;
  const copy = (label, value) => { const w = el("div"); w.append(el("b", label)); const i = el("input", "", field); i.readOnly = true; i.value = value || "(ask your admin)"; const b = el("button", "Copy"); b.onclick = () => { navigator.clipboard.writeText(i.value); b.textContent = "Copied" }; w.append(i, b); return w };

  const steps = [
    ["Tell the AI about your business", p => {
      p.append(el("p", "Write what you sell, prices you want quoted, opening hours, websites and contact numbers. The AI answers only from this."));
      const t = el("textarea", "", field); t.rows = 9; t.value = info; t.dir = "auto";
      t.placeholder = "Example: We are ... in Dubai. We offer ... Contact ... Website ...";
      t.oninput = () => info = t.value;
      const u = el("textarea", "", field); u.rows = 3; u.value = sites; u.placeholder = "Your website addresses, one per line"; u.oninput = () => sites = u.value;
      const g = el("button", "Generate from website and socials"), note = el("p");
      g.onclick = async () => { g.disabled = true; note.textContent = "Reading your websites and Pages. This can take a minute..."; try { const r = await api("POST", "/api/crm/ai", { generate: true, sites, info }); info = r.info; t.value = info; note.textContent = "Draft ready. Check every line, especially prices and phone numbers, then save." } catch (x) { note.textContent = x.message } g.disabled = false };
      const s = el("button", "Save"); s.onclick = async () => { try { await api("POST", "/api/crm/ai", { on: !!st.on, info }); note.textContent = "Saved." } catch (x) { note.textContent = x.message } };
      p.append(u, g, note, t, s);
      if (!st.ready) p.append(el("p", "No AI key is set yet. Ask your admin to add a free Gemini or Groq key."), link("Get a Gemini key", "https://aistudio.google.com/apikey"), link("Get a Groq key", "https://console.groq.com/keys"));
    }],
    ["Connect Facebook and Instagram", p => {
      p.append(el("p", "Skip this if your Pages already show under Lead sources. Otherwise open the menu, choose Lead sources, and follow the Facebook connection there."));
      p.append(el("p", "Until Meta approves the app, only people added as testers can be answered."));
    }],
    ["Connect WhatsApp", p => {
      p.append(el("p", "1. Open your Meta app and add the WhatsApp product."), link("Meta apps", "https://developers.facebook.com/apps/"));
      p.append(el("p", "2. In WhatsApp > Configuration, paste these two values, save, then subscribe to \"messages\"."), copy("Callback URL", wa.webhookUrl), copy("Verify token", wa.verifyToken));
      p.append(el("p", "3. Create a System User token that does not expire. The temporary test token stops working after about a day."), link("Business settings", "https://business.facebook.com/settings/system-users"));
      p.append(el("p", "4. In Lead sources > WhatsApp, enter the Phone number ID and that token. A Meta test number only talks to numbers you have verified; use your own number for real customers."), link("Meta's WhatsApp guide", "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started"));
    }],
    ["Try it", p => {
      p.append(el("p", "Ask a question in English or Arabic. Nothing is sent to any customer."));
      const q = el("input", "", field); q.dir = "auto"; q.placeholder = "What services do you offer?";
      const b = el("button", "Ask"), out = el("p"); out.dir = "auto";
      b.onclick = async () => { if (!q.value.trim()) return; out.textContent = "Thinking..."; try { const r = await api("POST", "/api/crm/ai", { info, test: q.value }); out.textContent = r.reply + (r.handoff ? " (would hand over to your team)" : "") } catch (x) { out.textContent = x.message } };
      p.append(q, b, out);
    }],
    ["Turn it on", p => {
      p.append(el("p", "The AI will answer every direct message on WhatsApp, Messenger and Instagram. If you reply yourself, it stays quiet for that person for 24 hours. Public comments are still handled by your automations."));
      const save = on => async () => { try { await api("POST", "/api/crm/ai", { on, info }); st.on = on; draw() } catch (x) { alert(x.message) } };
      const a = el("button", "Turn on"), z = el("button", "Turn off", "margin-left:8px"); a.onclick = save(true); z.onclick = save(false);
      p.append(el("p", st.on ? "Status: ON" : "Status: OFF", "font-weight:bold"), a, z);
    }],
  ];

  function draw() {
    box.innerHTML = "";
    const [title, fill] = steps[step], p = el("div");
    box.append(el("small", "Step " + (step + 1) + " of " + steps.length), el("h3", title), p);
    fill(p);
    const nav = el("div", "", "display:flex;justify-content:space-between;margin-top:16px");
    const back = el("button", "Back"), close = el("button", "Close"), next = el("button", "Next");
    back.disabled = !step; next.disabled = step === steps.length - 1;
    back.onclick = () => { step--; draw() }; next.onclick = () => { step++; draw() }; close.onclick = () => box.close();
    nav.append(back, close, next); box.append(nav);
  }
  draw(); box.showModal();
};
