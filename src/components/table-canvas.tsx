import { useEffect, useRef } from "react";

export function TableCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cleanup = () => {};
    let cancel = false;
    void import("@/game/view").then(({ startTable }) => {
      if (cancel) return;
      cleanup = startTable(canvas);
    });
    return () => {
      cancel = true;
      cleanup();
    };
  }, []);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full touch-none" aria-label="Бильярдный стол" />;
}
