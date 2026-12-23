import { useEffect, useRef, useState } from "react";
import { chooseTableFonts } from "@/game/table-fonts";

export function TableCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cleanup = () => {};
    let cancel = false;
    void Promise.all([import("@/game/view"), chooseTableFonts(document.fonts)]).then(([{ startTable }, fonts]) => {
      if (cancel) return;
      try { cleanup = startTable(canvas, fonts); }
      catch { setFailed(true); }
    }).catch(() => { if (!cancel) setFailed(true); });
    return () => { cancel = true; cleanup(); };
  }, [attempt]);

  return <>
    <canvas key={attempt} ref={ref} className="absolute inset-0 h-full w-full touch-none" aria-label="Бильярдный стол" />
    {failed && <div role="status" className="absolute inset-0 z-30 grid place-items-center bg-ink px-4 text-ivory">
      <div className="w-full max-w-sm rounded-2xl border border-brass bg-ink p-5 text-center">
        <p className="font-display text-2xl text-brass">3D-графика не запустилась</p>
        <p className="mt-2 text-sm text-muted">Проверьте поддержку WebGL 2 или попробуйте перезапустить стол.</p>
        <button className="mt-4 h-12 w-full rounded-xl bg-brass font-semibold text-ink" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Повторить запуск</button>
      </div>
    </div>}
  </>;
}
