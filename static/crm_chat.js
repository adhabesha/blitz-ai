import {h} from "./ui.js";

export function chatChannel(chat) {
  if (chat.channel !== "whatsapp") return "";
  return chat.pageId ? "WhatsApp · ID …" + chat.pageId.slice(-4) : "WhatsApp";
}

// Keep failed replies visible even when the conversation scrolls to the bottom.
export function chatNotice(chat, container) {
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
