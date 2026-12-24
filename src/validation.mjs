// Self-contained validator, shared unchanged by Node and the offline report.
// Wording checks are screening heuristics, not an electrical-safety assessment.
export function validateProject(value){
  const text=x=>typeof x==="string"&&x.trim().length>0;
  const safety="Do not work on exposed energized equipment. Isolate, lock out, and verify the equipment is de-energized; use qualified personnel where required.";
  if(!value||typeof value!=="object"||value.schemaVersion!==1)throw Error("Unsupported schema version; expected 1.");
  if(!text(value.id)||!text(value.title))throw Error("Project id and title are required.");
  if(!text(value.safety)||!value.safety.toLowerCase().includes(safety.toLowerCase()))throw Error("Safety statement must include the required isolation, lockout, verification and qualified personnel boundary.");
  if(!Array.isArray(value.nodes)||!value.nodes.length||value.nodes.length>500)throw Error("A tree needs 1–500 nodes.");
  const byId=new Map();
  for(const n of value.nodes){
    if(!n||!text(n.id)||!["question","terminal"].includes(n.kind)||!text(n.prompt))throw Error("Nodes need id, valid kind, and prompt.");
    if(byId.has(n.id))throw Error("Node ids must be unique.");
    byId.set(n.id,n);
    if([n.explanation,n.warning].some(x=>x!==undefined&&typeof x!=="string"))throw Error("Node explanation and warning must be text.");
    if(n.kind==="terminal"&&n.choices!==undefined&&(!Array.isArray(n.choices)||n.choices.length))throw Error("Terminal nodes must not contain choices.");
    if(n.kind==="question"){
      if(!Array.isArray(n.choices)||n.choices.length<2||n.choices.length>50)throw Error("Questions require 2–50 choices.");
      if(n.choices.some(c=>!c||!text(c.label)||!text(c.next)))throw Error("Question has an incomplete choice.");
      const labels=n.choices.map(c=>c.label.trim().toLowerCase());
      if(new Set(labels).size!==labels.length)throw Error("Question choice labels must be unique.");
    }
  }
  if(!byId.has(value.startId))throw Error("startId must reference a node.");
  for(const n of byId.values())for(const c of n.choices??[])if(!byId.has(c.next))throw Error("Question points to a missing node.");
  const visiting=new Set(),visited=new Set();
  function walk(id){
    if(visiting.has(id))throw Error("Decision trees cannot contain cycles.");
    if(visited.has(id))return;
    visiting.add(id);for(const c of byId.get(id).choices??[])walk(c.next);visiting.delete(id);visited.add(id);
  }
  for(const id of byId.keys())walk(id); // Also reject cycles in unlinked draft nodes.
  const fields=[value.title,value.safety,...value.nodes.flatMap(n=>[n.prompt,n.explanation,n.warning,...(n.choices??[]).map(c=>c.label)])];
  for(const field of fields){
    if(typeof field!=="string")continue;
    for(const sentence of field.toLowerCase().split(/[.!?;\n]/)){
      const risk=/\b(exposed|live|energized)\b/.test(sentence);
      const action=/\b(touch|work on|probe|measure)\b/.test(sentence);
      const prohibited=/^\s*(do not|never|avoid)\b/.test(sentence);
      if(risk&&action&&!prohibited)throw Error("Safety screening rejected potentially unsafe exposed/live/energized work language.");
    }
  }
  return value;
}
