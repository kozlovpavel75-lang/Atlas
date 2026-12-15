# Сторонні компоненти

| Компонент | Ліцензія | Використання |
| --- | --- | --- |
| [Electron](https://github.com/electron/electron) | MIT. Окремі повідомлення Chromium входять до пакета | Настільна оболонка, Chromium, системні діалоги |
| [React](https://github.com/facebook/react) і React DOM | MIT | Інтерфейс |
| [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) | Public domain | Узагальнені берегові лінії та річки 1:110 млн, шар фізичної географії в GEO |
| [OpenLayers](https://openlayers.org/) | BSD-2-Clause | Геометрія, зображення, координати й карта |
| [Dagre](https://github.com/dagrejs/dagre) | MIT | Компонування FLOW |
| [Zod](https://github.com/colinhacks/zod) | MIT | Валідація `.atlas` |
| [Lucide](https://github.com/lucide-icons/lucide) | ISC і MIT, див. текст залежності | Іконки |
| [fflate](https://github.com/101arrowz/fflate) | MIT | Розпакування сторінок Draw.io |
| [Papa Parse](https://github.com/mholt/PapaParse) | MIT | CSV |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | MIT | PDF |
| [Vite](https://github.com/vitejs/vite), TypeScript, Playwright, Electron Packager | MIT або Apache-2.0, точні ідентифікатори в lockfile | Розробка, перевірка та компіляція |

Повний перелік версій прямих і транзитивних npm-залежностей — у `package-lock.json`. Тексти повідомлень виробничих залежностей — у [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt). Відтворення переліку — `node scripts/licenses.mjs`. Повідомлення Electron і Chromium переносяться зі штатного Windows-архіву.

Для технічного аудиту розглянуто [Draw.io Embed](https://www.drawio.com/docs/reference/embed-mode/), [maxGraph](https://maxgraph.github.io/maxGraph/docs/getting-started/), [QGIS](https://github.com/qgis/QGIS), [ELK](https://github.com/kieler/elkjs), [ECharts](https://github.com/apache/echarts), [Inkscape](https://gitlab.com/inkscape/inkscape) і [PptxGenJS](https://github.com/gitbrent/PptxGenJS). Їхнього коду та бібліотек фігур у збірці немає. Публічна ліцензія на код ATLAS не обрана, репозиторій приватний.
