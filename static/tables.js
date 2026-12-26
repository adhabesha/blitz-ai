// Keep existing cells, event handlers and sorting when a report becomes a stack of cards.
const compact=matchMedia("(max-width:760px)");
function labelTable(table){
  if(table.closest(".fx-dashboard"))return;
  const headings=[...(table.tHead?.rows[0]?.cells||table.querySelectorAll("tr:first-child th"))];
  if(!headings.length)return;
  table.classList.add("stack-table");
  for(const body of table.tBodies)for(const row of body.rows){
    for(const cell of row.cells){
      if(cell.tagName==="TD"&&cell.colSpan===1)cell.dataset.column=headings[cell.cellIndex]?.textContent.trim()||"";
    }
  }
}
const changes=new MutationObserver(records=>{
  const tables=new Set();
  for(const {target,addedNodes} of records){
    const parent=target.closest?.("table");
    if(parent)tables.add(parent);
    for(const n of addedNodes){
      if(n.nodeName==="TABLE")tables.add(n);
      else n.querySelectorAll?.("table").forEach(t=>tables.add(t));
    }
  }
  tables.forEach(labelTable);
});
function applyLayout(){
  changes.disconnect();
  if(!compact.matches)return;
  document.querySelectorAll("table").forEach(labelTable);
  changes.observe(document.body,{childList:true,subtree:true});
}
compact.addEventListener("change",applyLayout);
applyLayout();
