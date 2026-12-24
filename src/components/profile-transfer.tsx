import { useLayoutEffect, useRef, useState } from "react";
import { ProfileCheckpoints } from "./profile-checkpoints";
import { MAX_PROFILE_BYTES, ProfileCodecError, type ProfileV1 } from "@/game/profile-codec";
import { CUES, FELTS, cancelProfileImport, commitProfileImport, exportProfileBytes, exportSavedProfileBytes, exportProtectedRawSnapshot, prepareProfileImport, useGame,
  type ProfileImportFailure, type ProfileImportPreview } from "@/game/store";

const action = "block min-h-11 w-full rounded-xl border border-brass-dim px-2 py-2 text-sm text-ivory";
const codecErrors = {
  size: "Выберите непустой файл размером до 16 КиБ.", encoding: "Нужен файл в кодировке UTF-8.",
  json: "Некорректный JSON. Выберите файл, сохранённый из игры.", format: "Файл другого приложения.",
  version: "Эта версия файла пока не поддерживается.", legacy: "Файл в старом формате.",
  schema: "Неполный или неизвестный набор полей профиля.", value: "Недопустимое значение в профиле.",
  "reference-time": "Проверьте дату и время устройства.",
} satisfies Record<Extract<ProfileImportFailure,{ reason:"invalid-profile" }>["code"],string>;
function message(error: ProfileImportFailure): string {
  if (error.reason === "invalid-profile") return codecErrors[error.code];
  return {
    "active-match":"Перенос доступен только в главном меню.",
    "storage-unavailable":"Хранилище недоступно. Импорт невозможен; текущий профиль можно скачать.",
    "protected-profile":"Исходная запись не распознана полностью. Импорт остановлен; скачайте её необработанную копию для восстановления.",
    "stale":"Профиль изменился. Выберите файл заново. Если сохранение остановлено, скачайте профиль сессии и сохранённую копию. Проверьте файлы до обновления.",
    "write-failed":"Не удалось записать профиль. Прежние данные не заменены. Проверьте свободное место.",
    "no-preview":"Предпросмотр устарел. Выберите файл заново.",
  }[error.reason];
}

const label: Record<keyof ProfileV1,string> = {
  coins:"Очки", cue:"Активный кий", felt:"Сукно стола", ownedCues:"Коллекция киёв", ownedFelts:"Коллекция сукна",
  wins:"Победы", losses:"Поражения", streak:"Текущая серия", bestStreak:"Лучшая серия", dailyBest:"Рекорд стола дня",
  volume:"Громкость", haptic:"Вибрация", shake:"Тряска камеры", camera:"Ракурс", difficulty:"Сложность",
  callPocket:"Заказ лузы", lastDaily:"Последний дневной сбор", lastChalk:"Последний мел",
};
function display(p: ProfileV1, k: keyof ProfileV1): string {
  const cueName = (id: ProfileV1["cue"]) => CUES.find(c => c.id === id)?.name ?? id;
  const feltName = (id: ProfileV1["felt"]) => FELTS.find(f => f.id === id)?.name ?? id;
  switch (k) {
    case "cue": return cueName(p.cue);
    case "ownedCues": return p.ownedCues.map(cueName).join(", ");
    case "felt": return feltName(p.felt);
    case "ownedFelts": return p.ownedFelts.map(feltName).join(", ");
    case "volume": return (p.volume * 100).toLocaleString("ru-RU", {maximumFractionDigits: 4}) + "%";
    case "camera": return p.camera === "over" ? "Сверху" : "От кия";
    case "difficulty": return ({soft:"Мягкий",club:"Клуб",sharp:"Острый"})[p.difficulty];
    case "haptic": case "shake": case "callPocket": return p[k] ? "Да" : "Нет";
    case "lastDaily": return p.lastDaily || "Не было";
    case "lastChalk": return p.lastChalk ? new Date(p.lastChalk).toLocaleString("ru-RU") : "Не было";
    default: return String(p[k]);
  }
}
function inMenu({screen,phase,graphicsPaused} = useGame.getState()) {
  return !graphicsPaused && screen === "menu" && phase === "attract";
}

type View = {kind:"idle"} | {kind:"reading"} | {kind:"legacy"; bytes:Uint8Array; generation:number}
  | {kind:"preview"; preview:ProfileImportPreview} | {kind:"notice"; text:string} | {kind:"confirmed"};
export function ProfileTransfer() {
  const [open,setOpen] = useState(false);
  const [view,setView] = useState<View>({kind:"idle"});
  const [exportNote,setExportNote] = useState("");
  const storageStatus = useGame(s => s.storageStatus);
  const graphicsPaused = useGame(s => s.graphicsPaused);
  const protectedProfile = storageStatus === "protected";
  const showSaved = storageStatus === "conflict" || storageStatus === "write-failed" || protectedProfile;
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const generation = useRef(0);
  // Retire an open native chooser as well as an in-progress File.arrayBuffer().
  // A file selected after recovery must come from the current input generation.
  const [inputEpoch, setInputEpoch] = useState(0);
  const inputEpochRef = useRef(0);
  const pendingToken = useRef<number|null>(null);
  const mounted = useRef(false);

  function invalidate() {
    generation.current++;
    if (pendingToken.current !== null) cancelProfileImport(pendingToken.current);
    pendingToken.current = null;
  }
  function active(gen: number) { return mounted.current && gen === generation.current && inMenu(); }
  useLayoutEffect(() => {
    mounted.current = true;
    // Even loss and restore within one React batch must revoke the earlier import.
    const off = useGame.subscribe((next, prev) => {
      if (inMenu(prev) && !inMenu(next)) {
        invalidate();
        setInputEpoch(++inputEpochRef.current);
        setExportNote("");
        if (next.graphicsPaused && next.screen === "menu" && next.phase === "attract") {
          setView(previous => previous.kind === "reading" || previous.kind === "legacy" || previous.kind === "preview"
            ? {kind:"notice", text:"Импорт отменён из-за остановки 3D-графики. Выберите файл заново."} : {kind:"idle"});
        } else {
          setView({kind:"idle"}); setOpen(false);
        }
      }
    });
    return () => { mounted.current = false; invalidate(); off(); };
  }, []);
  useLayoutEffect(() => {
    const chooser = input.current;
    const onCancel = () => { if (mounted.current && inMenu() && inputEpoch === inputEpochRef.current) cancel(); };
    chooser?.addEventListener("cancel", onCancel);
    return () => chooser?.removeEventListener("cancel", onCancel);
  }, [inputEpoch]);
  useLayoutEffect(() => { if (view.kind === "preview") summary.current?.focus(); }, [view]);
  function reset() { invalidate(); setView({kind:"idle"}); setExportNote(""); }
  function cancel() {
    invalidate(); setView({kind:"notice", text:"Импорт отменён. Профиль не изменён."});
    setExportNote(""); picker.current?.focus();
  }
  function prepare(bytes: Uint8Array, gen: number, legacy = false) {
    if (!active(gen)) return;
    const result = prepareProfileImport(bytes,legacy);
    if (!result.ok) {
      if (!legacy && result.reason === "invalid-profile" && result.code === "legacy") setView({kind:"legacy",bytes,generation:gen});
      else setView({kind:"notice",text:message(result)});
      return;
    }
    pendingToken.current = result.preview.token;
    setView({kind:"preview",preview:result.preview});
  }
  async function read(file?: File) {
    if (!mounted.current || !inMenu()) return;
    reset();
    const gen = generation.current;
    if (!file || !active(gen)) return;
    if (!file.size || file.size > MAX_PROFILE_BYTES) { setView({kind:"notice",text:codecErrors.size}); return; }
    setView({kind:"reading"});
    try {
      const buffer = await file.arrayBuffer();
      if (active(gen)) prepare(new Uint8Array(buffer),gen);
    } catch { if (active(gen)) setView({kind:"notice",text:"Не удалось прочитать файл. Выберите его заново."}); }
  }
  function confirm(token:number) {
    if (!active(generation.current) || pendingToken.current !== token) return;
    const result = commitProfileImport(token);
    invalidate(); setExportNote("");
    setView(result.ok ? {kind:"confirmed"} : {kind:"notice",text:message(result)});
    picker.current?.focus();
  }
  function offerDownload(bytes:Uint8Array, filename:string) {
    let url: string|undefined;
    const link = document.createElement("a");
    try {
      url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:"application/json"}));
      link.href = url; link.download = filename; link.hidden = true;
      document.body.append(link); link.click();
    } finally {
      link.remove();
      // Keep the Blob alive while the browser starts saving it. The document releases URLs on unload.
      if (url !== undefined) { const issued = url; window.setTimeout(() => URL.revokeObjectURL(issued),30_000); }
    }
  }
  function download() {
    if (!mounted.current || !inMenu()) return;
    try {
      offerDownload(exportProfileBytes(),"dalveter-billiard-profile.json");
      setExportNote("Файл передан браузеру для скачивания.");
    } catch (error) {
      const clock = error instanceof ProfileCodecError && (error.code === "reference-time" ||
        (error.code === "value" && useGame.getState().lastChalk > Date.now()));
      setExportNote(clock ? "Файл не создан. Проверьте дату и время устройства: время сбора мела не должно быть в будущем. Профиль не изменён."
        : "Не удалось подготовить файл профиля.");
    }
  }
  function downloadSaved() {
    if (!mounted.current || !inMenu()) return;
    const status = useGame.getState().storageStatus;
    if (status !== "conflict" && status !== "write-failed" && status !== "protected") return;
    const result = exportSavedProfileBytes();
    if (!result.ok) {
      setExportNote(result.reason === "missing" ? "Файл не создан: сохранённой копии сейчас нет."
        : result.reason === "storage-unavailable" ? "Файл не создан: хранилище недоступно."
        : "Файл не создан: сохранённая копия не прошла проверку формата. Данные не изменены.");
      return;
    }
    try {
      offerDownload(result.bytes,"dalveter-billiard-saved-profile.json");
      setExportNote("Сохранённая копия передана браузеру для скачивания. Проверьте файл до обновления.");
    } catch {
      setExportNote("Не удалось передать сохранённую копию браузеру. Данные не изменены.");
    }
  }
  function downloadProtected() {
    if (!mounted.current || !inMenu()) return;
    const result = exportProtectedRawSnapshot();
    if (!result.ok) {
      setExportNote(result.reason === "too-large" ? "Исходная запись слишком велика для скачивания. Она не изменена; не очищайте данные игры."
        : "Исходной защищённой записи нет.");
      return;
    }
    try {
      offerDownload(result.bytes,"dalveter-billiard-raw-recovery.json");
      setExportNote("Исходная запись передана браузеру для скачивания. Это файл для восстановления, а не для обычного импорта. Проверьте копию.");
    } catch { setExportNote("Не удалось передать исходную запись браузеру. Данные не изменены."); }
  }
  function restoreCheckpoint(bytes: Uint8Array) {
    if (!mounted.current || !inMenu() || !open) return;
    reset(); setInputEpoch(++inputEpochRef.current);
    prepare(bytes,generation.current); // existing validated comparison; confirm still separate
  }
  const busy = view.kind === "reading" || view.kind === "legacy" || view.kind === "preview";
  return <section className="mt-4 border-t border-brass-dim pt-2 [overflow-wrap:anywhere]">
    <button type="button" className={action} aria-expanded={open} aria-controls="profile-transfer"
      onClick={() => {if (!inMenu()) return; reset(); setOpen(!open);}}>Перенос профиля</button>
    <div id="profile-transfer" hidden={!open} className="mt-2 space-y-2 text-sm">
      <p className="text-muted">Скачайте очки, инвентарь и настройки в файл JSON. Партия не сохраняется. Файл передаётся браузеру для скачивания.</p>
      <button type="button" className={action} onClick={download}>Скачать профиль</button>
      {showSaved && <>
        <p className="text-muted">«Скачать профиль» берёт данные этой вкладки из памяти. Сохранённая копия отражает хранилище на момент чтения и может отличаться. Проверьте оба файла перед обновлением.</p>
        <button type="button" className={action} onClick={downloadSaved}>Скачать сохранённую копию</button>
      </>}
      {protectedProfile && <>
        <p role="status">Исходная запись при запуске не распознана полностью. Запись и импорт отключены. Эта вкладка не изменяет исходные данные. Изменения сессии не сохраняются.</p>
        <p className="text-muted">Профиль сессии содержит только распознанные поля, значения по умолчанию и изменения. Это не замена необработанной копии.</p>
        <button type="button" className={action} onClick={downloadProtected}>Скачать необработанную копию для восстановления</button>
      </>}
      {exportNote && <p role="status">{exportNote}</p>}
      {open && !busy && !graphicsPaused && <ProfileCheckpoints offerDownload={offerDownload} onRestore={restoreCheckpoint} />}
      <button type="button" ref={picker} className={action} disabled={protectedProfile} onClick={() => {
        if (!inMenu() || protectedProfile) return;
        reset(); input.current?.click();
      }}>Выбрать файл</button>
      <input key={inputEpoch} ref={input} hidden type="file" disabled={protectedProfile} accept=".json,application/json" aria-label="Файл профиля"
        onChange={e => {
          const file=e.currentTarget.files?.[0]; e.currentTarget.value="";
          if (inputEpoch === inputEpochRef.current) void read(file);
        }} />
      {view.kind === "reading" && <p role="status">Чтение файла…</p>}
      {view.kind === "notice" && <p role="status" className="text-brass">{view.text}</p>}
      {view.kind === "confirmed" && <p role="status" className="text-brass">
        {storageStatus === "ready" ? "Профиль заменён и сохранён."
          : "Профиль заменён в этой сессии. Сохранение сейчас не подтверждено. Скачайте профиль этой сессии до закрытия страницы."}
      </p>}
      {view.kind === "legacy" && <>
        <p role="status">Это старый формат без заголовка. Проверить его перед просмотром изменений?</p>
        <button type="button" className={action} onClick={() => prepare(view.bytes,view.generation,true)}>Проверить старый формат</button>
      </>}
      {view.kind === "preview" && <>
        <h3 ref={summary} tabIndex={-1} className="font-semibold text-brass">Что изменится</h3>
        <p>Импорт заменит весь профиль на этом устройстве без объединения. Игровой взнос будет выключен. Для возврата сначала скачайте текущий профиль.</p>
        <dl className="space-y-2" aria-label="Сейчас и после импорта">{(Object.keys(label) as (keyof ProfileV1)[])
          .filter(k => ["coins","wins","losses"].includes(k) || JSON.stringify(view.preview.current[k]) !== JSON.stringify(view.preview.incoming[k]))
          .map(k => <div key={k} className="rounded-lg border border-brass-dim p-2">
            <dt className="font-semibold">{label[k]}</dt>
            <dd><span className="text-muted">Сейчас: </span><span>{display(view.preview.current,k)}</span></dd>
            <dd><span className="text-muted">Из файла: </span><span>{display(view.preview.incoming,k)}</span></dd>
          </div>)}</dl>
      </>}
      {busy && <button type="button" className={action} onClick={cancel}>Отменить импорт</button>}
      {view.kind === "preview" && <button type="button" className="block min-h-11 w-full rounded-xl bg-brass px-2 py-2 text-sm font-semibold text-ink"
        onClick={() => confirm(view.preview.token)}>Заменить профиль</button>}
    </div>
  </section>;
}
