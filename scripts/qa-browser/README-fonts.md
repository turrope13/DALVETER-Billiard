# QA локальных шрифтов и отказа WebGL

Дополнение к общему smoke. Сначала соберите доверенный кандидат отдельно, зафиксируйте version/хеши manifest и worker, восстановите Chromium по browser-pin.json. Команда для замороженной локальной сборки CYCLE004-r3:

```sh
python3 font_webgl_smoke.py \
  --dist /path/to/trusted/dist \
  --runtime /path/to/new-browser-root/usr/lib/chromium \
  --output /path/to/new-font-webgl-evidence \
  --manifest-version 27f4f4c97780a830f16005cb523ac0adb54a67a3e3e79a33e649ff670e2863b8 \
  --manifest-sha256 2969d84a288b0df52b6600a3f19b33e3d386d396b831374e317153bd6fa93456 \
  --worker-sha256 c30cc9247c5bcd5908a5193f4c48f19386c65343dbeadb781e9b6eedf53fe7d0 \
  --source-label cycle004-final-27f4f4c9
```

Для нового билда укажите его пины и метку. Новый изолированный Chromium получает только allowlisted локальные байты. Подтверждаются:
- оба WOFF2 в service worker cache по SHA-256;
- новый офлайн-таб после отключения HTTP-сервера: реальные загруженные FontFace с именами Manrope и Cormorant Garamond; document.fonts.check и непустые document.fonts.load; DevTools CSS.getPlatformFontsForNode доказывает реальные отрисованные custom glyphs русских HUD-строк;
- browser media light и dark: фактическое CSS/media и шрифты. Если приложение имеет фиксированную палитру, это не означает наличие двух продуктовых тем;
- отдельный Chromium с намеренно отключённым WebGL2: fallback локализован, активная видимая кнопка, новая canvas на trusted touch retry. Проверка повторяется при отключённом локальном сервере. Это не доказательство восстановления реального GPU, который всё ещё недоступен;
- ноль дополнительных HTTP-запросов после остановки сервера и ноль внешних page/worker-запросов. Только точные диагностические сообщения WebGL, намеренно отключённого флагами, допустимы в отдельном негативном сценарии; uncaught pageerror, неожиданные console.error или отказ GPU по иной причине — FAIL.

Результат: семь шагов и JSON с хешами скриншотов, фактами по font faces, glyph count, медиа, HTTP и WebGL. Никаких внешних страниц, аккаунтов или пользовательских данных. Снимки — виртуальный 390×844, не физический Android и не измерение FPS. Основной smoke с `--layout-matrix` отдельно тестирует пять размеров и прежний игровой сценарий.
