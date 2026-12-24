/** Host-only semantic SSR and exact-handler fixture; no browser, no DOM claim. */
import ts from "typescript";
import path from "node:path";
import fs from "node:fs";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {test} from "node:test";
const root=process.cwd(),req=createRequire(path.join(root,"package.json")),React=req("react");
const {renderToStaticMarkup}=req("react-dom/server");
const transfer="src/components/profile-transfer.tsx";
const source=fs.readFileSync(path.resolve(root,transfer),"utf8");
const tr=(s,f)=>ts.transpileModule(s,{fileName:f,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
function loader(view){
 const cache=new Map();let hookIndex=0;
 function load(rel){
  rel=rel.startsWith("@/")?"src/"+rel.slice(2):rel;let p=path.resolve(root,rel);
  if(![".ts",".tsx"].includes(path.extname(p)))p=[".ts",".tsx"].map(e=>p+e).find(q=>fs.existsSync(q))??p;
  if(cache.has(p))return cache.get(p).exports;
  const m={exports:{}};cache.set(p,m);
  const r=s=>{
   if(s==="react"&&p===path.resolve(root,transfer))return {...React,useState:(init)=>{
    const i=hookIndex++;return React.useState(i===0?true:i===1&&view!==undefined?view:init);
   }};
   return s.startsWith("@/")?load(s):s.startsWith("./")||s.startsWith("../")?load(path.relative(root,path.resolve(path.dirname(p),s))):req(s);
  };
  new Function("require","exports","module",tr(fs.readFileSync(p,"utf8"),p))(r,m.exports,m);return m.exports;
 }
 return load;
}
function html(storageStatus,view,component="transfer"){
 const load=loader(view),{useGame}=load("src/game/store.ts");
 Object.assign(useGame.getInitialState(),{screen:"menu",phase:"attract",graphicsPaused:false,storageStatus});
 return renderToStaticMarkup(React.createElement(component==="transfer"?load(transfer).ProfileTransfer:load("src/components/club-ui.tsx").ClubChrome));
}
function functionText(name){
 const ast=ts.createSourceFile("profile-transfer.tsx",source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);
 let out;
 function visit(n){if(ts.isFunctionDeclaration(n)&&n.name?.text===name){assert.equal(out,undefined);out=n.getText(ast);}ts.forEachChild(n,visit);}
 visit(ast);assert.ok(out,"missing source handler "+name);return tr(out,"handler.ts");
}
function confirmedView(result={ok:true}){
 let view;
 new Function("active","generation","pendingToken","commitProfileImport","invalidate","setExportNote","setView","picker",functionText("message")+"\n"+functionText("confirm")+"\nconfirm(1);")(
  ()=>true,{current:1},{current:1},()=>result,()=>{},()=>{},v=>{view=v;},{});
 assert.ok(view);return view;
}
test("conflict SSR exposes retained-session and separate saved-copy recovery actions; banner requires verification before reload",()=>{
 const h=html("conflict"),banner=html("conflict",undefined,"chrome");
 assert.match(h,/>Скачать профиль<\/button>/);
 assert.match(h,/>Скачать сохранённую копию<\/button>/);
 assert.match(h,/данные этой вкладки из памяти/);
 assert.match(h,/на момент чтения/);
 assert.match(banner,/Сохранение здесь остановлено/);
 assert.match(banner,/Проверьте оба файла до обновления/);
 assert.match(banner,/Проверьте файлы до обновления/); // progress panel copy, separate from status banner
});
test("ready and startup-denied session do not show unnecessary saved-copy action; current export remains",()=>{
 for(const mode of ["ready","session-only"]){
  const h=html(mode);assert.match(h,/>Скачать профиль<\/button>/);assert.doesNotMatch(h,/>Скачать сохранённую копию<\/button>/);
 }
});
test("write failure conveys uncertainty, not timed automatic retry, and provides two-branch recovery",()=>{
 const h=html("write-failed"),banner=html("write-failed",undefined,"chrome");
 assert.match(h,/>Скачать сохранённую копию<\/button>/);
 assert.match(banner,/Следующее изменение попробует запись снова/);
 assert.match(banner,/Скачайте профиль до закрытия страницы/);
 assert.doesNotMatch(banner,/Следующая попытка сохранения будет автоматической/);
});
test("actual confirm handler acknowledgement renders successful notice only with ready storage",()=>{
 const v=confirmedView();
 assert.match(html("ready",v),/Профиль заменён и сохранён\./);
 for(const status of ["conflict","write-failed","session-only","protected"]){
  const h=html(status,v);
  assert.doesNotMatch(h,/Профиль заменён и сохранён\./);
  assert.match(h,/Профиль заменён в этой сессии/);
  assert.match(h,/Скачайте профиль этой сессии/);
 }
});
function savedAction({status="conflict",menu=true,mounted=true,result={ok:true,bytes:new Uint8Array([5,6])}}={}){
 let reads=0;const downloads=[],notes=[];
 new Function("mounted","inMenu","useGame","exportSavedProfileBytes","offerDownload","setExportNote",functionText("downloadSaved")+"\ndownloadSaved();")(
  {current:mounted},()=>menu,{getState:()=>({storageStatus:status})},()=>{reads++;return result;},(bytes,name)=>downloads.push({bytes,name}),n=>notes.push(n)
 );
 return {reads,downloads,notes};
}
test("distinct saved-copy handler snapshots the bounded read once and passes exact bytes, different fixed filename, no premature success",()=>{
 const output=savedAction();
 assert.equal(output.reads,1);
 assert.deepEqual(output.downloads,[{bytes:new Uint8Array([5,6]),name:"dalveter-billiard-saved-profile.json"}]);
 assert.match(output.notes[0],/передана браузеру для скачивания/);
 assert.doesNotMatch(output.notes[0],/сохранена|файл записан/i);
 for(const state of [{status:"ready"},{menu:false},{mounted:false},{status:"session-only"}]){
  assert.deepEqual(savedAction(state),{reads:0,downloads:[],notes:[]});
 }
});
test("missing, denied or invalid saved raw do not issue a download or misleading saved acknowledgement",()=>{
 for(const result of [{ok:false,reason:"missing"},{ok:false,reason:"storage-unavailable"},{ok:false,reason:"invalid-profile",code:"json"}]){
  const o=savedAction({result});
  assert.equal(o.reads,1);assert.deepEqual(o.downloads,[]);
  assert.match(o.notes[0],/Файл не создан/);assert.doesNotMatch(o.notes[0],/передана браузеру/);
 }
});
test("common exact browser handoff preserves selected bytes, distinct name and bounded URL lifetime for either export",async()=>{
 for(const name of ["dalveter-billiard-profile.json","dalveter-billiard-saved-profile.json","dalveter-billiard-raw-recovery.json"]){
  const payload=new Uint8Array([0x7b,0x7d,0x0a]);
  const logs=[],urls=[],revoked=[];
  let blob,removed=0;
  const link={remove(){removed++;},click(){logs.push({href:this.href,name:this.download,hidden:this.hidden});}};
  const doc={createElement(tag){assert.equal(tag,"a");return link;},body:{append(el){assert.equal(el,link);logs.push("append");}}};
  const urlApi={createObjectURL(b){blob=b;urls.push("blob:synthetic");return urls[0];},revokeObjectURL(s){revoked.push(s);}};
  const timer={setTimeout(fn,ms){assert.equal(ms,30000);fn();return 1;}};
  new Function("document","URL","window","Blob","bytes","filename",functionText("offerDownload")+"\nofferDownload(bytes,filename);")(doc,urlApi,timer,Blob,payload,name);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),payload);assert.equal(blob.type,"application/json");
  assert.deepEqual(logs,["append",{href:"blob:synthetic",name,hidden:true}]);
  assert.equal(removed,1);assert.deepEqual(revoked,["blob:synthetic"]);
 }
});
test("actual stale confirmation has explicit recovery guidance and never promises automatic restoration",()=>{
 const v=confirmedView({ok:false,reason:"stale"});
 const conflict=html("conflict",v);
 assert.match(conflict,/Профиль изменился/);assert.match(conflict,/Выберите файл заново/);
 assert.match(conflict,/Проверьте файлы до обновления/);
 assert.doesNotMatch(conflict,/Профиль заменён и сохранён/);
 const ready=html("ready",v);assert.doesNotMatch(ready,/>Скачать сохранённую копию<\/button>/);
});

function protectedAction({menu=true,mounted=true,result={ok:true,bytes:new Uint8Array([5,6])}}={}){
 let reads=0;const downloads=[],notes=[];
 new Function("mounted","inMenu","exportProtectedRawSnapshot","offerDownload","setExportNote",functionText("downloadProtected")+"\ndownloadProtected();")(
  {current:mounted},()=>menu,()=>{reads++;return result;},(bytes,name)=>downloads.push({bytes,name}),n=>notes.push(n)
 );
 return {reads,downloads,notes};
}
test("protected raw action passes exact bytes under distinct recovery name only after explicit menu action",()=>{
 const result=protectedAction();
 assert.equal(result.reads,1);
 assert.deepEqual(result.downloads,[{bytes:new Uint8Array([5,6]),name:"dalveter-billiard-raw-recovery.json"}]);
 assert.match(result.notes[0],/передана браузеру для скачивания/);
 assert.match(result.notes[0],/не для обычного импорта/);
 for(const args of [{menu:false},{mounted:false}])assert.deepEqual(protectedAction(args),{reads:0,downloads:[],notes:[]});
 assert.deepEqual(savedAction({status:"protected"}).downloads,[{bytes:new Uint8Array([5,6]),name:"dalveter-billiard-saved-profile.json"}]);
});
test("protected oversized or absent snapshot offers no file, does not claim data erased or restored",()=>{
 for(const reason of ["too-large","not-protected"]){
  const r=protectedAction({result:{ok:false,reason}});assert.equal(r.reads,1);assert.deepEqual(r.downloads,[]);
  assert.doesNotMatch(r.notes[0],/передана браузеру/);
  if(reason==="too-large")assert.match(r.notes[0],/не очищайте данные игры/);
 }
});
