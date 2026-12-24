import { randomUUID } from "node:crypto";
import { validateProject } from "./validation.mjs";
export const SCHEMA_VERSION=1;
export const REQUIRED_SAFETY="Do not work on exposed energized equipment. Isolate, lock out, and verify the equipment is de-energized; use qualified personnel where required.";
const text=value=>String(value??"").trim();
export function createTree({title="Untitled guide",nodes=[],startId=null,safety=REQUIRED_SAFETY}={}){return{schemaVersion:SCHEMA_VERSION,id:randomUUID(),title:text(title)||"Untitled guide",safety:text(safety),startId,nodes};}
export function nodeById(tree,id){return tree.nodes.find(node=>node.id===id);}
export function findCycle(tree){
  const byId=new Map(tree.nodes.map(node=>[node.id,node]));
  const visiting=new Set(),visited=new Set();
  function walk(id){if(visiting.has(id))return true;if(visited.has(id))return false;visiting.add(id);for(const c of byId.get(id)?.choices??[])if(walk(c.next))return true;visiting.delete(id);visited.add(id);return false;}
  return [...byId.keys()].some(walk);
}
export function validateTree(value){return structuredClone(validateProject(value));}
export function start(tree){const safe=validateTree(tree);return{tree:safe,currentId:safe.startId,history:[]};}
export function current(state){return nodeById(state.tree,state.currentId);}
export function choose(state,choiceIndex){const node=current(state);if(node.kind!=="question")throw new Error("Terminal nodes have no choices.");const choice=node.choices[choiceIndex];if(!choice)throw new Error("Choice does not exist.");return{...state,currentId:choice.next,history:[...state.history,node.id]};}
export function back(state){const history=[...state.history],id=history.pop();return id?{...state,currentId:id,history}:state;}
export function reset(state){return{...state,currentId:state.tree.startId,history:[]};}
export function treeToYaml(tree){return`# This document is JSON syntax, which is valid YAML 1.2.\n${JSON.stringify(validateTree(tree),null,2)}\n`;}
export function parseProject(textContent){const cleaned=String(textContent).replace(/^\uFEFF/,"").replace(/^(?:[ \t]*#.*(?:\r?\n|$))+/,"");try{return validateTree(JSON.parse(cleaned));}catch(error){throw new Error(`Import requires a version ${SCHEMA_VERSION} JSON document or JSON-form YAML 1.2 document: ${error.message}`);}}
