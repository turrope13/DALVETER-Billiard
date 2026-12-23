/** A single font choice for each table session, never redrawn during a shot. */
export type TableFontFamilies = Readonly<{ plaque: string; ball: string }>;
export const LOCAL_TABLE_FONTS: TableFontFamilies = Object.freeze({
  plaque: '"Cormorant Garamond", Georgia, serif',
  ball: 'Manrope, system-ui, sans-serif',
});
export const FALLBACK_TABLE_FONTS: TableFontFamilies = Object.freeze({
  plaque: 'Georgia, serif',
  ball: 'system-ui, sans-serif',
});
type FontLoader = { load(font: string, text: string): PromiseLike<readonly unknown[]> };
const WAIT_MS = 1200;

/**
 * Wait only for faces used by the procedural canvas textures. Never block
 * indefinitely on the browser's global FontFaceSet readiness. A rejection,
 * absence or timeout returns explicit system stacks for the whole session.
 */
export async function chooseTableFonts(
  fonts: FontLoader | undefined,
  waitMs = WAIT_MS,
): Promise<TableFontFamilies> {
  if (!fonts || typeof fonts.load !== "function" || !Number.isFinite(waitMs) || waitMs <= 0) {
    return FALLBACK_TABLE_FONTS;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const load = (spec: string, text: string) => Promise.resolve().then(() => fonts.load(spec, text));
    const loaded = Promise.all([
      load('600 54px "Cormorant Garamond"', "DALVETER"),
      load("700 52px Manrope", "0123456789"),
    ]).then(faces => faces.every(face => face.length > 0), () => false);
    const deadline = new Promise<boolean>(resolve => {
      timer = setTimeout(() => resolve(false), Math.min(waitMs, WAIT_MS));
    });
    return await Promise.race([loaded, deadline]) ? LOCAL_TABLE_FONTS : FALLBACK_TABLE_FONTS;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
