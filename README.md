# DALVETER Billiard — standalone baseline
Автономная клиентская оболочка Vite/React. Исходная игровая логика и четыре игровых UI-компонента перенесены из проверенного архива с ограниченными исправлениями бокового вращения, выставления шаров и обозначений виртуальных очков. Убраны Grok, серверные интеграции, аутентификация, БД, внешние шрифты; незнакомые медиафайлы не импортируются. Очки клуба виртуальны и не являются деньгами.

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
Production build generates a deterministic, SHA-256-verified same-scope service worker and asset list. First online navigation and subsequent control are required. No forced update mid-game. Browser verification and installable web manifest are separate gates, Android not verified.
