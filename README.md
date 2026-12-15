# ATLAS Analytical Visualization Studio

**ATLAS Engineering 1.0.0-dev.25.** [Windows Standard / Portable](docs/ENGINEERING_WINDOWS.uk.md) · [Посібник Studio](docs/USER_GUIDE_1.0.uk.md) · [Архітектура](docs/ARCHITECTURE_1.0.uk.md) · [Матриця ТЗ](docs/REQUIREMENTS_1.0.uk.md) · [Приймання](docs/ACCEPTANCE_1.0.uk.md). Далі описано вихідну версію 0.2.


ATLAS 0.2 — попередня робоча версія локального редактора схем і карт для Windows. Проєкти `.atlas` містять аркуші FLOW і GEO, шари, джерела та імпортовані зображення.

- **FLOW.** Фігури, підписи, зображення, криволінійні та прямокутні з’єднання, автоматичне компонування, імпорт Draw.io і GraphML.
- **GEO.** Карта з локальними растровими підкладками та векторними шарами, координати WGS 84, імпорт GeoJSON, CSV, TXT, KML і GPX, геометричні об’єкти, легенда та експорт GeoJSON.
- **Спільне.** Багатоаркушевий проєкт, редаговані властивості, рівні достовірності, історія дій, відновлення автозбереження, PNG, SVG, PDF і HTML.

Українську ввімкнено за замовчуванням. Демо-проєкт у лівій панелі відкриває схему перевірки повідомлень і карту з вигаданими об’єктами.

## Запуск

Готова збірка Windows x64 розпаковується в окрему папку. Запускайте `ATLAS.exe` із цієї папки разом з іншими файлами архіву.

Для запуску з коду потрібні Node.js 24 і npm. Інтернет потрібен під час першого отримання залежностей і пакування.

```sh
npm ci
npx install-electron
npm run build
npm run desktop
```

`npm run package:win` збирає папку `out/ATLAS-win32-x64`. Для перевірки редактора у Chromium виконайте `npx playwright install chromium --only-shell` та `npm test`. Можна передати шлях до встановленого Chromium у `ATLAS_CHROMIUM`.

## Документація

- [Інструкція українською](docs/USER_GUIDE.uk.md)
- [Архітектурні рішення й межі версії](docs/ARCHITECTURE.md)
- [Компоненти і ліцензії](docs/THIRD_PARTY.md)
- [Журнал змін](CHANGELOG.md)
- [Звіт про перевірку](docs/VERIFICATION.md)
