const btn = "h-12 shrink-0 rounded-xl border border-brass-dim bg-ink/80 px-3 text-sm text-ivory";

export function TableTools(props: {
  showUndo: boolean
  showRerack: boolean
  onUndo: () => void
  onReplay: () => void
  onHint: () => void
  onRerack: () => void
  onMenu: () => void
}) {
  return (
    <div className="flex max-w-[70vw] gap-2 overflow-x-auto">
      {props.showUndo ? (
        <button className={btn} onClick={props.onUndo}>
          Назад
        </button>
      ) : null}
      <button className={btn} onClick={props.onReplay}>
        Повтор
      </button>
      <button className={btn} onClick={props.onHint}>
        20 очков
      </button>
      {props.showRerack ? (
        <button className={btn} onClick={props.onRerack}>
          Снова
        </button>
      ) : null}
      <button className={btn} onClick={props.onMenu}>
        Меню
      </button>
    </div>
  );
}
