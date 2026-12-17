# ATLAS Engineering 1.0.0-dev.45 для Windows x64

## Встановлення та перенесення

- **Standard.** Запустіть `ATLAS-Engineering-1.0.0-dev.45-Standard-x64.exe`. Інсталятор для поточного користувача створює ярлик у меню «Пуск» і запис у списку інстальованих програм. Типова папка програми — `%LOCALAPPDATA%\Programs\ATLAS Engineering`. Профіль, кеш і журнали зберігаються в `%APPDATA%\ATLAS Engineering`. Видалення програми залишає профіль і сторонні файли на місці.
- **Portable.** Розпакуйте `ATLAS-Engineering-1.0.0-dev.45-Portable-x64.zip` повністю. Запустіть `ATLAS.exe` поряд із `portable.mode`. Для перенесення на інший диск перенесіть усю папку. Програма визначає профіль `data\profile`, кеш `data\session` і журнали `data\logs` відносно поточного розташування EXE. Потрібна можливість запису до цієї папки.
- Контейнери `.atlas` переносіть окремо, якщо вони збережені за межами папки Portable. Звірте готові файли з `SHA256SUMS.txt`. EXE і пакети мають інженерний статус і не підписані. dev.45 — підготовлена версія, до успішного завершення Windows CI готовність інсталятора не підтверджено.

## Відтворення збірки

Ключ `--portable-only` створює ZIP без NSIS. Для збірки обох варіантів запустіть `npm run package:engineering`.

Потрібні Node.js 24, npm, NSIS і архіватор. На Windows скрипт використовує системний `tar.exe`, на Linux — `zip`. Якщо `makensis` відсутній у PATH, задайте `ATLAS_MAKENSIS` абсолютним шляхом. Для Linux-компілятора з набору Electron Builder задайте також `NSISDIR` коренем набору. Для інженерної збірки використано NSIS 3.0.4.1 із [архіву Electron Builder](https://github.com/electron-userland/electron-builder-binaries/releases/tag/nsis-3.0.4.1). SHA-256 архіву `9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa`.

```sh
npm ci
npm run test:core
npm run test:desktop
npm run package:engineering -- --portable-only
```

За наявності попередньої збірки перемістіть папку `out/engineering` до архіву. Для автономного пакування після встановлення npm-залежностей задайте `ATLAS_ELECTRON_ZIP_DIR` папкою з `electron-v45.7.0-win32-x64.zip`. Скрипт звіряє ZIP з контрольними сумами встановленого пакета Electron. `node scripts/package-engineering.mjs --stage-only` лише готує та перевіряє джерела для пакування. Збіг контрольних сум незалежних збірок не гарантовано через часові мітки інсталятора й ZIP.

## Локальні засоби документів

DOCX розбирається в ATLAS. PDF і OCR використовують зовнішні локальні виконувані файли. Щоб додати перевірений комплект до обох Windows-пакетів, задайте `ATLAS_WINDOWS_TOOLS_DIR` папкою з `LICENSES.txt` і такими файлами та їхніми залежностями:

- `poppler\pdftotext.exe` і `poppler\pdftoppm.exe`
- `tesseract\tesseract.exe` і `tesseract\tessdata\` з потрібними мовами

В інженерні пакети цього проходу комплект OCR/PDF не включено. Текстовий шар PDF обмежено 50 сторінками, OCR застосовується до п’яти перших сторінок без текстового шару. Повний профіль Windows, DPI, кілька моніторів, фізична зміна носія та сценарії відмов дивіться у [звіті приймання](ACCEPTANCE_1.0.uk.md).

