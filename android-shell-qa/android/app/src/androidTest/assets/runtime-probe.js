/* Android test APK only. Fixed synthetic probe, no page/production bridge,
 * no arbitrary URL or script input, no user/profile bytes returned. */
(() => {
  'use strict';
  const ORIGIN='https://appassets.androidplatform.net';
  const ENTRY=ORIGIN+'/billiard/index.html';
  if(location.href!==ENTRY||window.__dalveterQaRuntime) return false;
  const allowed=new Set([
    ENTRY,
    ...['assets/ai-safety.worker-CzMYtMyf.js','assets/cormorant-garamond-variable-f6PzsuWh.woff2','assets/index-Cyo2gsCQ.js','assets/index-BuydbLxx.css','assets/manrope-variable-Ck1QO_XO.woff2','assets/view-dPGmbKRO.js','icons/icon-192.png','icons/icon-512.png','icons/icon.svg','licenses/CormorantGaramond-OFL.txt','licenses/Manrope-OFL.txt','manifest.webmanifest'].map(p=>ORIGIN+'/billiard/'+p)
  ]);
  const known=[{id:0,x:-.8,z:0},{id:1,x:.6,z:0},{id:2,x:-.4,z:0},{id:9,x:.7,z:.25}].map(b=>({...b,vx:0,vz:0,spin:0,follow:0,potted:false}));
  const directPositions=[[0,0.8117231685854495,-0.1980463543906808],[5,0.06595186114311219,-0.25968563236296177],[6,0.6350886071473361,-0.26730069626122716],[7,-0.5399296573922039,0.0546840188279748],[8,-0.7866535711102188,0.08600788295269013],[9,-0.9628170291893184,-0.061868693791329865]];
  const directBalls=Array.from({length:10},(_,id)=>{const a=directPositions.find(p=>p[0]===id);return {id,x:a?.[1]??.56,z:a?.[2]??0,vx:0,vz:0,spin:0,follow:0,potted:!a};});
  const directOriginal={angle:-3.071248868485098,power:0.4952048181267181,place:null};
  const KEY='dalveter-billiard-v1';
  const state={worker:'pending',workerMs:null,workerMatched:false,directMatched:false,invalidReply:false,cspFetch:'pending',cspInline:'pending',specialAssetFetch:'pending',foreignWorker:'pending',noSw:'pending',fonts:'pending',violations:{script:false,connect:false,worker:false}};
  let glLost=null;
  const fail=(field)=>{state[field]='fail';};
  document.addEventListener('securitypolicyviolation',e=>{
    const d=e.effectiveDirective||e.violatedDirective||'';
    if(d.startsWith('script-src'))state.violations.script=true;
    if(d==='connect-src')state.violations.connect=true;
    if(d==='worker-src'||d==='child-src')state.violations.worker=true;
  });
  const runWorker=()=>{
    const started=performance.now();let worker,timer;
    const finish=(ok)=>{clearTimeout(timer);worker?.terminate();state.worker=ok?'pass':'fail';};
    try{
      worker=new Worker(new URL('./assets/ai-safety.worker-CzMYtMyf.js',document.baseURI),{type:'module'});
      worker.onerror=()=>finish(false);worker.onmessageerror=()=>finish(false);
      worker.onmessage=({data})=>{
        if(data?.id===7001){
          state.workerMs=Math.round(performance.now()-started);
          const r=data.result,p=r?.plan;
          state.workerMatched=data.type==='result'&&r.status==='found'&&r.attempts===8&&r.ticks===1054&&p.place===null&&Math.abs(p.angle-0.6493495609228631)<1e-10&&Math.abs(p.power-.5249999999999999)<1e-10;
          if(!state.workerMatched){finish(false);return;}
          worker.postMessage({type:'verify-direct',id:7003,balls:directBalls,level:'sharp',original:directOriginal});
        }else if(data?.id===7003){
          const r=data.result,p=r?.plan;
          state.directMatched=data.type==='verified-direct-result'&&r.status==='found'&&r.attempts===4&&r.ticks===434&&p.place===null&&Math.abs(p.angle-(-3.0791283767502464))<1e-10&&Math.abs(p.power-.5830000000000001)<1e-10;
          if(!state.directMatched){finish(false);return;}
          worker.postMessage({type:'search',id:7002,balls:[],level:'invalid'});
        }else if(data?.id===7002){state.invalidReply=data.type==='error';finish(state.workerMatched&&state.directMatched&&state.invalidReply);}
      };
      timer=setTimeout(()=>finish(false),8000);
      worker.postMessage({type:'search',id:7001,level:'soft',balls:known});
    }catch{finish(false);}
  };
  const csp=()=>{
    // Same-origin fetch is intentionally forbidden by connect-src none. It
    // must not succeed merely because the allowlisted route exists.
    fetch(ENTRY).then(()=>fail('cspFetch'),()=>{state.cspFetch='pass';});
    fetch('file:///android_asset/billiard/index.html').then(()=>fail('specialAssetFetch'),()=>{state.specialAssetFetch='pass';});
    const script=document.createElement('script');
    script.textContent='window.__dalveterQaInlineExecuted=true';document.head.append(script);script.remove();
    state.cspInline=window.__dalveterQaInlineExecuted===true?'fail':'pass';
    // Reserved invalid origin, emulator must be offline and have no INTERNET.
    try{const w=new Worker('https://dalveter-qa.invalid/never-load.js',{type:'module'});w.onmessage=()=>{w.terminate();fail('foreignWorker')};w.onerror=()=>{w.terminate();state.foreignWorker='pass';};setTimeout(()=>{if(state.foreignWorker==='pending'){w.terminate();fail('foreignWorker');}},4000);}catch{state.foreignWorker='pass';}
  };
  const sw=async()=>{try{const regs='serviceWorker' in navigator?await navigator.serviceWorker.getRegistrations():[];const names='caches' in self?await caches.keys():[];state.noSw=regs.length===0&&(!('serviceWorker' in navigator)||!navigator.serviceWorker.controller)&&names.length===0?'pass':'fail';}catch{fail('noSw');}};
  const fonts=async()=>{try{await document.fonts.ready;const loaded=[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family.replace(/["']/g,''));state.fonts=loaded.includes('Manrope')&&loaded.includes('Cormorant Garamond')?'pass':'fail';}catch{fail('fonts');}};
  // Read only booleans about a synthetic known profile. No JSON, account,
  // identifiers, storage URL, or user values ever leave the page.
  const profile=()=>{try{const raw=localStorage.getItem(KEY);const p=raw===null?null:JSON.parse(raw);return {fresh:raw===null,after:p!==null&&p.coins===300&&p.callPocket===true&&p.difficulty==='soft'&&p.lastChalk>0,coinsAfter:p!==null&&p.coins===300};}catch{return {fresh:false,after:false,coinsAfter:false};}};
  const buttonTarget=(name)=>{
    const predicates={chalk:b=>b.textContent.trim()==='Мел · 40 очков',soft:b=>b.textContent.trim()==='Мягкий',call:b=>b.querySelector('span')?.textContent.trim()==='Заказ лузы',practice:b=>b.textContent.trim()==='Тренировка',menu:b=>b.classList.contains('club-menu')&&b.textContent.trim()==='Меню',resume:b=>b.textContent.trim()==='Продолжить партию'};
    if(!Object.hasOwn(predicates,name))return null;
    const e=[...document.querySelectorAll('button')].find(predicates[name]);if(!e||e.disabled)return null;
    e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
    const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);
    if(!(hit===e||e.contains(hit))||x<0||y<0||x>=innerWidth||y>=innerHeight)return null;
    return {x,y,w:innerWidth,h:innerHeight};
  };
  function ui(){const canvas=document.querySelector('canvas'),notice=document.querySelector('[aria-label="Перенос профиля"]');return {secure:isSecureContext&&location.href===ENTRY,rendered:!!canvas&&canvas.width>0&&canvas.height>0&&window.__frames>0&&!!canvas.getContext('webgl2'),frames:window.__frames||0,menu:document.body.textContent.includes('Частный стол'),notice:!!notice&&notice.textContent.includes('Перенос профиля пока недоступен')&&!notice.querySelector('input,button,a'),expectedProgress:document.body.textContent.includes('300 очков'),freshProgress:document.body.textContent.includes('260 очков'),localOnly:performance.getEntriesByType('resource').every(e=>allowed.has(e.name)),width:innerWidth,height:innerHeight,phase:window.__dalveter?.phase??null};}
  const loseGL=()=>{const gl=document.querySelector('canvas')?.getContext('webgl2');glLost=gl?.getExtension('WEBGL_lose_context')||null;if(!glLost)return false;glLost.loseContext();return true;};
  const restoreGL=()=>{if(!glLost)return false;glLost.restoreContext();return true;};
  window.__dalveterQaRuntime={state,ui,profile,buttonTarget,run:()=>{runWorker();csp();sw();fonts();return true;},loseGL,restoreGL};
  return true;
})()
