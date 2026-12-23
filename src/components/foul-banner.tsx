export function FoulBanner({ text }: { text: string }) {
  if (!text) return null;

  return (
    <div className="foul-banner pointer-events-none absolute left-4 right-4 top-28 z-20 rounded-2xl border border-brass bg-ink/92 px-4 py-3 text-center">
      <p className="font-display text-2xl text-brass">{text}</p>
    </div>
  );
}
