type PullBounds = { top: number; left: number; width: number; height: number };
export type PowerDrag = { pointerId: number; startY: number; bounds: PullBounds };
type PullEvent =
  | { type: "start"; pointerId: number; clientY: number; bounds: PullBounds; enabled: boolean; primary: boolean; button: number }
  | { type: "move" | "up"; pointerId: number; clientY: number; bounds: PullBounds; enabled: boolean }
  | { type: "cancel"; pointerId: number }
  | { type: "reset" };
export type PullTransition = { drag: PowerDrag | null; power?: number; release?: boolean };

// Pure transition: only the accepted pointer can update or release a pull.
export function transitionPowerPull(drag: PowerDrag | null, event: PullEvent): PullTransition {
  const validBounds = (b: PullBounds) => [b.top,b.left,b.width,b.height].every(Number.isFinite) && b.width > 0 && b.height > 0;
  if (event.type === "reset") return drag ? { drag: null, power: 0 } : { drag };
  if (event.type === "cancel") return drag?.pointerId === event.pointerId ? { drag: null, power: 0 } : { drag };
  if (event.type === "start") {
    if (drag || !event.enabled || !event.primary || event.button !== 0 || !Number.isFinite(event.clientY) || !validBounds(event.bounds)) return { drag };
    return { drag: { pointerId: event.pointerId, startY: event.clientY, bounds: event.bounds }, power: 0 };
  }
  if (!drag || drag.pointerId !== event.pointerId) return { drag };
  if (!event.enabled || !Number.isFinite(event.clientY) || !validBounds(event.bounds) ||
    Math.abs(event.bounds.top - drag.bounds.top) > 1 || Math.abs(event.bounds.left - drag.bounds.left) > 1 ||
    Math.abs(event.bounds.width - drag.bounds.width) > 1 || Math.abs(event.bounds.height - drag.bounds.height) > 1) return { drag: null, power: 0 };
  const power = Math.max(0, Math.min(1, (event.clientY - drag.startY) / (drag.bounds.height * 0.82)));
  return event.type === "up" ? { drag: null, power, release: power > 0 } : { drag, power };
}
