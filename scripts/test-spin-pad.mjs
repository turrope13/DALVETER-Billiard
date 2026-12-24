import fs from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const src=fs.readFileSync('src/components/club-ui.tsx','utf8');
const start=src.indexOf('function SpinPad({');assert.ok(start>0);
const isolated=src.slice(start);
const transpiled=ts.transpileModule(isolated,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,module:ts.ModuleKind.None}}).outputText;
const make=new Function('React','useRef','useCallback','useEffect','useGame','tableModalOpen',transpiled+'\nreturn SpinPad;');
const SpinPad=make(React,React.useRef,React.useCallback,React.useEffect,{getState:()=>({screen:'table',phase:'aim',turn:'you',graphicsPaused:false})},()=>false);
function render(x,y,disabled=false){return renderToStaticMarkup(React.createElement(SpinPad,{x,y,disabled,onChange:()=>{}}));}
test('SpinPad is a genuine focusable semantic reset button, with keyboard directions and linked instructions',()=>{
 const h=render(0,0);
 assert.match(h,/<button[^>]*type="button"[^>]*aria-label="Винт и оттяжка"/);
 assert.match(h,/aria-describedby="club-spin-help club-spin-values"/);
 assert.match(h,/aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home Enter Space"/);
 assert.match(h,/id="club-spin-help"/);assert.match(h,/focus-visible:outline/);
});
test('directional values and marker agree, including signs, zero, extremes and rounding',()=>{
 const a=render(-.345,.8);assert.match(a,/левый 35%/);assert.match(a,/накат 80%/);assert.match(a,/left:37\.58%;top:21\.2%/);
 const b=render(1,-1);assert.match(b,/правый 100%/);assert.match(b,/оттяжка 100%/);assert.match(b,/left:86%;top:86%/);
 const c=render(0,0);assert.match(c,/Боковой винт: 0%/);assert.match(c,/Вертикальный винт: 0%/);assert.match(c,/left:50%;top:50%/);
 assert.match(c,/id="club-spin-values"[^>]*aria-live="polite"/);
});
test('disabled spin pad remains named and described but cannot be focused or activated as native button',()=>{
 const h=render(0,0,true);assert.match(h,/<button[^>]*disabled=""/);
 assert.match(h,/aria-label="Винт и оттяжка"/);assert.match(h,/aria-describedby="club-spin-help club-spin-values"/);
 assert.doesNotMatch(h,/tabindex="0"/);
});

// Host harness for the exact rendered SpinPad handlers/effects. It deliberately
// keeps original React props while changing the live store to reproduce the
// stale-render window; this is not browser scheduling or WebView evidence.
const mountedMake=new Function('React','useRef','useCallback','useEffect','useGame','tableModalOpen','window','document',transpiled+'\nreturn SpinPad;');
function eventSurface(extra={}){
 const byName=new Map();
 return {...extra,addEventListener(n,f){if(!byName.has(n))byName.set(n,new Set());byName.get(n).add(f);},removeEventListener(n,f){byName.get(n)?.delete(f);},emit(n){for(const f of [...(byName.get(n)??[])])f();},listeners(){return [...byName.values()].reduce((s,l)=>s+l.size,0)}};
}
function mounted(t,options={}){
 let state={screen:'table',phase:'aim',turn:'you',graphicsPaused:false,result:null},modal=false,owned=null,cleanup=[],effects=[],failCapture=false;
 const win=eventSurface(),doc=eventSurface({visibilityState:'visible'}),subscribers=new Set(),values=[],acquisitions=[],releases=[];
 const store={getState:()=>state,subscribe:f=>{subscribers.add(f);return()=>subscribers.delete(f);}};
 const Comp=mountedMake(React,v=>({current:v}),f=>f,f=>effects.push(f),store,()=>modal,win,doc);
 const element=Comp({x:0,y:0,disabled:!!options.disabled,onChange:(x,y)=>values.push([x,y])});
 const p=element.props.children[0].props;
 let rect={left:0,top:0,width:80,height:80};
 const el={getBoundingClientRect:()=>rect,setPointerCapture(id){if(failCapture)throw Error('capture failed');acquisitions.push(id);owned=id;},hasPointerCapture:id=>owned===id,releasePointerCapture(id){releases.push(id);owned=null;/* native reentry */p.onLostPointerCapture({pointerId:id});}};
 function event(over={}){return {currentTarget:el,pointerId:1,isPrimary:true,button:0,buttons:1,clientX:60,clientY:20,...over};}
 for(const f of effects){const c=f();if(typeof c==='function')cleanup.push(c);}
 function unmount(){for(const f of cleanup.reverse())f();cleanup=[];}
 t.after(unmount);
 return {p,win,doc,values,acquisitions,releases,owned:()=>owned,subscribeCount:()=>subscribers.size,setState(patch,notify=true){const old=state;state={...state,...patch};if(notify)for(const f of [...subscribers])f(state,old);},
  modal:v=>{modal=v},failCapture:v=>{failCapture=v},rect:v=>{rect=v},unmount,
  down:v=>p.onPointerDown(event(v)),move:v=>p.onPointerMove(event(v)),up:v=>p.onPointerUp(event(v)),cancel:v=>p.onPointerCancel(event(v)),
  click:detail=>p.onClick({detail}),key:key=>p.onKeyDown({key,preventDefault(){},stopPropagation(){}})};
}
test('stale enabled render cannot capture or change spin after live phase, screen, turn, loss or terminal result changed',t=>{
 for(const patch of [{graphicsPaused:true},{phase:'shot'},{phase:'hand'},{screen:'menu'},{turn:'rival'},{result:{win:true}}]){
  const h=mounted(t);h.setState(patch,false);h.down();h.key('ArrowRight');h.click(0);
  assert.deepEqual(h.values,[],JSON.stringify(patch));assert.equal(h.owned(),null);assert.deepEqual(h.acquisitions,[]);
 }
});
test('owned drag immediately releases on live loss/phase change; stale move cannot revive it if aim later returns',t=>{
 const h=mounted(t);h.down();assert.deepEqual(h.values,[[.5,.5]]);assert.equal(h.owned(),1);
 h.setState({graphicsPaused:true});assert.equal(h.owned(),null);
 h.setState({graphicsPaused:false});h.move({clientX:70,clientY:10});assert.deepEqual(h.values,[[.5,.5]]);
 h.down();h.setState({phase:'shot'});assert.equal(h.owned(),null);h.setState({phase:'aim'});
 h.move();assert.deepEqual(h.values,[[.5,.5],[.5,.5]]);assert.deepEqual(h.releases,[1,1]);
});
test('live guard also releases on denied matching move when state changes without subscriber notification, or when modal opens',t=>{
 const h=mounted(t);h.down();h.setState({turn:'rival'},false);h.move();assert.equal(h.owned(),null);
 h.setState({turn:'you'},false);h.move();assert.equal(h.values.length,1);
 h.down();h.modal(true);h.move();assert.equal(h.owned(),null);h.modal(false);h.move();assert.equal(h.values.length,2);
});
test('only primary left/tip pointer begins; unrelated pointer cannot steal or release primary capture',t=>{
 const h=mounted(t);h.down({button:2,buttons:2});h.down({isPrimary:false,pointerId:2});assert.deepEqual(h.values,[]);assert.equal(h.owned(),null);
 h.down();h.down({pointerId:2,isPrimary:false});h.move({pointerId:2,isPrimary:false});h.up({pointerId:2,isPrimary:false});assert.equal(h.owned(),1);
 h.move({clientX:70,clientY:10});assert.deepEqual(h.values,[[.5,.5],[.75,.75]]);
 h.move({buttons:2});assert.equal(h.owned(),null);assert.equal(h.values.length,2);assert.deepEqual(h.acquisitions,[1]);
});
test('blur/layout/resize/pagehide/hidden document release capture; late move cannot resume, hidden start denied',t=>{
 const h=mounted(t);
 for(const type of ['blur','resize','dv-camera-layout','pagehide']){
  h.down();const before=h.values.length;h.win.emit(type);assert.equal(h.owned(),null,type);h.move();assert.equal(h.values.length,before,type);
 }
 h.down();const before=h.values.length;h.doc.visibilityState='hidden';h.doc.emit('visibilitychange');assert.equal(h.owned(),null);h.down();h.move();h.key('ArrowRight');h.click(0);assert.equal(h.values.length,before);
 h.doc.visibilityState='visible';h.move();assert.equal(h.values.length,before);
 h.down();assert.equal(h.values.length,before+1);
 h.unmount();assert.equal(h.owned(),null);assert.equal(h.subscribeCount(),0);assert.equal(h.win.listeners()+h.doc.listeners(),0);
});
test('capture failure and invalid/zero-size geometry cannot publish a nonfinite or invented spin',t=>{
 const h=mounted(t);h.failCapture(true);h.down();assert.equal(h.owned(),null);assert.deepEqual(h.values,[]);
 h.failCapture(false);h.rect({left:0,top:0,width:0,height:80});h.down();assert.equal(h.owned(),null);assert.deepEqual(h.values,[]);
 h.rect({left:0,top:0,width:80,height:80});h.down({clientX:NaN});assert.equal(h.owned(),null);assert.deepEqual(h.values,[]);
 h.down();h.rect({left:0,top:0,width:Infinity,height:80});h.move();assert.equal(h.owned(),null);assert.deepEqual(h.values,[[.5,.5]]);
});
test('valid touch-style continuous math and pointer click/keyboard distinction unchanged',t=>{
 const h=mounted(t);h.down({clientX:14,clientY:48});h.move({clientX:74,clientY:9});h.up();h.click(1);assert.equal(h.owned(),null);
 assert.ok(Math.abs(h.values[0][0]+.65)<1e-12&&Math.abs(h.values[0][1]+.2)<1e-12);
 assert.ok(Math.abs(h.values[1][0]-.85)<1e-12&&Math.abs(h.values[1][1]-.775)<1e-12);
 assert.equal(h.values.length,2);h.click(0);assert.deepEqual(h.values[2],[0,0]);h.key('ArrowUp');assert.deepEqual(h.values[3],[0,.1]);
});
