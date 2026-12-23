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
const schedule=[];const scheduleRival=(...a)=>schedule.push(a);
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
