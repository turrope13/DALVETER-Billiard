import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject, type ReactNode } from "react";
import { transitionPowerPull, type PowerDrag, type PullTransition } from "@/game/power-pull";
import { canReplayFrom } from "@/game/replay";
import { isMenuQuality } from "@/game/menu-quality";
import { HINT_COST } from "@/game/hint";
import { ProfileTransfer } from "./profile-transfer";
import { ProfileProgress } from "./profile-progress";
import { FoulBanner } from "./foul-banner";
import { CUES, FELTS, STAKE, tableApi, useGame, type CueId, type FeltId } from "@/game/store";

const SOLIDS = [1, 2, 3, 4, 5, 6, 7];
const STRIPES = [9, 10, 11, 12, 13, 14, 15];

function Pip({ n, hot, down }: { n: number; hot: boolean; down: boolean }) {
  return (
    <span
      role="img"
      aria-label={`Шар ${n}, ${down ? "забит" : "на столе"}`}
      className={
        "grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold sm:size-7 sm:text-xs " +
        (down ? "border-brass-dim text-muted line-through " : hot ? "border-brass bg-ivory text-ink " : "border-brass-dim text-ivory ")
      }
    >
      {n}
    </span>
  );
}

// Short logical viewports need an explicit details view instead of shrinking the
// playing field to fit every secondary control. Very short ones cannot provide
// both a readable table and 44px controls: preserve the session and explain why.
const SHORT_TABLE = "(orientation: landscape) and (max-height: 430px), (max-width: 430px) and (max-height: 500px)";
const CONSTRAINED_TABLE = "(max-height: 279px), (max-width: 280px), (orientation: portrait) and (max-height: 410px)";
function useMediaQuery(query: string) {
  const match=()=>typeof window!=="undefined" && typeof window.matchMedia==="function" && window.matchMedia(query).matches;
  const [yes,setYes]=useState(match);
  useEffect(()=>{
    if(typeof window.matchMedia!=="function")return;
    const mq=window.matchMedia(query),update=()=>setYes(mq.matches);
    update();mq.addEventListener("change",update);
    return ()=>mq.removeEventListener("change",update);
  },[query]);
  return yes;
}

function tableModalOpen() { return typeof document!=="undefined" && !!document.querySelector(".club-details-dialog:modal"); }

function TableDetailsDialog({ limited, close, children, returnFocus }: { limited:boolean; close:()=>void; children:ReactNode; returnFocus?:RefObject<HTMLButtonElement|null> }) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog)return;
    dialog.showModal();
    // Native modal focus/pointer isolation; the engine's window keyboard shortcuts
    // must not accidentally fire while a drawer button or blank area is focused.
    const ensureFocus=()=>{
      if(dialog.open && !dialog.contains(document.activeElement))dialog.focus({preventScroll:true});
    };
    let focusFrame=0;
    const afterPointer=()=>{
      cancelAnimationFrame(focusFrame);
      focusFrame=requestAnimationFrame(ensureFocus);
    };
    const stopGameKeys=(e:KeyboardEvent)=>{
      if(dialog.open && ["Space","ArrowLeft","ArrowRight"].includes(e.code)) {
        ensureFocus();
        e.stopPropagation();
      }
    };
    document.addEventListener("keydown",stopGameKeys);
    document.addEventListener("keyup",stopGameKeys);
    document.addEventListener("focusin",ensureFocus,true);
    for(const name of ["pointerup","pointercancel","lostpointercapture"])window.addEventListener(name,afterPointer,true);
    return ()=>{
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown",stopGameKeys);
      document.removeEventListener("keyup",stopGameKeys);
      document.removeEventListener("focusin",ensureFocus,true);
      for(const name of ["pointerup","pointercancel","lostpointercapture"])window.removeEventListener(name,afterPointer,true);
      if(dialog.open)dialog.close();
      const opener=returnFocus?.current;
      if(opener?.isConnected && !opener.closest("[inert]") && opener.getClientRects().length && !document.querySelector("dialog:modal")) {
        opener.focus({preventScroll:true});
      }
    };
  },[returnFocus]);
  return <dialog ref={ref} tabIndex={-1} id={limited?"club-constrained-layout":"club-score-details"}
    className="club-details-dialog pointer-events-auto" aria-labelledby="club-details-heading" data-camera-occluder
    onCancel={e=>{e.preventDefault();if(!limited)close();}}>
    {children}
  </dialog>;
}

/** Modal phase decisions are never dismissible through an obscured table action. */
function PhaseDecisionDialog({ kind, children }: { kind: "pass" | "result"; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = kind === "pass" ? "club-pass-title" : "club-result-title";
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const initialFocus = () => dialog.querySelector<HTMLElement>("[data-decision-focus]")?.focus({ preventScroll: true });
    const allowed = (state = useGame.getState()) => state.screen === "table" && !state.graphicsPaused &&
      (kind === "pass" ? state.phase === "pass" && !state.result : !!state.result);
    function synchronize(state = useGame.getState()) {
      if (!allowed(state)) {
        // A modal escapes ancestor inert. Close synchronously on loss/phase
        // change, so the existing graphics-recovery overlay can own focus.
        if (dialog!.open) dialog!.close();
      } else if (dialog!.isConnected && !dialog!.open) {
        dialog!.showModal();
        initialFocus();
      }
    }
    const unsubscribe = useGame.subscribe(next => synchronize(next));
    synchronize();
    return () => { unsubscribe(); if (dialog.open) dialog.close(); };
  }, [kind]);
  useLayoutEffect(() => {
    // A result action (e.g. refund) may remove its own focused button while
    // retaining the terminal result. Keep focus in the same decision.
    const dialog = ref.current;
    if (dialog?.open && !dialog.contains(document.activeElement))
      dialog.querySelector<HTMLElement>("[data-decision-focus]")?.focus({ preventScroll: true });
  });
  return (
    <dialog ref={ref} id={kind === "pass" ? "club-pass-decision" : "club-result-decision"}
      aria-labelledby={title} aria-modal="true" className="club-decision-dialog pointer-events-auto"
      onCancel={event => event.preventDefault()}>
      <div className={"club-decision-layout " + (kind === "pass" ? "px-[min(1.5rem,24px)]" : "px-[min(1rem,16px)]")}>
        {children}
      </div>
    </dialog>
  );
}

export function ClubChrome() {
  const screen = useGame((s) => s.screen);
  const coins = useGame((s) => s.coins);
  const wins = useGame((s) => s.wins);
  const losses = useGame((s) => s.losses);
  const streak = useGame((s) => s.streak);
  const stakeOn = useGame((s) => s.stakeOn);
  const hud = useGame((s) => s.hud);
  const sub = useGame((s) => s.sub);
  const foulNotice = useGame((s) => s.foulNotice);
  const storageStatus = useGame((s) => s.storageStatus);
  const yourGroup = useGame((s) => s.yourGroup);
  const down = useGame((s) => s.down);
  const result = useGame((s) => s.result);
  const phase = useGame((s) => s.phase);
  const menuQuality = useGame((s) => s.menuQuality);
  const [qualityNote,setQualityNote] = useState("");
  const graphicsPaused = useGame((s) => s.graphicsPaused);
  const turn = useGame((s) => s.turn);
  const mode = useGame((s) => s.mode);
  const volume = useGame((s) => s.volume);
  const shake = useGame((s) => s.shake);
  const haptic = useGame((s) => s.haptic);
  const camera = useGame((s) => s.camera);
  const difficulty = useGame((s) => s.difficulty);
  const callPocket = useGame((s) => s.callPocket);
  const dailyBest = useGame((s) => s.dailyBest);
  const comebackUsed = useGame((s) => s.comebackUsed);
  const lastDaily = useGame((s) => s.lastDaily);
  const cue = useGame((s) => s.cue);
  const felt = useGame((s) => s.felt);
  const ownedCues = useGame((s) => s.ownedCues);
  const ownedFelts = useGame((s) => s.ownedFelts);
  const [note, setNote] = useState("");
  const [spin, setSpin] = useState({ x: 0, y: 0 });
  const [infoOpen, setInfoOpen] = useState(false);
  const [largeTextInfo, setLargeTextInfo] = useState(false);
  const menuHeading = useRef<HTMLParagraphElement>(null);
  const hudHeading = useRef<HTMLParagraphElement>(null);
  const decisionActive = screen === "table" && (phase === "pass" || !!result);
  const previousDecision = useRef(decisionActive);
  useLayoutEffect(() => {
    const exited = previousDecision.current && !decisionActive;
    previousDecision.current = decisionActive;
    if (!exited || graphicsPaused || document.querySelector("dialog:modal")) return;
    const target = screen === "menu" ? menuHeading.current : screen === "table" ? hudHeading.current : null;
    if (target?.isConnected && !target.closest("[inert]") && target.getClientRects().length)
      target.focus({ preventScroll: true });
  }, [decisionActive, graphicsPaused, screen]);
  const infoButton=useRef<HTMLButtonElement>(null);
  const rulesMenuButton=useRef<HTMLButtonElement>(null);
  const rulesHeading=useRef<HTMLHeadingElement>(null);
  const restoreRulesFocus=useRef(false);
  useEffect(()=>{
    if(graphicsPaused)return;
    if(screen==="howto")rulesHeading.current?.focus({preventScroll:true});
    else if(screen==="menu" && restoreRulesFocus.current){
      restoreRulesFocus.current=false;
      rulesMenuButton.current?.focus();
    }
  },[screen,graphicsPaused]);
  const closeRules=()=>{
    restoreRulesFocus.current=true;
    useGame.getState().patch({screen:"menu"});
  };
  const shortLayout=useMediaQuery(SHORT_TABLE), constrainedLayout=useMediaQuery(CONSTRAINED_TABLE);
  // At large text sizes a narrow inline ball/status panel can cover the
  // table and the shooting controls. Reuse the native Info dialog; the
  // ordinary compact portrait keeps its existing inline score panel.
  const modalInfo=shortLayout || (infoOpen && largeTextInfo);
  const inlineInfo=infoOpen && !modalInfo;
  const modalBlocking=constrainedLayout || (modalInfo && infoOpen);
  const toggleInfo=()=>{
    cancelPowerPull.current?.();
    if(infoOpen){setInfoOpen(false);return;}
    setLargeTextInfo(window.matchMedia("(orientation: portrait) and (max-width: 430px)").matches &&
      parseFloat(getComputedStyle(document.documentElement).fontSize)>=24);
    setInfoOpen(true);
  };
  useEffect(() => { setInfoOpen(false); }, [screen, mode, shortLayout, constrainedLayout, graphicsPaused]);
  useEffect(() => { if(phase==="pass" || phase==="over")setInfoOpen(false); }, [phase]);
  const cancelPowerPull = useRef<(() => void) | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const dailyTaken = lastDaily === today;

  const singleRack = mode === "nine" ? 9 : mode === "daily" ? 6 : null;
  const rackSize = singleRack ?? 15;
  const pottedCount = down.filter(n => n >= 1 && n <= rackSize).length;
  const groupLabel = mode === "nine" ? "Бейте младший шар"
    : mode === "daily" ? "Шесть шаров"
    : yourGroup === "solids" ? (mode === "hotseat" ? "Сплошные" : "Ваши — сплошные")
    : yourGroup === "stripes" ? (mode === "hotseat" ? "Полосатые" : "Ваши — полосатые")
    : "Стол открыт";

  function coinsLabel(n: number) {
    return `${n} очков`;
  }

  const scoreGroups=<>{singleRack !== null ? (
              <div data-camera-occluder className="flex min-w-0 flex-wrap gap-0.5 rounded-lg bg-ink px-2 py-1" role="group" aria-label="Шары партии">
                {Array.from({ length: singleRack }, (_, i) => i + 1).map(n => (
                  <Pip key={n} n={n} down={down.includes(n)} hot={false} />
                ))}
              </div>
            ) : (
              <>
                <div data-camera-occluder className="flex min-w-0 flex-wrap gap-0.5 rounded-lg bg-ink px-2 py-1" role="group" aria-label="Сплошные шары">
                  {SOLIDS.map((n) => (
                    <Pip key={n} n={n} down={down.includes(n)} hot={yourGroup === "solids"} />
                  ))}
                </div>
                <div data-camera-occluder className="flex min-w-0 flex-wrap justify-end gap-0.5 rounded-lg bg-ink px-2 py-1" role="group" aria-label="Полосатые шары">
                  {STRIPES.map((n) => (
                    <Pip key={n} n={n} down={down.includes(n)} hot={yourGroup === "stripes"} />
                  ))}
                </div>
              </>
            )}</>;
  const toolAction=(fn:()=>void)=>{
    cancelPowerPull.current?.();
    if(modalInfo)setInfoOpen(false);
    fn();
  };
  const tableToolButtons=<>{(mode === "practice" || mode === "daily") && (
                <button
                  className="h-12 shrink-0 rounded-xl border border-brass-dim bg-ink/80 px-3 text-sm text-ivory"
                  onClick={() => toolAction(()=>tableApi.current?.undo())}
                >
                  Назад
                </button>
              )}
              <button
                className="h-12 shrink-0 rounded-xl border border-brass-dim bg-ink/80 px-3 text-sm text-ivory"
                disabled={!canReplayFrom(phase, turn)}
                onClick={() => toolAction(()=>tableApi.current?.replay())}
              >
                Повтор
              </button>
              <button
                className="h-12 shrink-0 rounded-xl border border-brass-dim bg-ink/80 px-1.5 text-sm text-ivory"
                onFocus={e => {
                  if (!modalInfo && e.currentTarget.matches(":focus-visible")) {
                    e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                  }
                }}
                onClick={() => toolAction(()=>tableApi.current?.hint())}
              >
                <span className="block leading-tight">Подсказка</span>
                <span className="block leading-tight">{HINT_COST} очков</span>
              </button>
              {(mode === "practice" || mode === "daily" || mode === "nine") && (
                <button
                  className="h-12 shrink-0 rounded-xl border border-brass-dim bg-ink/80 px-3 text-sm text-ivory"
                  onClick={() => toolAction(()=>tableApi.current?.rerack())}
                >
                  Снова
                </button>
              )}</>;
  const firstClubMatch=wins===0 && losses===0;
  const practiceStart=<button
    className={"h-12 rounded-xl "+(firstClubMatch?"bg-brass font-semibold text-ink":"border border-brass text-ivory")}
    aria-describedby={firstClubMatch?"club-practice-guide":undefined}
    onClick={()=>tableApi.current?.startPractice()}>
    Тренировка
  </button>;
  const competitionStart=<>
    <button className={"h-12 rounded-xl "+(firstClubMatch?"border border-brass text-ivory":"bg-brass font-semibold text-ink")} onClick={()=>tableApi.current?.startEight()}>
      Восьмёрка
    </button>
    <button className={"h-12 rounded-xl "+(firstClubMatch?"border border-brass text-ivory":"bg-brass font-semibold text-ink")} onClick={()=>tableApi.current?.startNine()}>
      Девятка
    </button>
  </>;
  const menuAction=()=>toolAction(()=>tableApi.current?.backToMenu());

  return (
    <div inert={graphicsPaused} data-club-phase={phase} data-club-group-critical={mode==="nine" || !!yourGroup} className="pointer-events-none absolute inset-0 z-10 flex flex-col">
      <header className={"flex items-start justify-between gap-2 px-3 pt-2 sm:px-6" + (screen === "table" ? " club-table-header" : screen === "howto" ? " club-rules-masthead" : "")}>
        <div data-camera-occluder className="club-brand min-w-0 rounded-xl bg-ink px-3 py-2">
          <p className="font-display text-2xl leading-none tracking-wide text-brass sm:text-3xl">DALVETER</p>
          <p className="text-[10px] tracking-wide text-muted uppercase">DALVETER Billiard</p>
        </div>
        <div data-camera-occluder className="shrink-0 rounded-full border border-brass-dim bg-ink px-3 py-1.5 text-sm text-brass">
          {coinsLabel(coins)}
        </div>
      </header>

      {screen === "menu" && (
        <div className="mt-auto px-[min(1rem,16px)] pb-6 sm:px-[min(1.5rem,24px)]">
          <div className="rise pointer-events-auto mx-auto max-h-[70vh] w-full max-w-md overflow-y-auto rounded-2xl border border-brass-dim bg-ink/88 px-[min(1.25rem,20px)] py-5 shadow-2xl backdrop-blur-md">
            <p ref={menuHeading} tabIndex={-1} className="font-display text-2xl text-ivory">Частный стол</p>
            <p className="mt-1 text-sm text-muted">
              Восьмёрка против клуба. Сукно, борта и кий — ваши. Победы {wins} · поражения {losses}
              {streak > 1 ? ` · серия ${streak}` : ""}
            </p>
            {firstClubMatch && <p id="club-practice-guide" className="mt-2 text-xs leading-snug text-muted">
              <span className="font-semibold text-brass">Начните с тренировки без взноса.</span> Коснитесь стола для прицела, потяните «Сила» вниз и отпустите.
            </p>}
            <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(7rem,45%)),1fr))] gap-2">
              {firstClubMatch?<>{practiceStart}{competitionStart}</>:<>{competitionStart}{practiceStart}</>}
              <button className="h-12 rounded-xl border border-brass text-ivory" onClick={() => tableApi.current?.startDaily()}>
                Стол дня{dailyBest > 0 ? ` · ${dailyBest}` : ""}
              </button>
              <button className="h-12 rounded-xl border border-brass-dim text-ivory" onClick={() => tableApi.current?.startHotseat()}>
                Двое
              </button>
              <button className="h-12 rounded-xl border border-brass-dim text-ivory" onClick={() => useGame.getState().patch({ screen: "shop" })}>
                Лавка
              </button>
            </div>
            <button
              ref={rulesMenuButton}
              className="mt-2 h-11 w-full rounded-xl border border-brass-dim text-sm text-ivory"
              onClick={() => useGame.getState().patch({ screen: "howto" })}
            >
              Правила
            </button>
            {phase === "attract" && !graphicsPaused && <ProfileProgress />}
            <div role="group" aria-label="Сложность соперника" className="mt-3 grid grid-cols-3 gap-1 rounded-full border border-brass-dim p-0.5 text-sm">
              {(
                [
                  ["soft", "Мягкий"],
                  ["club", "Клуб"],
                  ["sharp", "Острый"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={difficulty === id}
                  className={"h-10 rounded-full " + (difficulty === id ? "bg-brass font-semibold text-ink" : "text-ivory")}
                  onClick={() => useGame.getState().setDifficulty(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className="mt-2 flex h-11 w-full items-center justify-between rounded-xl border border-brass-dim px-3 text-sm text-ivory"
              role="switch" aria-label="Заказ лузы" aria-checked={callPocket}
              onClick={() => useGame.getState().setCallPocket(!callPocket)}
            >
              <span>Заказ лузы</span>
              <span className={callPocket ? "text-brass" : "text-muted"}>{callPocket ? "да" : "нет"}</span>
            </button>
            <button
              className="mt-3 flex h-11 w-full items-center justify-between rounded-xl border border-brass-dim px-3 text-sm text-ivory"
              role="switch" aria-label={`Игровой взнос ${STAKE} очков`} aria-checked={stakeOn}
              onClick={() => useGame.getState().toggleStake()}
              disabled={!stakeOn && coins < STAKE}
            >
              <span>Игровой взнос {STAKE} очков</span>
              <span className={stakeOn ? "text-brass" : "text-muted"}>{stakeOn ? "в игре" : "выкл"}</span>
            </button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                className="h-11 rounded-xl border border-brass-dim text-sm text-ivory"
                disabled={dailyTaken}
                onClick={() => {
                  const ok = useGame.getState().claimDaily();
                  setNote(ok ? "Дневной сбор: 150 очков" : "Сегодня сбор уже взят");
                }}
              >
                {dailyTaken ? "Сбор взят" : "Дневной сбор"}
              </button>
              <button
                className="h-11 rounded-xl border border-brass-dim text-sm text-ivory"
                onClick={() => {
                  const ok = useGame.getState().claimChalk();
                  setNote(ok ? "Мел клуба: 40 очков" : "Мел ещё на кии — минута");
                }}
              >
                Мел · 40 очков
              </button>
            </div>
            {note ? <p className="mt-2 text-sm text-brass">{note}</p> : null}
            <label className="mt-3 flex items-center gap-3 text-sm text-muted">
              <span className="w-16">Звук</span>
              <input
                suppressHydrationWarning
                className="h-1 flex-1 accent-brass"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => useGame.getState().setVolume(Number(e.target.value))}
              />
            </label>
            <button
              className="mt-2 text-left text-sm text-muted"
              role="switch" aria-label="Тряска камеры" aria-checked={shake}
              onClick={() => useGame.getState().setShake(!shake)}
            >
              Тряска камеры: {shake ? "да" : "нет"}
            </button>
            <button
              className="mt-1 text-left text-sm text-muted"
              role="switch" aria-label="Вибрация" aria-checked={haptic}
              onClick={() => useGame.getState().setHaptic(!haptic)}
            >
              Вибрация: {haptic ? "да" : "нет"}
            </button>
            {phase === "attract" && mode === null && !graphicsPaused && <div className="mt-3">
              <label htmlFor="club-quality" className="block text-sm text-ivory">Качество графики</label>
              <select id="club-quality" value={menuQuality} aria-describedby="club-quality-help club-quality-scope"
                className="mt-1 min-h-11 w-full rounded-xl border border-brass-dim bg-ink px-[8px] text-sm text-ivory"
                onChange={event=>{
                  const next=event.currentTarget.value;
                  if(!isMenuQuality(next))return;
                  tableApi.current?.selectMenuQuality(next);
                  setQualityNote(useGame.getState().menuQuality===next?"":"Стол пока не готов к смене качества. Попробуйте ещё раз.");
                }}>
                <option value="standard">Обычное</option>
                <option value="low">Низкое</option>
                <option value="medium">Среднее</option>
                <option value="high">Высокое</option>
                <option value="adaptive">Авто</option>
              </select>
              <p id="club-quality-help" className="mt-1 text-xs text-muted [overflow-wrap:anywhere]">Обычное: стандартные настройки. Низкое: без динамических теней. Авто: подбор при выборе.</p>
              <p id="club-quality-scope" className="mt-1 text-xs text-muted">Можно менять между партиями. Выбор действует до перезагрузки страницы и не сохраняется в профиле.</p>
              {qualityNote && <p role="status" className="mt-1 text-xs text-brass">{qualityNote}</p>}
            </div>}
            {phase === "attract" && <ProfileTransfer />}
          </div>
        </div>
      )}

      {screen === "shop" && (
        <div className="pointer-events-auto mt-4 flex-1 overflow-y-auto px-4 pb-6 sm:px-6">
          <div className="rise mx-auto w-full max-w-lg rounded-2xl border border-brass-dim bg-ink/92 p-5 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-3xl text-ivory">Лавка</h2>
              <button className="text-sm text-brass" onClick={() => useGame.getState().patch({ screen: "menu" })}>
                Назад
              </button>
            </div>
            <p className="mt-1 text-sm text-muted">Кии и сукно. Покупка списывает клубные очки, сразу надевает.</p>
            <h3 className="mt-4 text-xs tracking-[0.18em] text-brass uppercase">Кии</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {CUES.map((item) => (
                <ShopRow
                  key={item.id}
                  title={item.name}
                  note={item.note}
                  owned={ownedCues.includes(item.id)}
                  equipped={cue === item.id}
                  price={item.price}
                  onBuy={() => {
                    const ok = useGame.getState().buyCue(item.id as CueId);
                    setNote(ok ? `${item.name} на стойке` : "Не хватает очков");
                  }}
                />
              ))}
            </ul>
            <h3 className="mt-4 text-xs tracking-[0.18em] text-brass uppercase">Сукно</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {FELTS.map((item) => (
                <ShopRow
                  key={item.id}
                  title={item.name}
                  note="Цвет стола"
                  swatch={item.color}
                  owned={ownedFelts.includes(item.id)}
                  equipped={felt === item.id}
                  price={item.price}
                  onBuy={() => {
                    const ok = useGame.getState().buyFelt(item.id as FeltId);
                    setNote(ok ? `${item.name} натянуто` : "Не хватает очков");
                  }}
                />
              ))}
            </ul>
            {note ? <p className="mt-3 text-sm text-brass">{note}</p> : null}
          </div>
        </div>
      )}

      {screen === "howto" && (
        <div className="club-rules-shell pointer-events-auto px-4 sm:px-6">
          <section aria-labelledby="club-rules-title"
            className="club-rules-panel rise mx-auto rounded-2xl border border-brass-dim bg-ink text-ivory"
            onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();closeRules();}}}>
            <div className="club-rules-header">
              <h2 id="club-rules-title" ref={rulesHeading} tabIndex={-1} className="font-display text-brass">Как играют</h2>
              <button
                className="club-rules-return rounded-xl bg-brass font-semibold text-ink"
                onClick={closeRules}
              >
                К столу
              </button>
            </div>
            <div className="club-rules-scroll" tabIndex={0} role="region" aria-label="Правила и управление">
              <section aria-labelledby="rules-controls">
                <h3 id="rules-controls">Управление</h3>
                <ul>
                  <li>«Сверху» — общий вид стола. «От кия» — взгляд вдоль кия.</li>
                  <li>Касание и протяжка по сукну только крутят прицел. Короткое касание целится в точку.</li>
                  <li>Сила отдельно: полоска справа. Потяните вниз и отпустите — кий замахивается и бьёт.</li>
                  <li>Стрелки и кнопки уточняют прицел, пробел заряжает удар.</li>
                  <li>Кружок «винт» сдвигает точку удара: бок и оттяжку.</li>
                </ul>
              </section>
              <section aria-labelledby="rules-match">
                <h3 id="rules-match">Правила партии</h3>
                <ul>
                  <li>Свой шар в лузе — бьёте ещё. Чужой шар первым или биток в лузе — фол и биток сопернику.</li>
                  <li>Восьмёрка последней, без фола. Раньше времени — стол проигран.</li>
                  <li>Девятка: бейте младший шар на столе. Девятый в лузу заканчивает партию.</li>
                  <li>Заказ лузы: коснитесь лузы до удара. Шар в другую не считается.</li>
                </ul>
              </section>
              <section aria-labelledby="rules-extra">
                <h3 id="rules-extra">Режимы и помощь</h3>
                <ul>
                  <li>Стол дня — одни и те же шесть шаров. В тренировке «Назад» отменяет удар.</li>
                  <li>Кий из лавки меняет мазь и винт. Подсказка стоит 20 очков.</li>
                </ul>
              </section>
            </div>
          </section>
        </div>
      )}

      {storageStatus !== "ready" && (
        <p data-camera-occluder role="status" className="pointer-events-none mx-4 mt-1 max-w-md rounded-lg bg-ink px-3 py-2 text-xs text-brass">
          {storageStatus === "session-only" ? "Хранилище недоступно: прогресс этой сессии не сохранится."
            : storageStatus === "conflict" ? "Профиль изменён в другой вкладке. Сохранение здесь остановлено. В меню скачайте профиль сессии и сохранённую копию. Проверьте оба файла до обновления."
            : storageStatus === "protected" ? "Исходный профиль не распознан полностью. Запись отключена; в меню скачайте необработанную копию."
            : "Не удалось сохранить прогресс. Следующее изменение попробует запись снова. Скачайте профиль до закрытия страницы."}
        </p>
      )}

      {screen === "table" && (
        <>
          <div inert={decisionActive} className="club-hud-shell pointer-events-none px-3 pt-1.5 pr-20 sm:px-6 sm:pr-24">
            <div data-camera-occluder className={"club-hud-panel flex w-fit flex-col items-start rounded-xl bg-ink px-3 py-2" + (inlineInfo ? " club-info-open" : "")}>
              <div className="club-hud-copy min-w-0">
                <div className="club-hud-title-row">
                  <p ref={hudHeading} tabIndex={-1} className="club-hud-title font-display text-xl leading-tight text-ivory">{hud}</p>
                  <span className="club-compact-coins hidden text-xs text-brass">{coinsLabel(coins)}</span>
                </div>
                <p className={"club-hud-sub max-w-sm text-sm leading-snug text-muted" + (phase === "hand" ? " club-hud-essential" : "")}>{sub}</p>
                <p className="club-hud-group mt-1 text-xs tracking-wide text-brass uppercase">
                  {groupLabel}
                  <span className="club-compact-progress hidden" aria-label={`Забито ${pottedCount} из ${rackSize} шаров`}> · {pottedCount}/{rackSize}</span>
                </p>
                <FoulBanner text={phase === "over" || result ? null : foulNotice} inline={phase === "hand"} visuallyHidden={phase === "pass"} />
              </div>
              <div className="club-hud-control-row flex items-center gap-2">
                <div role="group" aria-label="Предпочитаемый ракурс камеры" className="club-camera-controls pointer-events-auto mt-2 inline-flex rounded-full border border-brass-dim bg-ink/80 p-0.5">
                  <button
                    className={
                      "h-11 rounded-full px-3 text-sm " + (camera === "over" ? "bg-brass font-semibold text-ink" : "text-ivory")
                    }
                    aria-pressed={camera === "over"}
                    onClick={() => useGame.getState().setCamera("over")}
                  >
                    Сверху
                  </button>
                  <button
                    className={
                      "h-11 rounded-full px-3 text-sm " + (camera === "eye" ? "bg-brass font-semibold text-ink" : "text-ivory")
                    }
                    aria-pressed={camera === "eye"}
                    onClick={() => useGame.getState().setCamera("eye")}
                  >
                    От кия
                  </button>
                </div>
                <button
                  className="club-info-toggle pointer-events-auto hidden h-11 min-w-11 rounded-xl border border-brass-dim bg-ink px-2 text-sm text-ivory"
                  ref={infoButton}
                  aria-expanded={infoOpen}
                  aria-controls="club-score-details"
                  aria-label="Информация о ходе и шарах"
                  onClick={toggleInfo}
                >
                  {infoOpen ? "Скрыть" : "Инфо"}
                </button>
              </div>
            </div>
          </div>
          {modalInfo && (!infoOpen || graphicsPaused || constrainedLayout || phase==="pass" || phase==="over" || !!result) && <div id="club-score-details" hidden />}
          {!modalInfo && <div id="club-score-details" className={"club-pips mt-1 flex justify-between gap-2 px-3 pr-20 sm:px-6 sm:pr-24" + (inlineInfo ? " club-info-open" : "")}>
            {scoreGroups}
          </div>}
          <PowerPull disabled={graphicsPaused || modalBlocking || phase !== "aim" || turn !== "you"} cancelRef={cancelPowerPull} />
          <div inert={decisionActive} data-camera-occluder className="club-footer pointer-events-auto gap-[min(.5rem,8px)] px-[min(1rem,16px)] pb-[min(1rem,16px)] sm:px-[min(1.5rem,24px)]">
            <div className="flex shrink-0 gap-[min(.5rem,8px)]">
              <HoldNudge dir={-1} label="Прицел левее" disabled={modalBlocking} />
              <HoldNudge dir={1} label="Прицел правее" disabled={modalBlocking} />
            </div>
            <button
              className="club-menu min-h-[48px] min-w-[44px] shrink-0 rounded-xl border border-brass bg-ink px-[2px] py-[min(.25rem,4px)] text-sm font-semibold text-ivory min-[480px]:px-2"
              onClick={() => { cancelPowerPull.current?.(); tableApi.current?.backToMenu(); }}
            >
              Меню
            </button>
            <div className="club-footer-actions flex h-12 min-w-0 gap-2 overflow-x-auto" role="group" aria-label="Дополнительные инструменты стола">
              {!modalInfo && tableToolButtons}
            </div>
            <div className="club-footer-spin shrink-0">
              <SpinPad
                x={spin.x}
                y={spin.y}
                disabled={graphicsPaused || modalBlocking || phase !== "aim" || turn !== "you" || decisionActive}
                onChange={(x, y) => {
                  setSpin({ x, y });
                  tableApi.current?.setSpin(x, y);
                }}
              />
            </div>
          </div>
          {!graphicsPaused && constrainedLayout && (
            <TableDetailsDialog limited close={()=>{}}>
              <div className="club-details-top">
                <h2 id="club-details-heading">Недостаточно места для стола</h2>
                <button className="club-dialog-action" onClick={menuAction}>Меню</button>
              </div>
              <p>Увеличьте доступную область: поверните устройство, если это помогает, или уменьшите масштаб страницы. Партия не сбрасывается. Уже начатый удар или ход клуба продолжится.</p>
              <p className="club-details-hud">{hud}</p>
              <p>{sub}</p>
              {foulNotice && <p className="club-details-foul">Фол: {foulNotice}</p>}
              {result && <p>{result.detail}</p>}
            </TableDetailsDialog>
          )}
          {!graphicsPaused && !constrainedLayout && modalInfo && infoOpen && phase!=="pass" && phase!=="over" && !result && (
            <TableDetailsDialog limited={false} close={()=>setInfoOpen(false)} returnFocus={infoButton}>
              <div className="club-details-top">
                <h2 id="club-details-heading">Информация и инструменты</h2>
                <button className="club-dialog-action" onClick={()=>setInfoOpen(false)}>К столу</button>
              </div>
              <p className="club-details-hud">{hud} · {coinsLabel(coins)}</p>
              <p>{sub}</p>
              {foulNotice && <p className="club-details-foul">Фол: {foulNotice}</p>}
              <p>{groupLabel} · Забито {pottedCount}/{rackSize}</p>
              <div className="club-details-pips">{scoreGroups}</div>
              <div className="club-details-tools" role="group" aria-label="Дополнительные инструменты стола">{tableToolButtons}</div>
            </TableDetailsDialog>
          )}
          {!graphicsPaused && !constrainedLayout && phase === "pass" && !result && (
            <PhaseDecisionDialog kind="pass">
              <button data-decision-focus className="w-full max-w-sm rounded-2xl bg-brass px-[min(1.5rem,24px)] py-[min(2rem,32px)] text-ink [overflow-wrap:anywhere]" onClick={() => tableApi.current?.ready()}>
                <span id="club-pass-title" className="block font-display text-3xl">{hud}</span>
                {foulNotice && <span className="mt-2 block text-sm">Фол: {foulNotice}</span>}
                <span className="mt-2 block text-sm">Нажмите, когда телефон у соперника</span>
              </button>
            </PhaseDecisionDialog>
          )}
          {!graphicsPaused && !constrainedLayout && result && (
            <PhaseDecisionDialog kind="result">
              <div className="rise w-full max-w-sm rounded-2xl border border-brass bg-ink p-[min(1.25rem,20px)] [overflow-wrap:anywhere]">
                <h2 id="club-result-title" data-decision-focus tabIndex={-1} className="font-display text-4xl text-brass">{result.title}</h2>
                <p className="mt-2 text-sm text-ivory">{result.detail}</p>
                <p className="mt-2 text-sm text-muted">
                  {result.delta > 0 ? `+${result.delta} очков` : result.delta < 0 ? `${result.delta} очков` : "Без игрового взноса"}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    className="min-h-12 rounded-xl bg-brass px-1 py-1 font-semibold text-ink"
                    onClick={() => {
                      if (mode === "nine") tableApi.current?.startNine();
                      else if (mode === "daily") tableApi.current?.startDaily();
                      else if (mode === "hotseat") tableApi.current?.startHotseat();
                      else if (mode === "practice") tableApi.current?.startPractice();
                      else tableApi.current?.startEight();
                    }}
                  >
                    Ещё стол
                  </button>
                  <button
                    className="min-h-12 rounded-xl border border-brass px-1 py-1 text-ivory"
                    onClick={() => { cancelPowerPull.current?.(); tableApi.current?.backToMenu(); }}
                  >
                    В клуб
                  </button>
                </div>
                {!result.win && stakeOn && !comebackUsed ? (
                  <button
                    className="mt-2 min-h-12 w-full rounded-xl border border-brass px-1 py-1 text-sm text-ivory"
                    onClick={() => tableApi.current?.comeback()}
                  >
                    Отыграться — вернуть очки
                  </button>
                ) : null}
              </div>
            </PhaseDecisionDialog>
          )}
        </>
      )}
    </div>
  );
}

function PowerPull({ disabled, cancelRef }: { disabled: boolean; cancelRef: RefObject<(() => void) | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<PowerDrag | null>(null);
  const commit = useCallback((next: PullTransition) => {
    const previous = drag.current;
    drag.current = next.drag;
    if (next.power !== undefined) tableApi.current?.setPower(next.power);
    if (next.release) tableApi.current?.releaseShot();
    if (previous && !next.drag) {
      const el = ref.current;
      try { if (el?.hasPointerCapture(previous.pointerId)) el.releasePointerCapture(previous.pointerId); } catch { /* capture was released */ }
    }
  }, []);
  const cancel = useCallback(() => commit(transitionPowerPull(drag.current, { type: "reset" })), [commit]);
  useEffect(() => {
    const unsubGraphics = useGame.subscribe((state, prev) => { if (state.graphicsPaused && !prev.graphicsPaused) cancel(); });
    cancelRef.current = cancel;
    const onVisibilityChange = () => { if (document.visibilityState !== "visible") cancel(); };
    window.addEventListener("blur", cancel);
    window.addEventListener("resize", cancel);
    window.addEventListener("dv-camera-layout", cancel);
    window.addEventListener("pagehide", cancel);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      unsubGraphics();
      cancel();
      if (cancelRef.current === cancel) cancelRef.current = null;
      window.removeEventListener("blur", cancel);
      window.removeEventListener("resize", cancel);
      window.removeEventListener("dv-camera-layout", cancel);
      window.removeEventListener("pagehide", cancel);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [cancelRef, cancel]);
  useEffect(() => { if (disabled) cancel(); }, [disabled, cancel]);
  function enabledNow() {
    const s = useGame.getState();
    return !disabled && !tableModalOpen() && !s.graphicsPaused && s.screen === "table" && s.phase === "aim" && s.turn === "you";
  }

  return (
    <div
      ref={ref}
      data-camera-occluder
      className={
        "club-power-pull pointer-events-auto absolute right-2 flex w-16 touch-none flex-col items-center select-none " +
        (disabled ? "opacity-40" : "")
      }
      onPointerDown={(e) => {
        if (drag.current) return;
        const next = transitionPowerPull(drag.current, {
          type: "start", pointerId: e.pointerId, clientY: e.clientY,
          bounds: e.currentTarget.getBoundingClientRect(), enabled: enabledNow(), primary: e.isPrimary, button: e.button,
        });
        if (!next.drag) return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { return; }
        commit(next);
      }}
      onPointerMove={(e) => {
        if (drag.current?.pointerId !== e.pointerId) return;
        commit(transitionPowerPull(drag.current, { type: "move", pointerId: e.pointerId, clientY: e.clientY, bounds: e.currentTarget.getBoundingClientRect(), enabled: enabledNow() }));
      }}
      onPointerUp={(e) => {
        if (drag.current?.pointerId !== e.pointerId) return;
        commit(transitionPowerPull(drag.current, { type: "up", pointerId: e.pointerId, clientY: e.clientY, bounds: e.currentTarget.getBoundingClientRect(), enabled: enabledNow() }));
      }}
      onPointerCancel={(e) => commit(transitionPowerPull(drag.current, { type: "cancel", pointerId: e.pointerId }))}
      onLostPointerCapture={(e) => commit(transitionPowerPull(drag.current, { type: "cancel", pointerId: e.pointerId }))}
      aria-label="Сила удара"
      aria-disabled={disabled}
    >
      <div className="relative w-full flex-1">
        <div className="absolute inset-y-0 left-1/2 w-3 -translate-x-1/2 overflow-hidden rounded-full border border-brass-dim bg-ink/80">
          <div id="dv-power" className="absolute inset-x-0 bottom-0 h-full origin-bottom bg-brass" />
        </div>
      </div>
      <span className="mt-1 rounded bg-ink px-1 text-xs tracking-widest text-brass uppercase">Сила</span>
    </div>
  );
}

function HoldNudge({ dir, label, disabled }: { dir: number; label: string; disabled: boolean }) {
  const timer = useRef(0);
  const capture=useRef<{el:HTMLButtonElement;id:number}|null>(null);
  function stop() {
    window.clearInterval(timer.current);
    timer.current = 0;
    const owned=capture.current;capture.current=null;
    try { if(owned?.el.hasPointerCapture(owned.id))owned.el.releasePointerCapture(owned.id); } catch { /* native pointer ended */ }
  }
  useEffect(() => {
    const unsub = useGame.subscribe((s) => { if (s.graphicsPaused) stop(); });
    window.addEventListener("blur", stop);
    window.addEventListener("resize", stop);
    window.addEventListener("dv-camera-layout", stop);
    return () => { unsub(); stop(); window.removeEventListener("blur", stop); window.removeEventListener("resize", stop); window.removeEventListener("dv-camera-layout", stop); };

  }, []);
  useEffect(()=>{ if(disabled)stop(); },[disabled]);
  return (
    <button
      disabled={disabled}
      className="h-[48px] min-w-[48px] rounded-xl border border-brass bg-ink/80 text-[min(1.125rem,24px)] leading-none text-ivory"
      aria-label={label}
      onClick={(e) => {
        // Keyboard/semantic button activation has no pointer down. Pointer clicks
        // already nudged on down (and may have repeated), so never apply them twice.
        if (e.detail === 0 && !disabled && !tableModalOpen()) tableApi.current?.nudge(dir);
      }}
      onPointerDown={(e) => {
        if(disabled || tableModalOpen()) return;
        stop();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { return; }
        capture.current={el:e.currentTarget,id:e.pointerId};
        tableApi.current?.nudge(dir);
        timer.current = window.setInterval(() => { if(tableModalOpen())stop(); else tableApi.current?.nudge(dir); }, 70);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
    >
      {dir < 0 ? "←" : "→"}
    </button>
  );
}

function ShopRow({
  title,
  note,
  price,
  owned,
  equipped,
  swatch,
  onBuy,
}: {
  title: string;
  note: string;
  price: number;
  owned: boolean;
  equipped: boolean;
  swatch?: string;
  onBuy: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-brass-dim px-3 py-2">
      {swatch ? <span className="size-8 shrink-0 rounded-full border border-brass-dim" style={{ background: swatch }} /> : null}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ivory">{title}</p>
        <p className="text-xs text-muted">{note}</p>
      </div>
      <button className="h-10 shrink-0 rounded-lg bg-brass px-3 text-sm font-semibold text-ink" onClick={onBuy}>
        {equipped ? "На столе" : owned ? "Надеть" : `${price} очков`}
      </button>
    </li>
  );
}

function SpinPad({
  x,
  y,
  disabled,
  onChange,
}: {
  x: number;
  y: number;
  disabled: boolean;
  onChange: (x: number, y: number) => void;
}) {
  const capture=useRef<{el:HTMLButtonElement;id:number}|null>(null);
  const release=useCallback(()=>{
    const owned=capture.current;capture.current=null;
    try { if(owned?.el.hasPointerCapture(owned.id))owned.el.releasePointerCapture(owned.id); } catch { /* native pointer ended */ }
  },[]);
  const liveAllowed=(s=useGame.getState())=>!s.graphicsPaused && !s.result &&
    s.screen==="table" && s.phase==="aim" && s.turn==="you";
  useEffect(()=>{
    // Store transitions can precede the disabled prop commit. Release at
    // invalidation, even if a later transition returns to the same phase.
    const off=useGame.subscribe(s=>{if(!liveAllowed(s))release();});
    const lifeEvents=["blur","resize","dv-camera-layout","pagehide"] as const;
    const visibility=()=>{if(document.visibilityState!=="visible")release();};
    for(const name of lifeEvents)window.addEventListener(name,release);
    document.addEventListener("visibilitychange",visibility);
    return ()=>{
      off();
      for(const name of lifeEvents)window.removeEventListener(name,release);
      document.removeEventListener("visibilitychange",visibility);
      release();
    };
  },[release]);
  useEffect(()=>{if(disabled)release();},[disabled,release]);
  function setFrom(el: HTMLButtonElement, clientX: number, clientY: number) {
    const r = el.getBoundingClientRect();
    if(r.width<=0 || r.height<=0 || ![r.left,r.top,r.width,r.height,clientX,clientY].every(Number.isFinite)){
      release();return;
    }
    const nx = Math.max(-1, Math.min(1, ((clientX - r.left) / r.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, -(((clientY - r.top) / r.height) * 2 - 1)));
    onChange(nx, ny);
  }
  function enabledNow() {
    return !disabled && !tableModalOpen() && liveAllowed() && document.visibilityState==="visible";
  }
  const step=(v:number,delta:number)=>Math.max(-1,Math.min(1,Number((v+delta).toFixed(10))));
  const description=(v:number,negative:string,positive:string)=>{
    const pct=Math.round(Math.abs(v)*100);
    return pct===0?"0%":`${v<0?negative:positive} ${pct}%`;
  };
  return (<>
    <button
      type="button"
      disabled={disabled}
      className="club-spin-pad relative size-20 max-h-[80px] max-w-[80px] touch-none select-none rounded-full border border-brass bg-ivory/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass"
      onKeyDown={(e)=>{
        if(e.altKey||e.ctrlKey||e.metaKey||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home"].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        if(!enabledNow()||capture.current)return;
        switch(e.key){
          case "ArrowLeft":onChange(step(x,-.1),y);break;
          case "ArrowRight":onChange(step(x,.1),y);break;
          case "ArrowUp":onChange(x,step(y,.1));break;
          case "ArrowDown":onChange(x,step(y,-.1));break;
          case "Home":onChange(0,0);break;
        }
      }}
      onClick={(e)=>{
        // Pointer/touch already set the coordinates on down and on drag.
        // Native keyboard or assistive activation has no pointer click count.
        if(e.detail===0 && enabledNow() && !capture.current)onChange(0,0);
      }}
      onPointerDown={(e) => {
        if (!enabledNow()){release();return;}
        if(capture.current || !e.isPrimary || e.button!==0)return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { return; }
        capture.current={el:e.currentTarget,id:e.pointerId};
        setFrom(e.currentTarget, e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if(capture.current?.id!==e.pointerId)return;
        if(!enabledNow() || !e.isPrimary || !(e.buttons&1)){release();return;}
        setFrom(e.currentTarget, e.clientX, e.clientY);
      }}
      onPointerUp={e=>{if(capture.current?.id===e.pointerId)release();}}
      onPointerCancel={e=>{if(capture.current?.id===e.pointerId)release();}}
      onLostPointerCapture={e=>{if(capture.current?.id===e.pointerId)release();}}
      aria-label="Винт и оттяжка"
      aria-describedby="club-spin-help club-spin-values"
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home Enter Space"
      title="Стрелки меняют винт и оттяжку; Enter, пробел или Home — по центру"
    >
      <span aria-hidden="true" className="absolute top-1/2 left-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brass-dim" />
      <span
        aria-hidden="true"
        className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink"
        style={{ left: `${50 + x * 36}%`, top: `${50 - y * 36}%` }}
      />
    </button>
    <span id="club-spin-help" className="sr-only">Стрелки влево и вправо меняют боковой винт, вверх и вниз — накат и оттяжку с шагом 10%. Enter, пробел или Home возвращают в центр. Можно нажать или перетащить метку указателем.</span>
    <span id="club-spin-values" className="sr-only" aria-live="polite" aria-atomic="true">Боковой винт: {description(x,"левый","правый")}. Вертикальный винт: {description(y,"оттяжка","накат")}.</span>
  </>);
}
