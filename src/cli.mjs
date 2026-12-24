#!/usr/bin/env node
import { readFile,realpath } from "node:fs/promises";import { createServer } from "node:http";import { dirname,resolve } from "node:path";import { EXAMPLES } from "./examples.mjs";import { parseProject,treeToYaml,validateTree } from "./model.mjs";import { reportHtml,writeReport } from "./report.mjs";
const usage=`Electrical Troubleshooter — safe local educational decision trees\n\nUsage:\n  electrical-troubleshooter list\n  electrical-troubleshooter validate <json-file>\n  electrical-troubleshooter demo [--tree motor|panel|sensor|power] [--out reports/demo]\n  electrical-troubleshooter serve <report-directory> [--port 4069]\n  electrical-troubleshooter start`;
function parse(args){const values=new Map(),positional=[];for(let i=0;i<args.length;i+=1){const token=args[i];if(!token.startsWith('--')){positional.push(token);continue}const[key,inline]=token.split('=',2);values.set(key,inline??args[++i])}return{values,positional}}const print=value=>process.stdout.write(`${JSON.stringify(value,null,2)}\n`);
const HTML="electrical-troubleshooter.html",JSON_NAME="motor-no-start.json";
function serveAssets(assets,port,host){
  if(!Number.isInteger(port)||port<0||port>65535)throw Error("Port must be an integer from 0 to 65535.");
  const server=createServer((req,res)=>{
    if(!["GET","HEAD"].includes(req.method)){res.writeHead(405,{Allow:"GET, HEAD"});res.end();return;}
    const path=new URL(req.url||"/","http://localhost").pathname,asset=assets.get(path==="/"?"/"+HTML:path);
    if(!asset){res.writeHead(404);res.end("Report not found");return;}
    const [type,body]=asset;res.writeHead(200,{"Content-Type":type,"Content-Length":Buffer.byteLength(body),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(req.method==="HEAD"?undefined:body);
  });
  server.on("error",error=>{process.stderr.write(error.message+"\n");process.exitCode=1;});
  server.listen(port,host,()=>print({url:"http://"+host+":"+server.address().port,scope:host==="127.0.0.1"?"localhost only":"platform HTTP service"}));
}
async function serve(directory,port){
  const root=await realpath(resolve(directory)),assets=new Map();
  for(const [name,type] of [[HTML,"text/html; charset=utf-8"],[JSON_NAME,"application/json; charset=utf-8"]]){
    try{const file=await realpath(resolve(root,name));if(dirname(file)!==root)throw Error("Report asset must remain inside the selected directory.");assets.set("/"+name,[type,await readFile(file)]);}
    catch(error){if(name===HTML||error.code!=="ENOENT")throw error;}
  }
  return serveAssets(assets,port,"127.0.0.1");
}
function serveDemo(port){
  const tree=validateTree(EXAMPLES.motor);
  const assets=new Map([["/"+HTML,["text/html; charset=utf-8",reportHtml(tree)]],["/"+JSON_NAME,["application/json; charset=utf-8",JSON.stringify(tree,null,2)+"\n"]]]);
  return serveAssets(assets,port,process.env.RENDER==="true"?"0.0.0.0":"127.0.0.1");
}
async function main(){const[command,...args]=process.argv.slice(2);if(!command||command==='help'||command==='--help')return process.stdout.write(`${usage}\n`);const input=parse(args);if(command==='list')return print(Object.entries(EXAMPLES).map(([key,tree])=>({key,title:tree.title,nodes:tree.nodes.length})));if(command==='serve')return serve(input.positional[0]??'reports/demo',Number(input.values.get('--port')??process.env.PORT??'4069'));if(command==='start'){return serveDemo(Number(process.env.PORT??'4080'))}if(command==='validate'){const raw=await readFile(input.positional[0],'utf8');return print({valid:true,tree:parseProject(raw)});}if(command==='demo'){const tree=EXAMPLES[input.values.get('--tree')??'motor'];if(!tree)throw new Error('Unknown demo tree.');return print({outputs:await writeReport(tree,input.values.get('--out')??'reports/demo'),mode:'educational-safe-demo',yamlPreview:treeToYaml(tree).slice(0,90)+'…'})}throw new Error(`Unknown command: ${command}`)}main().catch(error=>{process.stderr.write(`Error: ${error.message}\n`);process.exitCode=1});
