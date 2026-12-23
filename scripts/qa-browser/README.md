# Воспроизводимая локальная браузерная QA

Здесь нет Chrome/Chromium, npm-зависимостей, сторонних ассетов, пользовательских данных или ключей; только скрипты, тесты и публичные пины. Запускать для доверенной, предварительно проверенной сборки игры, не для произвольных сайтов.

## Требования

- Debian 13 x86_64 с обычными динамическими библиотеками Chromium; Python 3, Playwright **1.62.0**, curl, sqv, dpkg-deb, ldd и системный доверенный ключник Debian archive. Скрипты не устанавливают пакеты в ОС и не требуют root.
- Закреплён Chromium **156.0.8078.79** (Debian `156.0.8078.79-1~deb13u1`) из [официального snapshot Debian](https://snapshot.debian.org/archive/debian/20261221T000000Z/).
- Для воспроизводимости заморожен конкретный snapshot; это **не** рекомендация использовать устаревающий браузер для повседневных сайтов. Новый pin требует проверки подписей, хешей, лицензий и повторного smoke. Исходный браузер распространяется через Debian, здесь его файлы не перераспространяются.
- Около 110 МБ загрузок и 300+ МБ распакованного браузера; не добавлять эти каталоги, dist, node_modules или профили Chromium в Git.

## 1. Проверить и восстановить браузер

Из каталога со скриптами:

```sh
python3 -m unittest -v test_browser_tools.py
python3 recover_browser.py --cache /path/to/qa-cache --output /path/to/new-browser-root
```

При наличии каталога кеша можно добавить `--offline`: никаких обращений к сети. Он должен содержать `InRelease`, `Packages.xz`, `common.deb`, `headless.deb`; существующие файлы со сбойным хешем не перезаписываются. Команда проверяет:
1. SHA-256 и размер подписанного InRelease;
2. его OpenPGP-подпись доверенным Debian archive keyring (три закреплённых отпечатка подписантов);
3. SHA-256 и размер индекса Packages.xz согласно подписанному Release;
4. точную версию, архитектуру, имя, размер и SHA-256 каждого пакета по подписанному индексу;
5. хеши всех 22 извлечённых файлов локального runtime, отсутствие лишних/символьных ссылок, зависимости ldd и фактическую версию.

Пакеты извлекаются `dpkg-deb -x`, maintainer/postinstall-скрипты не исполняются. Результат — `browser-recovery-receipt.json` в новом выходном каталоге.

Основные SHA-256 (полные версии, размеры, URL, подписи и все 22 хеша закреплены в `browser-pin.json`):

- InRelease: `bfacad4ca61899ce20d4a0d439f29339f66541561b67506364efb88e27dee870`
- Packages.xz: `be3d7d96a040eda0505c1808cccc67f183bbc05dff0842c50f88e6c396557412`
- chromium-common: `29d9a33123bcc5aba47746eb89a72d973bf7a737e3820425c7496904f7235fbd`
- chromium-headless-shell: `3effad373d85df1bb998bb88a5768aa3b8cf715a2e0e7a4723d384240169aa80`
- извлечённый исполняемый файл: `b1e32173f639e0eee91aae2fef4c370c623e3a26a7c9ba68a20349657ff41933`

## 2. Проверить конкретную неизменённую сборку

Собрать из чистого checkout проверенного коммита с закреплёнными исходниками и lock-файлом: `npm ci --ignore-scripts --no-audit --no-fund`, `npm run build`. Зафиксировать точный SHA коммита, хеши полученных файлов и `version` в `dist/offline-assets.json`. SHA и version передаются явными аргументами от независимой записи сборки. Скрипт проверяет сами байты, но не доказывает сам по себе их происхождение из caller-supplied commit label.

Пример для локальной сборки CYCLE003 с manifest и адаптивным HUD (для будущего удалённого коммита зафиксировать его точный SHA):

```sh
python3 smoke_browser.py \
  --dist /path/to/trusted/dist \
  --runtime /path/to/new-browser-root/usr/lib/chromium \
  --output /path/to/new-smoke-evidence \
  --manifest-version c2bde803bbf2e2603c327e5dd9c3cecb88b47c060b088fbaaacb509da5d4a242 \
  --manifest-sha256 91a42502e23369e99f7520da4d1efee8a7cfb7f082005de51da5e698217ff95d \
  --worker-sha256 79b92d0273e1785ae1e02ae087d1406fb7181669a86bef52d3a0d8afd89934fb \
  --source-label cycle003-local-670e7cfb --strict-no-false-foul --layout-matrix
```

Для нового билда заменить все четыре значения. `--strict-no-false-foul` проверяет как центральный баннер, так и inline/доступный статус. `--layout-matrix` включает пять реальных viewport (320×568, 390×844, 568×320, 844×390, 1280×720) с проверкой hit-test, размеров Menu/PowerPull, непрозрачности HUD и реального trusted Menu tap. Если размеры/названия DOM изменятся или несовместимая версия браузера не запустится, smoke завершится FAIL: тогда адаптировать тест с отдельным доказательством, а не подменять fixture.

Воспроизводимые критерии:
- повторная верификация runtime и SHA-256 каждой allowlisted сборочной единицы, в том числе стандартного `application/manifest+json`; только эти файлы обслуживаются собственным HTTP-сервером 127.0.0.1, без directory listing;
- новый чистый браузерный контекст, локальная игра, без пользовательских данных, аккаунтов или внешних переходов;
- WebGL2 при 390×844, активация service worker, криптографическое сравнение каждого кешированного файла;
- controlled reload и новый таб при выключенном HTTP-сервере и offline context, ноль дополнительных HTTP-запросов;
- реальные CDP touchStart/move/cancel/end, проверяется isTrusted, pointerType и цель; отмена размещения битка, положительная контрольная проверка, отмена клавиатурного заряда, отмена мощности и настоящий удар;
- во время хода клуба кнопка повтора disabled, реальное касание не запускает повтор;
- ошибки страницы/console.error и попытки внешних page/worker-запросов приводят к FAIL. Маршруты Playwright блокируют неразрешённые page-запросы; это не замена системной сетевой изоляции.

Выход: `results.json` с точными пинами, шагами, синтетическими touch-событиями, хешами скриншотов, счётчиками HTTP и ошибками; до пяти PNG основного сценария и ещё пяти для layout. Exit 0 — все 11 основных и все пять запрошенных дополнительных layout-шагов выполнены; ненулевой — неполная/неуспешная проверка. Предупреждение false foul может быть записано отдельно (старый дефект baseline), в строгом режиме это FAIL. В коде нет реальных учетных данных и привязки к путям компьютера.

**Ограничения:** 390×844 — эмулированный мобильный viewport на Chromium/SwiftShader, не физический Android и не замер производительности. Это не гарантия офлайн-работы при очищенном кеше, всех игровых правил, доступности или промышленной готовности. Headless запускается только для доверенной локальной игры в изолированной среде тестирования; software renderer не используется для произвольных внешних страниц.

CYCLE006 stable camera changes actual world→CSS projection. Use `smoke_browser_camera.py` (same CLI pins/options as `smoke_browser.py`) for C6+; the old runner's fixed hand placement CSS coordinates are only valid for earlier camera builds. The camera-aware fixture observes actual WebGL uniforms, projects two legal kitchen coordinates, confirms canvas hit targets and preserves every hand/cancel/release, power, replay, false-foul and offline criterion. The separate `camera_smoke.py`, `camera_context_smoke.py`, `active_context_smoke.py`, `profile_context_smoke.py` and `called_pocket_smoke.py` cover camera geometry, actual context loss/resume and call/profile behavior; record exact artifact hashes per run. Extreme tiny HUD redesign is separate and will change the modal assertions in a future cycle.

CYCLE007 uses `smoke_browser_modal.py` for short native Info modal and explicit constrained viewport assertions. It retains standard portrait inline checks, authentic touch/keyboard/worker/offline assertions, and adds short portrait/landscape drawer plus extreme guidance/recovery checks. `short_hud_smoke.py` with explicit --qa-dir, --dist/runtime/output and external hash pins verifies targeted R6 geometry, focus, real gesture cancellation, hotseat hand/foul and native context loss. The older `camera_quality.py` full inline-expanded/422×195 criteria are a pre-modal diagnostic baseline; do not claim extreme playable from that path. Native OS font scaling and real phone remain separate.

### Rules/help reachability regression (C9)
The original C8 overflow clipped the only return from Rules on 320×568, 568×320 and 422×195. Use the same verified browser runtime and exact built-asset checks as core smoke:
```sh
python3 scripts/qa-browser/rules_help_smoke.py \
  --dist dist --runtime /path/to/verified-browser \
  --qa-dir scripts/qa-browser --output /path/to/new-results \
  --manifest-version VERSION --manifest-sha256 MANIFEST_SHA256 --worker-sha256 SW_SHA256 \
  --expect-fixed
```
For a saved exact C8 RED-control results JSON, add `--reference-rules-json /path/to/baseline-results.json` to compare all eleven original strings. Use `--only 320x568` etc. for isolated repeat. Extra pinch observation uses `--pinch-only --pinch-dispatch`; browser-native zoom, not Android proof. Optional `--font-scale 2 --only 320x568` now checks all rendered text Range fragments individually instead of requiring a whole long paragraph to fit; checks nine visual geometry predicates including brand/points glyph containment, title word integrity and hit-tested return. This is synthetic root text, not OS font/device acceptance. Preserve regular reachability assertions and explicit partial receipts if using `--skip-viewport`. The script uses verified local assets and trusted CDP swipe/tap, keyboard focus/End/Home/Escape and persistent return geometry. No production state/time injection.

### C10 read-only local progression
```sh
python3 scripts/qa-browser/progression_smoke.py \
  --dist dist --runtime /path/to/verified-browser --output /path/to/new-results \
  --manifest-version VERSION --manifest-sha256 MANIFEST_SHA256 --worker-sha256 SW_SHA256
```
Uses synthetic v1 data, tracked writes, native modal/open/close/focus, small-screen 100/200% geometry, native pinch/context loss, import/export and practice controls; no real user profile. The `--entry-only` switch is for an expected missing-entry RED control, never a substitute for full acceptance.

### C11 keyboard/semantic aim adjustment
The C10 native button received trusted Enter/Space clicks without any adjustment. `nudge_keyboard_smoke.py` checks actual UI clicks, rendered guide movement and keyboard-versus-touch pixel equivalence, inverse movement, hold release, phase/no power/coin mutation and coexistence of profile menu on 320×568 and568×320. Use the verified browser/asset pins as above:
```sh
python3 scripts/qa-browser/nudge_keyboard_smoke.py --qa-dir scripts/qa-browser \
  --runtime /path/to/verified-browser --dist dist --output /path/to/new-results \
  --manifest-version VERSION --manifest-sha256 MANIFEST_SHA256 --worker-sha256 SW_SHA256
```
QA image analysis uses existing locally reviewed NumPy 2.3.5 and Pillow 13.0.0, Playwright 1.62.0; these are QA-only, not app dependencies. Do not fetch arbitrary test packages or weaken pixel/state assertions. Trusted Chromium keyboard/semantic detail=0, touch and mouse are verified independently; physical TalkBack acceptance separate.
