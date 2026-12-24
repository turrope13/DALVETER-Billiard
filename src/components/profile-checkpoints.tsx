import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CHECKPOINT_LIMIT, CheckpointFlow, type CheckpointInfo, type CheckpointNotice, type CheckpointSource } from '@/game/checkpoint-flow';
import { checkpointSupport, openCheckpointVault } from '@/game/checkpoint-idb';
import { exportProfileBytes, exportSavedProfileBytes, useGame } from '@/game/store';

const button='block min-h-11 w-full rounded-xl border border-brass-dim px-2 py-2 text-sm text-ivory disabled:opacity-50';
const emphasis='block min-h-11 w-full rounded-xl bg-brass px-2 py-2 text-sm font-semibold text-ink disabled:opacity-50';
const messages:Record<CheckpointNotice,string>={
  unavailable:'Локальное хранилище копий недоступно. Можно скачать обычный JSON без него.',
  'invalid-source':'Выбранный профиль недоступен или не прошёл проверку формата. Копия не создана.',
  stale:'Список копий изменился в другой вкладке. Запись не выполнена. Обновите список, затем отдельно подтвердите выбранный снимок.',
  full:'Хранилище заполнено: 32 из 32. Старые копии не удаляются. Скачайте новый профиль обычным JSON.',
  'write-failed':'Не удалось подтвердить запись копии. Обновите список перед новой попыткой. Текущий игровой профиль не изменён.',
  'list-failed':'Не удалось обновить список. Копии не удалены.',
  'read-failed':'Не удалось прочитать выбранную копию. Игровой профиль не изменён.',
  committed:'Контрольная копия записана в локальное хранилище. Это не внешний резервный файл.',
};
function inMenu(s=useGame.getState()){return s.screen==='menu'&&s.phase==='attract'&&!s.graphicsPaused;}
function snapshot(source:CheckpointSource){
  if(source==='memory')return exportProfileBytes();
  const saved=exportSavedProfileBytes();if(!saved.ok)throw new Error('saved profile unavailable');return saved.bytes;
}
function Summary({profile}:Pick<CheckpointInfo,'profile'>){return <p>Очки: {profile.coins}. Победы: {profile.wins}. Поражения: {profile.losses}.</p>;}

/** Opt-in device-local checkpoints only. Restore delegates to the existing
 * ProfileTransfer import-preview path; this component cannot commit gameplay. */
export function ProfileCheckpoints({offerDownload,onRestore}:{offerDownload:(bytes:Uint8Array,name:string)=>void;onRestore:(bytes:Uint8Array)=>void}){
  const mounted=useRef(false),toggle=useRef<HTMLButtonElement>(null),preview=useRef<HTMLHeadingElement>(null),selected=useRef<HTMLHeadingElement>(null);
  const [downloadNote,setDownloadNote]=useState('');
  const flow=useMemo(()=>new CheckpointFlow({isActive:()=>mounted.current&&inMenu(),open:()=>{
    const support=checkpointSupport();if(!support)throw new Error('unsupported');return openCheckpointVault(support);
  },snapshot}),[]);
  const state=useSyncExternalStore(flow.subscribe,flow.getSnapshot,flow.getSnapshot);
  useLayoutEffect(()=>{
    mounted.current=true;
    const off=useGame.subscribe((next,prev)=>{if(inMenu(prev)&&!inMenu(next)){flow.close();setDownloadNote('');}});
    return ()=>{mounted.current=false;off();flow.close();};
  },[flow]);
  useLayoutEffect(()=>{if(state.create?.token)preview.current?.focus();},[state.create?.token]);
  useLayoutEffect(()=>{if(state.selected)selected.current?.focus();},[state.selected?.ref.lineage,state.selected?.ref.seq]);
  const active=state.status!=='closed',busy=state.status==='busy'||state.status==='opening';
  function download(){
    if(!state.selected)return;
    const bytes=flow.selectedBytes(state.selected.ref);if(!bytes)return;
    try{offerDownload(bytes,`dalveter-billiard-checkpoint-${state.selected.ref.seq}.json`);setDownloadNote('Файл передан браузеру для скачивания. Проверьте его вне игры.');}
    catch{setDownloadNote('Не удалось передать JSON браузеру. Копия в игре не удалена.');}
  }
  function restore(){
    if(!state.selected)return;
    const bytes=flow.selectedBytes(state.selected.ref);if(!bytes||!mounted.current||!inMenu())return;
    flow.close();setDownloadNote('');onRestore(bytes); // one independent, validated copy only; no write/commit here.
  }
  if(typeof window==='undefined')return null;
  if(!checkpointSupport()&&!active)return <p className="text-muted">Локальные контрольные копии недоступны на этом устройстве. Скачивайте JSON.</p>;
  return <section className="space-y-2 rounded-xl border border-brass-dim p-2 [overflow-wrap:anywhere]">
    <button ref={toggle} type="button" className={button} aria-expanded={active} aria-controls="profile-checkpoints" onClick={()=>{
      setDownloadNote('');if(active)flow.close();else void flow.open();
    }}>Контрольные копии на устройстве</button>
    {!active&&state.notice&&<p role="status">{messages[state.notice]}</p>}
    {active&&<div id="profile-checkpoints" className="space-y-2" aria-busy={busy}>
      <p className="text-muted">Копии остаются в хранилище этой игры и этого браузера. Очистка данных сайта или потеря устройства могут их удалить. Это не облачная или внешняя резервная копия. Скачивайте обычный JSON отдельно.</p>
      {state.status==='opening'?<p role="status">Открытие локального хранилища…</p>:<>
        <p>Копий в показанном списке: {state.entries.length} из {CHECKPOINT_LIMIT}.</p>
        <button type="button" className={button} disabled={busy} onClick={()=>{setDownloadNote('');void flow.refresh();}}>Обновить список копий</button>
        <button type="button" className={button} disabled={busy||state.entries.length===CHECKPOINT_LIMIT} onClick={()=>{setDownloadNote('');flow.chooseSource('memory');}}>Выбрать снимок этой сессии</button>
        <button type="button" className={button} disabled={busy||state.entries.length===CHECKPOINT_LIMIT} onClick={()=>{setDownloadNote('');flow.chooseSource('saved');}}>Выбрать снимок сохранённого профиля</button>
        {state.create&&<div className="space-y-2 rounded-lg border border-brass-dim p-2">
          <h3 ref={preview} tabIndex={-1} className="font-semibold text-brass">Выбран снимок: {state.create.source==='memory'?'текущая сессия':'сохранённый профиль'}</h3>
          <Summary profile={state.create.profile}/>
          <p>Это фиксированный снимок на момент выбора, не текущая игра. После подтверждения запись может завершиться даже при закрытии панели. Старые копии останутся.</p>
          {state.create.token!==null&&<button type="button" className={emphasis} disabled={busy} onClick={()=>void flow.confirmCreate(state.create!.token!)}>Создать контрольную копию</button>}
          {state.create.token===null&&!busy&&<p>Перед новой попыткой обновите список и подтвердите снимок заново.</p>}
          <button type="button" className={button} disabled={busy} onClick={()=>{flow.cancelCreate();toggle.current?.focus();}}>Отменить выбор снимка</button>
        </div>}
        {!!state.entries.length&&<ul className="space-y-2" aria-label="Список контрольных копий">
          {[...state.entries].reverse().map(e=><li key={`${e.ref.lineage}:${e.ref.seq}`}><button type="button" className={button} disabled={busy} onClick={()=>{setDownloadNote('');void flow.select(e.ref);}}>Копия №{e.ref.seq} · очки: {e.profile.coins}</button></li>)}
        </ul>}
        {state.selected&&<div className="space-y-2 rounded-lg border border-brass-dim p-2">
          <h3 ref={selected} tabIndex={-1} className="font-semibold text-brass">Копия №{state.selected.ref.seq}</h3><Summary profile={state.selected.profile}/>
          <button type="button" className={button} disabled={busy} onClick={download}>Скачать JSON этой копии</button>
          <p className="text-muted">Восстановление только после штатного сравнения и подтверждения. При конфликте текущей вкладки перенос может быть заблокирован; скачайте JSON перед обновлением.</p>
          <button type="button" className={button} disabled={busy} onClick={restore}>Сравнить копию с текущим профилем</button>
        </div>}
      </>}
      {busy&&state.status==='busy'&&<p role="status">Проверка локального хранилища…</p>}
      {state.notice&&<p role="status">{messages[state.notice]}</p>}
      {downloadNote&&<p role="status">{downloadNote}</p>}
    </div>}
  </section>;
}
