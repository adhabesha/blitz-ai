// Older campaigns and fresh model responses can contain a scalar instead of a list.
// Adapt each value for display so reading an old plan never rewrites its saved content.
const list = value => value == null ? [] : Array.isArray(value) ? value : [value];
export const isRecord = item => !!item && typeof item === "object" && !Array.isArray(item);
export const rows = value => list(value).filter(isRecord);
export const phrases = value => list(value).filter(item => typeof item === "string" && item.trim());

const providers = new Set(["facebook","instagram","tiktok","google","linkedin","youtube","whatsapp"]);
export function stepAccounts(value) {
  const ids = new Set();
  let review = false;
  function read(item) {
    if (item == null || item === false) return;
    if (isRecord(item)) {
      const name = item.id || item.provider || item.platform;
      if (typeof name === "string") return read(name);
      const enabled = Object.keys(item).filter(key => item[key] === true);
      if (!enabled.length) review = true;
      enabled.forEach(read);
      return;
    }
    if (typeof item !== "string") { review = true; return; }
    for (let name of item.toLowerCase().split(/[,;|/+&\n]|\band\b/)) {
      name = name.trim().replace(/^[\s\["']+|[\s\]"']+$/g,"");
      if (!name || ["none","no account","optional"].includes(name)) continue;
      if (name === "meta") name = "facebook";
      if (providers.has(name)) ids.add(name);
      else review = true;
    }
  }
  list(value).forEach(read);
  return {ids:[...ids],review};
}

export function weekSteps(value) {
  return list(value).flatMap((step,index) => {
    if (typeof step === "string" && step.trim()) return [{title:step.trim(),id:"line-"+index}];
    if (!isRecord(step) || !(phrases(step.title).length || phrases(step.how).length)) return [];
    return [{...step,id:step.id || step.title || "line-"+index}];
  });
}
