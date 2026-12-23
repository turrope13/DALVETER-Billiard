# DALVETER Billiard — автономный симулятор
Автономная клиентская оболочка Vite/React. Исходная игровая логика и четыре игровых UI-компонента перенесены из проверенного архива с ограниченными исправлениями бокового вращения, выставления шаров и обозначений виртуальных очков. Убраны Grok, серверные интеграции, аутентификация, БД и удалённые шрифты; незнакомые медиафайлы не импортируются. CYCLE 004 использует локальные Manrope и Cormorant Garamond с лицензиями SIL OFL 1.1. Очки клуба виртуальны и не являются деньгами.

## Запуск (Node 24.24.0, npm 11.21.3)
```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run typecheck
npm run build
npm run preview
```

Сборка требует установленных зависимостей. После сборки симулятор обслуживается локальным HTTP-сервером; подключение к удалённому игровому серверу не предусмотрено. Проверка физического Android-устройства и лицензий для публикации остаётся отдельной задачей.

## Offline cache (experimental)
Production build generates a deterministic, SHA-256-verified same-scope service worker and asset list. First online navigation and subsequent control are required. No forced update mid-game. CYCLE 003 verified actual offline Chromium reload and fresh tab; CYCLE 004 extends it with local fonts. Physical Android/PWA install is a separate open gate.


### Подготовка к установке PWA
`public/manifest.webmanifest` и оригинальные векторная/растровые иконки включены
в локальную сборку; запуск и область действия приложения относительные (`./`).
Для переносимой сборки без закреплённого домена идентификатор установки следует
из стабильного start_url, отдельно для каждого пути на сервере.

Иконка разработана специально для DALVETER Billiard, без внешнего шрифта,
фотографий или заимствованного изображения. Исходник `public/icons/icon.svg`;
192 и 512 px рассчитаны из него. Всё главное изображение находится внутри
центральной окружности радиуса 40% для адаптивной маски.
PNG получены локально с Inkscape 1.4 (e7c3feb100) и Pillow 13.0.0:
```sh
profile=$(mktemp -d)
for size in 192 512; do
  HOME="$profile" XDG_CONFIG_HOME="$profile" XDG_CACHE_HOME="$profile" inkscape public/icons/icon.svg --export-area-page --export-width="$size" --export-height="$size" --export-filename="$profile/icon-$size.png"
  python3 -c 'from PIL import Image; import sys; im=Image.open(sys.argv[1]).convert("RGBA"); assert im.getchannel("A").getextrema()==(255,255); im.convert("RGB").save(sys.argv[2],format="PNG",optimize=False,compress_level=9)' "$profile/icon-$size.png" "public/icons/icon-$size.png"
done
```
В обычном build инструменты растеризации не требуются: проверенные PNG сохранены в проекте.
`npm run test:pwa` проверяет исходный манифест и декодирует иконки;
`npm run test:pwa-dist` после сборки дополнительно сверяет их SHA-256 и полноту
офлайн-манифеста. Эти проверки не доказывают появление системного предложения
установки или работу значка на физическом Android.

## Проверки и контрольные точки

- npm run test:ui — реальный SSR и обработчики UI.
- python3 -m unittest discover -s scripts/qa-browser -p test_browser_tools.py — защитные тесты QA-инструментов.
- Python handoff: docs/infrastructure/HANDOFF.md.
- Лицензии шрифтов: docs/fonts/FONT_PROVENANCE.json; офлайн-ресурсы включают оригинальные OFL notices.
- Фактический статус: FUNCTIONAL_MATRIX.md, PROJECT_STATE.json и docs/reports/.
