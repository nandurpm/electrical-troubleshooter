import assert from 'node:assert/strict';
import test from 'node:test';
import { Script } from 'node:vm';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXAMPLES } from '../src/examples.mjs';
import { validateTree,parseProject,treeToYaml } from '../src/model.mjs';
import { validateProject } from '../src/validation.mjs';
import { reportHtml } from '../src/report.mjs';
test('validation preserves stable project ID and rejects absent safety statement',()=>{
  assert.equal(validateTree(EXAMPLES.motor).id,EXAMPLES.motor.id);
  assert.equal(parseProject(treeToYaml(EXAMPLES.motor)).id,EXAMPLES.motor.id);
  const missing=structuredClone(EXAMPLES.motor);delete missing.safety;
  assert.throws(()=>validateTree(missing),/Safety statement/);
  assert.throws(()=>validateTree({...EXAMPLES.motor,schemaVersion:"1"}),/Unsupported/);
});
test('all components are screened for dangling edges, cycles and invalid terminal choices',()=>{
  const invalid=structuredClone(EXAMPLES.motor);invalid.nodes.push({id:'draft',kind:'terminal',prompt:'Draft',choices:[{label:'Draft',next:'draft'}]});
  assert.throws(()=>validateTree(invalid),/Terminal nodes/);
  const cyclic=structuredClone(EXAMPLES.motor);cyclic.nodes.push({id:'draft',kind:'question',prompt:'Draft',choices:[{label:'Wait',next:'draft2'},{label:'Stop',next:'stop'}]},{id:'draft2',kind:'question',prompt:'Draft 2',choices:[{label:'Wait',next:'draft'},{label:'Stop',next:'stop'}]});
  assert.throws(()=>validateTree(cyclic),/cycles/);
  const duplicate=structuredClone(EXAMPLES.motor);duplicate.nodes[0].choices[1].label=duplicate.nodes[0].choices[0].label;
  assert.throws(()=>validateTree(duplicate),/unique/);
});
test('bundled examples pass the same pure browser validator',()=>{
  for(const tree of Object.values(EXAMPLES))assert.deepEqual(validateTree(tree),validateProject(tree));
  const html=reportHtml(EXAMPLES.sensor);
  assert.ok(html.includes(validateProject.toString()));
  new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  assert.match(html,/id="confirm-safety"/);
  const invalid={...EXAMPLES.sensor,safety:"Missing"};
  assert.throws(()=>reportHtml(invalid),/Safety statement/);
});
test('JSON-form YAML import accepts explicit multi-line comments and BOM',()=>{
  const text='\uFEFF# first\n# second\n'+JSON.stringify(EXAMPLES.power);
  assert.equal(parseProject(text).id,EXAMPLES.power.id);
});
test('loopback report serves only generated assets, not unrelated synthetic neighbors',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'electrical-report-test-'));let child;
  try{
    await writeFile(join(folder,'electrical-troubleshooter.html'),'<h1>Synthetic</h1>');await writeFile(join(folder,'unrelated.txt'),'synthetic fixture');
    child=spawn(process.execPath,['src/cli.mjs','serve',folder,'--port','0'],{stdio:['ignore','pipe','pipe']});
    const [ready]=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server stopped before ready');})]);
    const {url}=JSON.parse(ready.toString());assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    const root=await fetch(url);assert.equal(root.status,200);assert.equal(await root.text(),'<h1>Synthetic</h1>');assert.equal(root.headers.get('x-content-type-options'),'nosniff');
    assert.equal((await fetch(url+'/unrelated.txt')).status,404);assert.equal((await fetch(url,{method:'POST'})).status,405);
  }finally{if(child&&child.exitCode===null){child.kill();await once(child,'exit');}await rm(folder,{recursive:true,force:true});}
});
test('local start uses deterministic bundled demo, not report directory',async()=>{
  let child=spawn(process.execPath,['src/cli.mjs','start'],{env:{...process.env,RENDER:'false',PORT:'0',REPORT_DIR:'synthetic-ignored-folder'},stdio:['ignore','pipe','pipe']});
  try{
    const [ready]=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server stopped before ready');})]);
    const {url}=JSON.parse(ready.toString());assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(await (await fetch(url)).text(),reportHtml(EXAMPLES.motor));
    assert.deepEqual(await (await fetch(url+'/motor-no-start.json')).json(),EXAMPLES.motor);
  }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}}
});

import { runInNewContext } from 'node:vm';
test('embedded browser controller gates traversal before confirmation and after reset',()=>{
  // Minimal synthetic DOM harness executes the real embedded script and event handlers.
  class Element {
    constructor(){this.children=[];this.handlers={};this.value='';this.hidden=false;this.textContent='';}
    set innerHTML(value){this.children=[new Element(),new Element()];}
    replaceChildren(...children){this.children=children;}
    addEventListener(name,handler){this.handlers[name]=handler;}
    click(){this.handlers.click?.();}
  }
  const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  const form=new Map();get('editor').elements={namedItem:name=>{if(!form.has(name))form.set(name,new Element());return form.get(name);}};
  get('tree-data').textContent=JSON.stringify({initial:EXAMPLES.motor,examples:EXAMPLES});
  const script=reportHtml().match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(script,{document:{getElementById:get,createElement:()=>new Element()},Option:class{constructor(text,value){this.text=text;this.value=value;}},structuredClone,JSON,Error,Set,Map,Object});
  assert.equal(get('choices').children.length,0);assert.equal(get('prompt').hidden,true);
  get('confirm-safety').click();assert.equal(get('choices').children.length,2);
  get('choices').children[1].click();assert.match(get('prompt').textContent,/Stop/);
  get('reset').click();assert.equal(get('choices').children.length,0);assert.equal(get('prompt').hidden,true);
  // The editor's kind change must not reset the selected kind.
  const kind=form.get('kind');kind.value='terminal';kind.handlers.change();assert.equal(kind.value,'terminal');assert.equal(form.get('choiceA').disabled,true);
});
