import {h} from "./ui.js";

export function chatChannel(chat) {
  if (chat.channel !== "whatsapp") return "";
  return chat.pageId ? "WhatsApp · ID …" + chat.pageId.slice(-4) : "WhatsApp";
}

// Keep failed replies visible even when the conversation scrolls to the bottom.
export function chatNotice(chat, container) {
  if (chat.rating) container.appendChild(h("div", null, [chat.rating+" · "+chat.score+"/100", chat.intent].filter(Boolean).join(" · ")));
  if (chat.channel==="whatsapp") container.appendChild(h("small",null,"After 24 hours, use /template name en_US with an approved template without variables. The customer must opt in with START. STOP opts out. Type /block or /unblock to manage this contact."));
  const box = h("div", "crm-chat-notice");
  box.setAttribute("role", "alert");
  container.appendChild(box);
  return message => {
    box.hidden = !message;
    box.textContent = message?.trim() || "";
    if (chat.channel !== "whatsapp" || !message?.includes("131030")) return;
    if (chat.pageId) box.appendChild(h("div", null, "From · Phone Number ID " + chat.pageId));
    if (chat.senderId) box.appendChild(h("div", null, "To · +" + chat.senderId.replace(/^\+/, "")));
    const link = h("a", null, "Open Meta Apps");
    link.href = "https://developers.facebook.com/apps/";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    box.appendChild(link);
  };
}
