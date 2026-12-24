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
