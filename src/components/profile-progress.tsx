import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { deriveProgression, type DerivedAchievement } from "@/game/derived-achievements";
import { useGame } from "@/game/store";

const TITLE = "Прогресс и достижения";
const format = new Intl.NumberFormat("ru-RU");
const rateFormat = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function count(value: number | null): string {
  return value === null ? "Нет данных" : format.format(value);
}
function recorded(value: string | null): string {
  // Avoid converting large decimal totals to a rounded JS Number.
  return value === null ? "Нет данных" : value;
}
function allowed(s = useGame.getState()) {
  return s.screen === "menu" && s.phase === "attract" && !s.graphicsPaused;
}
const statusText = { earned: "Достигнуто", pending: "В процессе", unavailable: "Недостаточно данных" } as const;

function AchievementRow({ item }: { item: DerivedAchievement }) {
  const { progress, state } = item;
  const isCount = progress.kind === "at-least";
  let detail: string;
  if (state === "unavailable") detail = "Нет достоверной записи";
  else if (isCount) detail = `${progress.current} из ${progress.target}`;
  else detail = progress.current === null ? "Пока нет рекорда" : `Рекорд: ${progress.current} уд.`;
  return (
    <li data-achievement-id={item.id} className={
      "min-w-0 rounded-xl border p-[10px] " + (state === "earned" ? "border-brass bg-ink-2" : "border-brass-dim")
    }>
      <div className="flex flex-wrap items-baseline justify-between gap-x-[8px] gap-y-[2px]">
        <p className="font-semibold text-ivory">{item.title}</p>
        <span className={"text-xs " + (state === "earned" ? "font-semibold text-brass" : "text-muted")}>{statusText[state]}</span>
      </div>
      <p className="mt-1 text-xs leading-snug text-muted">{item.detail}</p>
      <p className="mt-1 text-xs text-ivory">{detail}</p>
      {isCount && progress.current !== null && (
        <progress aria-label={`Прогресс: ${item.title}`} value={progress.current} max={progress.target}
          className="mt-[6px] block h-[7px] w-full appearance-none overflow-hidden rounded-full bg-brass-dim/25 [&::-webkit-progress-bar]:bg-brass-dim/25 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-brass [&::-moz-progress-bar]:bg-brass" />
      )}
    </li>
  );
}

/** Read-only view of the existing V1 profile. Native menu dialog, no save/award or extra state in the store. */
export function ProfileProgress() {
  const wins = useGame(s => s.wins), losses = useGame(s => s.losses);
  const streak = useGame(s => s.streak), bestStreak = useGame(s => s.bestStreak);
  const dailyBest = useGame(s => s.dailyBest);
  const cue = useGame(s => s.cue), ownedCues = useGame(s => s.ownedCues);
  const felt = useGame(s => s.felt), ownedFelts = useGame(s => s.ownedFelts);
  const storageStatus = useGame(s => s.storageStatus);
  const profile = useMemo(() => deriveProgression({ wins, losses, streak, bestStreak, dailyBest, cue, ownedCues, felt, ownedFelts }),
    [wins, losses, streak, bestStreak, dailyBest, cue, ownedCues, felt, ownedFelts]);
  const { metrics } = profile;
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const scrollBody = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState(false);

  function returnFocus() {
    const button = opener.current;
    if (allowed() && button?.isConnected && !button.closest("[inert]") && !document.querySelector("dialog:modal")) {
      button.focus({ preventScroll: true });
    }
  }
  function closePanel() {
    if (dialog.current?.open) dialog.current.close();
    setOpen(false);
    returnFocus();
  }
  function openPanel() {
    const panel = dialog.current;
    if (!allowed() || !panel || panel.open || document.querySelector("dialog:modal")) return;
    try {
      panel.showModal();
      setOpen(true); setFailure(false);
      if (scrollBody.current) scrollBody.current.scrollTop = 0;
      closer.current?.focus({ preventScroll: true });
    } catch { setFailure(true); }
  }
  useLayoutEffect(() => {
    const panel = dialog.current;
    const stop = useGame.subscribe((next, previous) => {
      // Close the native top layer synchronously on loss/exit so it cannot hide graphics recovery.
      if (allowed(previous) && !allowed(next) && panel?.open) {
        panel.close(); setOpen(false);
      }
    });
    return () => { stop(); if (panel?.open) panel.close(); };
  }, []);

  const summary = [
    ["Записанные исходы", recorded(metrics.recordedResults)],
    ["Победы", count(metrics.wins)], ["Поражения", count(metrics.losses)],
    ["Доля побед", metrics.winRateTenths === null
      ? metrics.recordedResults === "0" ? "Пока нет результатов" : "Нет данных"
      : `${rateFormat.format(metrics.winRateTenths / 10)}%`],
    ["Текущая серия", count(metrics.streak)], ["Лучшая серия", count(metrics.bestStreak)],
    ["Рекорд стола дня", metrics.dailyBest === null ? "Нет данных" : metrics.dailyBest === 0 ? "Нет рекорда" : `${format.format(metrics.dailyBest)} уд.`],
    ["Кии в коллекции", metrics.cues === null ? "Нет данных" : `${metrics.cues} из 4`],
    ["Виды сукна", metrics.felts === null ? "Нет данных" : `${metrics.felts} из 4`],
  ] as const;

  return (
    <>
      <button ref={opener} type="button" className="mt-2 block min-h-[44px] w-full rounded-xl border border-brass-dim px-[8px] py-[6px] text-sm text-ivory [overflow-wrap:anywhere]"
        aria-label={TITLE} aria-haspopup="dialog" aria-controls="profile-progress-dialog" aria-expanded={open}
        aria-describedby="profile-progress-count" onClick={openPanel}>
        <span className="block font-semibold">{TITLE}</span>
        <span id="profile-progress-count" className="block text-xs text-brass">{profile.earnedCount} из {profile.achievements.length} достигнуто</span>
      </button>
      {failure && <p role="status" className="mt-1 text-xs text-brass">Не удалось открыть статистику. Попробуйте ещё раз.</p>}
      <dialog id="profile-progress-dialog" ref={dialog} aria-labelledby="profile-progress-heading"
        className="pointer-events-auto fixed inset-0 m-auto overflow-hidden rounded-2xl border border-brass-dim bg-ink p-0 text-ivory shadow-2xl backdrop:bg-ink/80"
        style={{ width: "min(560px, calc(100vw - 20px))", maxWidth: "none", maxHeight: "calc(100dvh - 20px)" }}
        onCancel={event => { event.preventDefault(); closePanel(); }}
        onClose={() => {
          if (!dialog.current?.open) { setOpen(false); returnFocus(); }
        }}>
        <div className="flex min-h-0 flex-col [overflow-wrap:anywhere]" style={{ maxHeight: "calc(100dvh - 22px)" }}>
          <div className="flex shrink-0 flex-wrap items-center gap-[8px] border-b border-brass-dim px-[12px] py-[8px]">
            <h2 id="profile-progress-heading" className="min-w-0 grow basis-[124px] text-sm leading-tight font-semibold text-brass">Прогресс<span className="sr-only"> и достижения</span></h2>
            <button type="button" ref={closer} onClick={closePanel}
              className="ml-auto min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-brass px-[9px] py-[4px] text-sm text-ivory">
              Закрыть
            </button>
          </div>
          <div ref={scrollBody} role="region" aria-label="Статистика и достижения" tabIndex={0}
            className="min-h-0 flex-1 space-y-[12px] overflow-y-auto overscroll-contain px-[12px] py-[12px] text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brass">
            <p className="text-xs leading-relaxed text-muted">По данным текущего локального профиля. Учитываются записанные результаты, не все сыгранные матчи. За достижения очки не начисляются.</p>
            {storageStatus !== "ready" && <div role="status" className="rounded-lg border border-brass-dim bg-ink-2 p-[8px] text-xs text-brass">
              <p>Прогресс этой сессии пока не сохранён.</p>
              {storageStatus === "conflict" ? <p>Профиль изменён в другой вкладке. В меню скачайте профиль сессии и сохранённую копию. Проверьте файлы до обновления.</p>
                : storageStatus === "session-only" ? <p>Хранилище недоступно. Текущий профиль можно скачать из меню.</p>
                : storageStatus === "protected" ? <p>Исходная запись не распознана полностью. Сохранение отключено. В меню скачайте необработанную копию для восстановления.</p>
                : <p>Не удалось записать профиль. В меню можно скачать копию этой сессии и сохранённую копию.</p>}
            </div>}
            <section aria-labelledby="profile-progress-stats-heading">
              <h3 id="profile-progress-stats-heading" className="mb-[6px] font-semibold text-brass">Статистика</h3>
              <dl className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,140px),1fr))] gap-[6px]">
                {summary.map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border border-brass-dim p-[8px]">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mt-[2px] font-semibold text-ivory">{value}</dd>
                </div>)}
              </dl>
            </section>
            <section aria-labelledby="profile-progress-achievements-heading">
              <h3 id="profile-progress-achievements-heading" className="font-semibold text-brass">Достижения</h3>
              <p className="mt-[2px] text-xs text-ivory">{profile.earnedCount} из {profile.achievements.length} достигнуто</p>
              {profile.unavailableCount > 0 && <p className="mt-[2px] text-xs text-muted">Недостаточно данных: {profile.unavailableCount}</p>}
              <ul className="mt-[8px] grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,205px),1fr))] gap-[6px]">
                {profile.achievements.map(item => <AchievementRow key={item.id} item={item} />)}
              </ul>
            </section>
          </div>
        </div>
      </dialog>
    </>
  );
}
