import ts from 'typescript';
import path from 'node:path';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const root=process.cwd(),req=createRequire(path.join(root,'package.json')),React=req('react');
const {renderToStaticMarkup}=req('react-dom/server');
const tr=(s,f)=>ts.transpileModule(s,{fileName:f,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
function loader(base){const cache=new Map();function load(rel){rel=rel.startsWith('@/')?'src/'+rel.slice(2):rel;let p=path.resolve(base,rel);if(!['.ts','.tsx'].includes(path.extname(p)))p=['.ts','.tsx'].map(e=>p+e).find(q=>fs.existsSync(q))??p;if(cache.has(p))return cache.get(p).exports;const m={exports:{}};cache.set(p,m);const r=s=>s.startsWith('@/')?load(s):s.startsWith('./')||s.startsWith('../')?load(path.relative(base,path.resolve(path.dirname(p),s))):req(s);new Function('require','exports','module',tr(fs.readFileSync(p,'utf8'),p))(r,m.exports,m);return m.exports}return load}
const load=loader(root),initial='Биток в доме. Первым бейте единицу.',reason='Биток не коснулся шара';
const baseFixture={screen:'table',mode:'nine',phase:'hand',hud:'Девятка',sub:initial,turn:'you',result:null,down:[],foulNotice:null,storageStatus:'ready'};
function htmlFor(l,state){const {useGame}=l('src/game/store.ts');Object.assign(useGame.getInitialState(),baseFixture,state);return renderToStaticMarkup(React.createElement(l('src/components/club-ui.tsx').ClubChrome))}
const status=h=>h.match(/<div role="status" aria-live="polite"[^>]*>[^<]*<\/div>/)?.[0]??'';
if(process.env.FOUL_BASELINE)test('baseline SSR legal nine false banner RED',()=>{const h=htmlFor(loader(path.resolve(process.env.FOUL_BASELINE)),{});assert.equal(h.split(initial).length-1,2);assert.match(h,/class="foul-banner /)});
test('legal nine one instruction, no banner, persistent empty polite region',()=>{const h=htmlFor(load,{});assert.equal(h.split(initial).length-1,1);assert.doesNotMatch(h,/class="foul-banner /);assert.match(status(h),/aria-live="polite" aria-atomic="true" class="sr-only pointer-events-none"><\/div>/)});
test('true foul vs normal AI text',()=>{const h=htmlFor(load,{phase:'ai',turn:'rival',hud:'Ход клуба',sub:reason,foulNotice:reason});assert.match(status(h),/class="foul-banner pointer-events-none">Фол: Биток не коснулся шара/);assert.doesNotMatch(htmlFor(load,{phase:'ai',turn:'rival',hud:'Ход клуба',sub:'Переход хода',foulNotice:null}),/class="foul-banner /)});
test('true foul inline in hand',()=>{const h=htmlFor(load,{hud:'Биток в руке',sub:'Поставьте биток куда угодно',foulNotice:reason});assert.match(status(h),/inline-flex.*pointer-events-none">Фол: Биток не коснулся шара/);assert.doesNotMatch(h,/class="foul-banner /)});
test('hotseat pass no central, reason visible and polite hidden status',()=>{const h=htmlFor(load,{mode:'hotseat',phase:'pass',hud:'Ход: Игрок 2',sub:reason,foulNotice:reason});assert.match(status(h),/class="sr-only pointer-events-none">Фол: Биток не коснулся шара/);assert.match(h,/<span class="mt-2 block text-sm">Фол: Биток не коснулся шара<\/span>/);assert.doesNotMatch(h,/class="foul-banner /)});
test('legal pass no foul prefix',()=>assert.doesNotMatch(htmlFor(load,{mode:'hotseat',phase:'pass',hud:'Ход: Игрок 2',sub:'Переход хода',foulNotice:null}),/Фол:/));
test('terminal result only despite stale notice fixture',()=>{const h=htmlFor(load,{phase:'over',hud:'Поражение',sub:'Восьмёрка и фол',foulNotice:reason,result:{win:false,title:'Стол за соперником',detail:'Восьмёрка и фол',delta:0}});assert.doesNotMatch(h,/Фол: Биток не коснулся шара|class="foul-banner /);assert.match(h,/Восьмёрка и фол/)});
test('storage status visible without raw details',()=>{assert.match(htmlFor(load,{storageStatus:'session-only'}),/Хранилище недоступно/);assert.match(htmlFor(load,{storageStatus:'write-failed'}),/Не удалось сохранить прогресс/);assert.doesNotMatch(htmlFor(load,{storageStatus:'ready'}),/Не удалось сохранить прогресс|Хранилище недоступно/)});


// Phase decisions are exclusive native dialogs; background buttons remain inert
// even in the SSR/pre-effect interval. Graphics and constrained overlays own their own phase.
const terminal = {win:false,title:'Стол за соперником',detail:'Восьмёрка и фол',delta:-80};
const phaseHtml=(fixture={})=>htmlFor(loader(root),{
  screen:'table',phase:'pass',mode:'hotseat',hud:'Ход: Игрок 2',sub:reason,
  foulNotice:reason,graphicsPaused:false,stakeOn:true,result:null,...fixture
});
const decisionDialogs=h=>[...h.matchAll(/<dialog\b[^>]*\bid="club-(?:pass|result)-decision"[^>]*>/g)];
function checkBackgroundInert(h,inert) {
  for (const name of ['club-hud-shell','club-footer']) {
    const tag=[...h.matchAll(/<div\b[^>]*>/g)].find(([m])=>new RegExp('class="'+name+'(?: |")').test(m));
    assert.ok(tag,name);
    assert.equal(/\binert(?:="[^"]*")?(?:\s|>)/.test(tag[0]),inert,name);
  }
}
test('phase pass uses one named dialog, retains actual handoff action and makes background inert',()=>{
  const h=phaseHtml();
  assert.equal(decisionDialogs(h).length,1);
  assert.match(h,/<dialog\b[^>]*id="club-pass-decision"[^>]*aria-labelledby="club-pass-title"/);
  assert.match(h,/id="club-pass-title"[^>]*>Ход: Игрок 2/);
  assert.match(h,/Нажмите, когда телефон у соперника/);
  checkBackgroundInert(h,true);
});
test('phase terminal has one named outcome dialog, explicit actions and background inert in nine/daily',()=>{
  for(const mode of ['nine','daily']){
    const h=phaseHtml({phase:'over',mode,result:terminal,hud:'Поражение'});
    assert.equal(decisionDialogs(h).length,1);
    assert.match(h,/<dialog\b[^>]*id="club-result-decision"[^>]*aria-labelledby="club-result-title"/);
    assert.match(h,/id="club-result-title"[^>]*>Стол за соперником/);
    assert.match(h,/Ещё стол/);assert.match(h,/В клуб/);
    assert.match(h,/Отыграться — вернуть очки/);assert.match(h,/-80 очков/);
    checkBackgroundInert(h,true);
  }
});
test('phase graphics pause excludes decision top layers; ordinary aim restores background',()=>{
  for(const fixture of [{},{phase:'over',result:terminal}]) {
    const h=phaseHtml({...fixture,graphicsPaused:true});
    assert.equal(decisionDialogs(h).length,0);
    assert.doesNotMatch(h,/Нажмите, когда телефон у соперника|Ещё стол|Отыграться — вернуть очки/);
    assert.match(h,/^<div inert=""/);checkBackgroundInert(h,true);
  }
  const aim=phaseHtml({phase:'aim'});assert.equal(decisionDialogs(aim).length,0);checkBackgroundInert(aim,false);
});
test('phase constrained native dialog is the sole top layer, never stacked with decision',()=>{
  // Synthetic media result only, not a browser or layout test.
  const prev=globalThis.window;
  try {
    globalThis.window={matchMedia:()=>({matches:true})};
    for(const fixture of [{},{phase:'over',result:terminal}]){
      const h=phaseHtml(fixture);
      assert.equal((h.match(/<dialog\b/g)||[]).length,1);
      assert.match(h,/id="club-constrained-layout"/);
      assert.equal(decisionDialogs(h).length,0);
      assert.doesNotMatch(h,/Нажмите, когда телефон у соперника|Ещё стол/);
    }
  }finally{if(prev===undefined)delete globalThis.window;else globalThis.window=prev}
});

// Menu boolean options: retain native button activation and visual text while
// communicating both the stable name and current on/off state to assistive tech.
const toggleLoader = loader(root);
const stakeCost = toggleLoader('src/game/store.ts').STAKE;
const toggleHtml = state => htmlFor(toggleLoader, {screen:'menu',phase:'attract',mode:null,coins:stakeCost,...state});
const toggleLabels = {
  callPocket: 'Заказ лузы', stakeOn: 'Игровой взнос '+stakeCost+' очков',
  shake: 'Тряска камеры', haptic: 'Вибрация',
};
function menuSwitch(html, name) {
  const match = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)]
    .filter(([,attrs])=>attrs.includes('role="switch"')&&attrs.includes('aria-label="'+name+'"'));
  assert.equal(match.length,1,'expected one stable switch: '+name);
  return match[0];
}
for (const active of [false,true]) {
  test('menu boolean settings communicate stable switch names and '+(active?'on':'off')+' states',()=>{
    const h=toggleHtml({callPocket:active,stakeOn:active,shake:active,haptic:active});
    for (const [field,name] of Object.entries(toggleLabels)) {
      const [,attrs,body]=menuSwitch(h,name);
      assert.match(attrs,new RegExp('\\baria-checked="'+active+'"'),field);
      assert.doesNotMatch(attrs,/\bdisabled(?:=|\s|$)/,field);
      assert.ok(body.includes(name.replace(/\s+/g,' ')),'visible label retained: '+field);
      assert.ok(body.includes(field==='stakeOn'?(active?'в игре':'выкл'):(active?'да':'нет')),'visible state retained: '+field);
    }
  });
}
test('menu switches report mixed states independently, stake permission unchanged',()=>{
  let h=toggleHtml({callPocket:true,stakeOn:false,shake:false,haptic:true,coins:stakeCost-1});
  assert.match(menuSwitch(h,toggleLabels.callPocket)[1],/aria-checked="true"/);
  assert.match(menuSwitch(h,toggleLabels.haptic)[1],/aria-checked="true"/);
  assert.match(menuSwitch(h,toggleLabels.shake)[1],/aria-checked="false"/);
  let attrs=menuSwitch(h,toggleLabels.stakeOn)[1];
  assert.match(attrs,/aria-checked="false"/);assert.match(attrs,/\bdisabled(?:=|\s|$)/);
  h=toggleHtml({callPocket:false,stakeOn:true,shake:true,haptic:false,coins:0});
  assert.match(menuSwitch(h,toggleLabels.callPocket)[1],/aria-checked="false"/);
  assert.match(menuSwitch(h,toggleLabels.shake)[1],/aria-checked="true"/);
  assert.match(menuSwitch(h,toggleLabels.haptic)[1],/aria-checked="false"/);
  attrs=menuSwitch(h,toggleLabels.stakeOn)[1];
  assert.match(attrs,/aria-checked="true"/);assert.doesNotMatch(attrs,/\bdisabled(?:=|\s|$)/);
});

const physics=load('src/game/physics.ts'),nine=load('src/game/nine.ts'),rules=load('src/game/rules.ts'),hot=load('src/game/hotseat.ts');
const {useGame}=load('src/game/store.ts');
const tree=ts.createSourceFile('view.ts',fs.readFileSync('src/game/view.ts','utf8'),ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS);
const wanted=['publish','finishShot','finishNine','finishHotseat','endHot','endMatch','placeCueAfter'];
const extracted={};let readyExpr;
function visit(n){if(ts.isFunctionDeclaration(n)&&n.name&&wanted.includes(n.name.text))extracted[n.name.text]=n.getText(tree);if(ts.isPropertyAssignment(n)&&n.name.getText(tree)==='ready'&&ts.isArrowFunction(n.initializer))readyExpr=n.initializer.getText(tree);ts.forEachChild(n,visit)}visit(tree);assert.equal(Object.keys(extracted).length,wanted.length);assert.ok(readyExpr);
const closure=tr(wanted.map(n=>extracted[n]).join('\n')+'\nconst ready='+readyExpr+';','test.ts');
const prepare=new Function('deps','input',`
const {judge,judgeNine,spotEight,spotNine,lowestUp,findCuePlacement,HEAD_STRING,handoff,otherSeat,seatLabel,seatGroupNote,STAKE,useGame}=deps;
let {balls,shot,phase,mode,turn,isBreak,open,seat}=input;
let called=null,kitchenOnly=false,handX=0,handZ=0,showCue=false,passHand=null,groups=[null,null],yourGroup=null,power=0;
const schedule=[];const planRival=(...a)=>schedule.push(a);
const audio={win:()=>{},lose:()=>{}};const buzz=()=>{};const document={getElementById:()=>null};const cueBall=()=>balls[0]; const applyCalledPots=()=>{};
${closure}
return {finishShot,ready,publish,getState:()=>({phase,turn,seat,passHand,handX,handZ,kitchenOnly,schedule})};`);
function actualWeak(mode){const balls=mode==='nine'?nine.rackNine():physics.rackBalls(),shot=physics.makeTrack();physics.strike(balls[0],0,.1,0,0);let frames=0;while(!physics.step(balls,1/240,shot)&&frames++<2880){}assert.equal(shot.firstHit,null);return {balls,shot}}
function engine({mode='nine',turn='you',isBreak=true,open=true,seat=0,balls,shot}={}){const actual=balls&&shot?{balls,shot}:actualWeak(mode);useGame.getState().patch({screen:'table',mode,phase:'shot',turn,result:null,foulNotice:'stale previous notice',callPocket:false,stakeOn:false});return prepare({...physics,...nine,...rules,...hot,STAKE:80,useGame},{...actual,phase:'shot',mode,turn,isBreak,open,seat})}
test('real weak nine player foul',()=>{const g=engine();g.finishShot();assert.equal(g.getState().phase,'ai');assert.equal(g.getState().turn,'rival');assert.equal(useGame.getState().foulNotice,reason);assert.equal(useGame.getState().sub,reason);assert.deepEqual(g.getState().schedule,[[true,false]])});
test('real weak nine rival foul reason survives hand',()=>{const g=engine({turn:'rival'});g.finishShot();assert.equal(g.getState().phase,'hand');assert.equal(g.getState().turn,'you');assert.equal(useGame.getState().foulNotice,reason);assert.equal(useGame.getState().sub,'Поставьте биток куда угодно')});
test('real weak eight player foul',()=>{const g=engine({mode:'eight'});g.finishShot();assert.equal(g.getState().phase,'ai');assert.equal(useGame.getState().foulNotice,reason)});
test('real weak hotseat pass then ready preserves placement notice',()=>{const g=engine({mode:'hotseat'});g.finishShot();assert.equal(g.getState().phase,'pass');assert.equal(g.getState().seat,1);assert.equal(g.getState().passHand,'kitchen');assert.equal(useGame.getState().foulNotice,reason);g.ready();assert.equal(g.getState().phase,'hand');assert.equal(useGame.getState().foulNotice,reason);assert.equal(g.getState().passHand,null);g.publish('Ваш ход','Крутите прицел');assert.equal(useGame.getState().foulNotice,null)});
test('legal hotseat pass and ready clear stale foul',()=>{const balls=physics.rackBalls(),shot={...physics.makeTrack(),firstHit:1,railAfter:true};assert.equal(rules.judge({isBreak:true,open:true,group:null,balls,...shot}).foul,false);const g=engine({mode:'hotseat',balls,shot});g.finishShot();assert.equal(g.getState().phase,'pass');assert.equal(useGame.getState().foulNotice,null);g.ready();assert.equal(g.getState().phase,'aim');assert.equal(useGame.getState().foulNotice,null)});
test('legal nine pot clears stale foul',()=>{const balls=nine.rackNine();balls.find(b=>b.id===1).potted=true;const shot={...physics.makeTrack(),firstHit:1,potted:[1]};assert.equal(nine.judgeNine({balls,...shot}).foul,false);const g=engine({balls,shot});g.finishShot();assert.equal(g.getState().phase,'aim');assert.equal(useGame.getState().foulNotice,null)});
test('publish normal initial instruction clears earlier verdict',()=>{const g=engine();g.finishShot();assert.equal(useGame.getState().foulNotice,reason);g.publish('Девятка',initial);assert.equal(useGame.getState().foulNotice,null)});
test('terminal store clears notice and keeps authoritative detail',()=>{const g=engine();g.finishShot();assert.equal(useGame.getState().foulNotice,reason);useGame.getState().applyResult(false,0,'Восьмёрка и фол');assert.equal(useGame.getState().foulNotice,null);assert.equal(useGame.getState().result.detail,'Восьмёрка и фол')});

// Compact HUD semantic regressions. Real layout is tested separately in Chromium.
const compactFixture={screen:'table',mode:'practice',phase:'aim',hud:'Тренировка',sub:'Линия показывает ход шара.',down:[1],result:null,turn:'you',foulNotice:null,camera:'over',storageStatus:'ready',yourGroup:null};
const compactHtml=(state={})=>htmlFor(load,{...compactFixture,...state});
test('compact header scoped to table, decorative menu header retained',()=>{assert.match(compactHtml(),/<header class="[^"]*club-table-header/);assert.doesNotMatch(compactHtml({screen:'menu',phase:'attract'}),/<header class="[^"]*club-table-header/)});
test('camera accessible preferences and correct selected state',()=>{const h=compactHtml({camera:'eye'});assert.match(h,/role="group" aria-label="Предпочитаемый ракурс камеры"/);assert.match(h,/aria-pressed="false">Сверху/);assert.match(h,/aria-pressed="true">От кия/)});
test('Info closed has controls target and full unaltered status',()=>{const h=compactHtml({sub:'Большая важная подсказка для пользователя'});assert.match(h,/aria-expanded="false" aria-controls="club-score-details" aria-label="Информация о ходе и шарах">Инфо/);assert.match(h,/id="club-score-details"/);assert.match(h,/Большая важная подсказка для пользователя/)});
test('nine has exactly 1..9, no false pips 10–15, count correct',()=>{const h=compactHtml({mode:'nine',down:[1,3,7]});assert.equal((h.match(/role="img" aria-label="Шар/g)||[]).length,9);assert.match(h,/Шар 9, на столе/);assert.doesNotMatch(h,/Шар 1[0-5],/);assert.match(h,/Забито 3 из 9 шаров/)});
test('daily has exactly 1..6 actual pips and count',()=>{const h=compactHtml({mode:'daily',down:[2,4]});assert.equal((h.match(/role="img" aria-label="Шар/g)||[]).length,6);assert.match(h,/Шар 2, забит/);assert.match(h,/Забито 2 из 6 шаров/)});
test('eight/hotseat retain group and full pips',()=>{for(const mode of ['eight','hotseat']){const h=compactHtml({mode,yourGroup:'stripes',down:[2,9]});assert.equal((h.match(/role="img" aria-label="Шар/g)||[]).length,14);assert.match(h,/aria-label="Полосатые шары"/);assert.match(h,/Забито 2 из 15 шаров/)}});
test('hand shows exact placement with essential no-truncation class and no false foul',()=>{const h=compactHtml({mode:'nine',phase:'hand',hud:'Девятка',sub:initial});assert.match(h,/club-hud-essential">Биток в доме. Первым бейте единицу./);assert.doesNotMatch(h,/Фол: Биток в доме/);assert.equal(h.split(initial).length-1,1)});
test('real foul notice still inline in hand, visible instructions',()=>{const h=compactHtml({phase:'hand',hud:'Биток в руке',sub:'Поставьте биток куда угодно',foulNotice:reason});assert.match(h,/club-hud-essential">Поставьте биток куда угодно/);assert.match(h,/role="status"[^>]*inline-flex[^>]*>Фол: Биток не коснулся шара/)});
test('turn and pass reason remain',()=>{const h=compactHtml({mode:'hotseat',phase:'pass',hud:'Ход: Игрок 2',sub:reason,foulNotice:reason});assert.match(h,/Ход: Игрок 2/);assert.match(h,/Нажмите, когда телефон у соперника/);assert.match(h,/<span class="mt-2 block text-sm">Фол: Биток не коснулся шара<\/span>/)});
test('Menu pinned, power accessible, occluders identified',()=>{const h=compactHtml();assert.equal((h.match(/>Меню<\/button>/g)||[]).length,1);assert.ok(h.indexOf('club-menu')<h.indexOf('club-footer-actions'));assert.match(h,/data-camera-occluder="true"[^>]*class="club-hud-panel|data-camera-occluder=""[^>]*class="club-hud-panel/);assert.match(h,/aria-label="Сила удара" aria-disabled="false"/)});
test('storage warning remains visible and marked occluder',()=>{const h=compactHtml({storageStatus:'session-only'});assert.match(h,/Хранилище недоступно: прогресс этой сессии не сохранится/);assert.match(h,/data-camera-occluder[^>]*role="status"/)});

import "./test-profile-recovery.mjs";

// Both the purpose and the selected level must be available without button colors.
const levels = {soft: 'Мягкий', club: 'Клуб', sharp: 'Острый'};
const menuLoader = loader(root);
const menuHtml = difficulty => htmlFor(menuLoader, {screen: 'menu', phase: 'attract', mode: null, difficulty});
test('menu difficulty controls are grouped under a descriptive accessible name', () => {
  const h = menuHtml('club');
  const group = h.match(/<div\b(?=[^>]*\brole="group")(?=[^>]*\baria-label="Сложность соперника")[^>]*>(.*?)<\/div>/s);
  assert.ok(group, 'opponent difficulty group is not labeled');
  assert.deepEqual([...group[1].matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)].map(m => m[1]), Object.values(levels));
});
for (const active of Object.keys(levels)) {
  test('menu difficulty communicates the selected level: ' + active, () => {
    const buttons = [...menuHtml(active).matchAll(/<button\b([^>]*)>([^<]*)<\/button>/g)];
    for (const [level, name] of Object.entries(levels)) {
      const match = buttons.filter(([, , label]) => label === name);
      assert.equal(match.length, 1, name);
      assert.match(match[0][1], new RegExp('\\baria-pressed="' + (level === active) + '"'), name);
    }
  });
}

// Forced SSR state verifies the exact storage-status messaging without opening
// a modal, reading storage, or attempting a recovery download on render.
test('protected startup profile is explicitly warned, raw recovery offered and import picker disabled',()=>{
 const l=loader(process.env.PROTECTED_PROFILE_UI_BASELINE?path.resolve(process.env.PROTECTED_PROFILE_UI_BASELINE):root);
 const fixture={screen:'menu',phase:'attract',mode:null,storageStatus:'protected'};
 const h=htmlFor(l,fixture);
 assert.match(h,/Исходный профиль не распознан полностью\. Запись отключена/);
 assert.match(h,/Исходная запись при запуске не распознана полностью\. Запись и импорт отключены/);
 assert.match(h,/Изменения сессии не сохраняются/);
 assert.match(h,/Профиль сессии содержит только распознанные поля, значения по умолчанию и изменения/);
 assert.match(h,/Это не замена необработанной копии/);
 assert.match(h,/Скачать необработанную копию для восстановления/);
 assert.match(h,/Сохранение отключено\. В меню скачайте необработанную копию/);
 assert.match(h,/<button[^>]*disabled=""[^>]*>Выбрать файл<\/button>/);
 assert.match(h,/<input[^>]*disabled=""[^>]*aria-label="Файл профиля"/);
 assert.doesNotMatch(h,/Следующее изменение попробует запись снова/);
 const ready=htmlFor(l,{...fixture,storageStatus:'ready'});
 assert.doesNotMatch(ready,/Скачать необработанную копию для восстановления/);
 assert.doesNotMatch(ready,/<button[^>]*disabled=""[^>]*>Выбрать файл<\/button>/);
});
