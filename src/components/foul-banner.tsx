export function FoulBanner({ text, inline = false, visuallyHidden = false }: { text: string | null; inline?: boolean; visuallyHidden?: boolean }) {
  const appearance = !text || visuallyHidden ? "sr-only" : inline ? "mt-2 inline-flex max-w-full rounded-lg border border-brass-dim bg-ink px-3 py-2 text-sm text-brass" : "foul-banner";
  return <div role="status" aria-live="polite" aria-atomic="true" className={appearance + " pointer-events-none"}>{text ? `Фол: ${text}` : ""}</div>;
}
