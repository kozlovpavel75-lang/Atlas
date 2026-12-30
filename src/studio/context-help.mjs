import {mountGuide} from './guide.mjs';
// Keep help outside project data and exported SVG. The badge has no text
// node, so command search, shortcuts and button labels remain unchanged.
const tips=new Map();
function explain(keys,message){
 for(const key of keys.split(' '))tips.set(key,message);
}
explain('infoQuickChart if-choose','Виберіть тип діаграми та заповніть рядки. Подвійне клацання готової діаграми відкриває її дані.');
explain('sankey','Товщина смуги показує обсяг. Введіть повні маршрути «А → Б → В» і «А → Б → Г» зі значеннями 6 і 4. На етапі Б отримаєте 10. До 12 етапів.');
explain('ishikawa','Введіть наслідок у заголовку. Запишіть «Люди :: Брак досвіду» та «Люди :: Перевтома» окремими рядками. Обидві причини потраплять на одну гілку.');
explain('infoQuickTable table','Запишіть назву та значення в кожному рядку. Збільште висоту таблиці, якщо видно лише частину списку.');
explain('infoQuickKpi kpi','Показує одне підсумкове число. Виберіть суму, середнє або частку. Для частки задайте значення цілого.');
explain('if-import','Вставте масив рядків, наприклад [{"label":"А → Б","value":25}]. Перевірте дані перед додаванням на полотно.');
explain('fp-bpmn','Виберіть XML або BPMN з одним процесом. Умови переходів стануть текстом на стрілках. Перевірте дорожки й пропущені елементи перед підтвердженням.');
explain('fp-import','Вставте просту схему Mermaid або PlantUML. Запишіть кожен блок і кожен зв’язок окремим рядком.');
explain('flowCheck fp-check','Шукає розриви й тупики в процесі. Перевірте початок, завершення та виходи з рішень.');
explain('flowLane fp-addlane','Позначте зону відповідальності відділу або виконавця. Розмістіть у ній відповідні кроки процесу.');
explain('fp-scale','Вкажіть координати двох точок і реальну відстань між ними в метрах. Масштаб потрібний для площ та ізометрії.');
explain('fp-views','Спочатку відкалібруйте план. Задайте висоту стін для об’ємного перегляду. Для порівняння планів сумістіть початки координат.');
explain('fp-rooms','Після калібрування показує площу й периметр кожної кімнати. Перекриті ділянки двох контурів враховуються двічі.');
explain('planBackground media-add quickImage','Додає зображення на аркуш. Для редагування блоків із зображення скористайтеся «Схема із зображення» у панелі експорту.');
explain('ex-scan','Оберіть чітку схему на світлому тлі. Перевірте знайдені блоки, підписи й напрямки стрілок. Для OCR потрібен локальний Tesseract, для PDF — Poppler.');
explain('parser-scan','Вставте текст або таблицю. Перед створенням аркушів перевірте знайдені назви, події та зв’язки.');
explain('ts-gaps','Задайте мінімальну тривалість перерви. Пошук враховує тривалість подій і точність дат. Записи без дат пропускаються.');
explain('timeRange timeFilters','Обмежте видимі події періодом. Скидання фільтра поверне повну хронологію.');
explain('ts-staff','Виберіть дві дати, щоб побачити зміни призначень на видимих шарах. Записи без дат пропускаються.');
explain('geo-geocode','Знаходить координати за адресою. Після підтвердження запит піде до Nominatim. Не передавайте конфіденційні адреси.');
explain('geo-driving','Введіть 2–12 пар координат у порядку подорожі. Після підтвердження OSRM отримає точки й побудує автомобільний маршрут.');
explain('geo-network','Завантажте лінії мережі й задайте початок та кінець. Перетини з’єднуються лише за наявності спільної вершини.');
explain('geo-animate','Виберіть одну лінію. Маркер пройде її за 12 секунд незалежно від фактичної швидкості.');
explain('geoQuickMap geoOsm osm-load','Виберіть автономну підкладку або дозвольте завантаження видимої ділянки OpenStreetMap. Захищені проєкти працюють офлайн.');
explain('geo-kml','Передає назви й координати видимих точок, ліній і полігонів. Вимкніть зайві шари перед експортом.');
explain('geo-loadpack','Створює окрему офлайн-карту з підкладкою та геоданими з пакета.');
explain('graphToolsToggle','Виберіть картку для перегляду оточення або дві картки для пошуку шляху й порівняння.');
explain('graphPathSelected','Виділіть дві картки з Shift, щоб знайти найкоротший ланцюжок фактичних зв’язків.');
explain('graphFocusSelected','Виділіть картку, щоб зосередитися на її оточенні. Скиньте фокус для повернення до всього графа.');
explain('compareFacts mergeKeep','Порівняйте дві сутності. Об’єднання переносить посилання другої до першої в усьому проєкті. Обидві картки залишаться.');
explain('taskGroups','Збирає пов’язані картки в колонки для читання та друку. Перетягуйте картки між групами. Початкова схема зберігається.');
explain('designStudio','Змініть розташування об’єктів, кольори та формат друку. Спочатку перегляньте результат.');
explain('ex-a2','Огляд мережі з номерами карток. Підписи зв’язків друкуються окремо, без фотографій.');
explain('optimizeLayout','Підбирає розмір карток, тексту й ліній та прокладає зв’язки. Для друку спершу виберіть папір. Перевірте результат і натисніть «Застосувати».');
explain('compare graphApplyLayout layout-apply','Упорядковує картки графа. Для радіальної схеми спочатку виберіть центральну картку. Перевірте перетини ліній після зміни.');
explain('saveVariant','Зберігає розміщення й оформлення цього аркуша. Назви, фото та поля залишаються спільними для всіх варіантів.');
explain('savePalette','Зберігає тему в локальному профілі. Для перенесення на інший комп’ютер експортуйте бібліотеку тем.');
explain('rv-split','Виберіть другий аркуш для перегляду поруч. Масштаби можна синхронізувати. Закрийте перегляд для редагування.');
explain('rv-check','Перевірте попередження перед передачею схеми. Перегляньте видимі підписи та зображення в масштабі друку.');
explain('loupeToggle','Наведіть вказівник на дрібні деталі полотна для збільшення втричі. Повторне натискання вимикає лупу.');
explain('takeSheets pasteSheets','Скопіюйте аркуш, відкрийте інший проєкт у цьому ж вікні й вставте. Разом із ним переносяться залежні аркуші та приховані дані.');
explain('exportMore ex-save','DOCX і PPTX містять зображення аркуша. XLSX містить підписи. Для великої схеми виберіть PDF та перевірте поділ на сторінки.');
explain('show-gif','Зберігає кадри сценарію з підписами у форматі 960 × 540 без звуку.');
explain('show-mp4','Записує показ у реальному часі, 1920 × 1080 без звуку. Потрібен кодек. Онлайн-тайли карти не входять у відео.');
explain('linkFact link-create','Задайте тип, напрям і достовірність зв’язку. Ці дані враховуються в аналітиці графа.');
explain('connect','Клацніть контур першого блока, проміжні точки вигину й контур другого блока. Esc скасовує побудову.');
explain('geo-line','Вкажіть точки маршруту на карті. Завершіть подвійним клацанням або Enter.');
explain('geo-polygon','Поставте щонайменше три вершини зони й натисніть Enter. Перетягуйте вершини для уточнення меж.');
explain('addSheet','Додає аркуш іншого або того самого типу до поточного проєкту. Правою кнопкою на вкладці відкрийте керування аркушем.');
explain('addLayer','Розділіть об’єкти за темами. Шар можна приховати перед експортом або заблокувати від змін.');

explain('bar','Впишіть назви категорій і величини в окремих рядках. Висота стовпчика показує значення.');
explain('line','Введіть значення в порядку часу або кроків. Лінія з’єднає їх у порядку рядків.');
explain('donut pie','Введіть невід’ємні частини одного цілого. Розмір сектора залежить від частки в загальній сумі.');
explain('geo-sector','Задайте центр, радіус у метрах, азимут від півночі за годинниковою стрілкою та кут сектора.');
explain('geo-savepack','Зберігає власну підкладку PNG з її межами та даними карти для перенесення на інший комп’ютер.');
explain('geo-measure','Виберіть дві точки, щоб отримати відстань і напрямок від першої до другої.');
explain('geoQuickPin','Клацніть місце на карті й підпишіть точку. Для точного введення скористайтеся координатами.');
explain('structureLayout','Упорядковує блоки за прямим підпорядкуванням. Спочатку додайте керівника й підлеглі блоки.');
explain('structureChild','Виберіть керівника й введіть назву підлеглого блока. Зв’язок підпорядкування створиться автоматично.');
explain('timeQuickAdd ts-quick ts-add','Створює картку події. Задайте дату або період, точність і пов’язаних учасників.');
explain('legend','Формує легенду за позначеннями на аркуші. В оформленні можна змінити її заголовок та кольори.');
explain('cmp-add','Виберіть аркуш і рамку. LIVE оновлюється разом із джерелом, SNAPSHOT фіксує його поточний вигляд.');
explain('rv-capture rv-compare','Зафіксуйте стан аркуша перед редагуванням. Потім порівняйте з поточним станом і перевірте зміни.');
explain('rv-save rv-load','Збережіть шаблон для повторного використання або виберіть файл шаблону для імпорту. Перевірте вміст перед передачею.');
explain('ts-overlap','Шукає події з перетином інтервалів. Збіг у часі сам по собі не доводить причинного зв’язку.');
explain('ts-ownership','Розрахунок спирається на задокументовані частки. Перевірте дату та повноту даних про власників.');
explain('link-expand','Виділіть картку, вкажіть глибину пошуку та напрямок зв’язків. Більша глибина охопить більше посередників.');
explain('link-paths','Виділіть дві картки. Перегляньте, хто пов’язаний з обома та через кого проходять ланцюжки зв’язків.');
explain('link-stats layout-clusters','Компонента об’єднує вершини, між якими є шлях. Ступінь вершини показує кількість суміжних зв’язків.');
explain('layout-pin layout-unpin','Закріпіть картки, які мають залишатися на місці під час автоматичного компонування. Відкріпіть для вільного розміщення.');
explain('show-add','Виберіть аркуш і вид, вкажіть підпис та тривалість. Додайте кадр у послідовність показу.');
explain('show-export','Зберігає автономний HTML із кадрами сценарію та керуванням показом. Перегляньте підписи перед передачею.');
explain('plan-scale','Клацніть кінці відрізка відомої довжини й введіть реальну відстань у метрах.');
explain('plan-room','Позначте кути приміщення по порядку й натисніть Enter. Уникайте перетинів стін контуру.');
explain('plan-room-rect','Протягніть від одного кута кімнати до протилежного. Для складного контуру задайте вершини по черзі.');
explain('plan-door plan-window','Наведіть на стіну або межу кімнати й клацніть підсвічене місце. З Alt задайте розмір двома точками.');
explain('plan-wall','Вкажіть кінці стіни. Shift вирівнює напрям, Alt тимчасово вимикає прив’язку.');
explain('plan-dimension','Вкажіть дві точки для розмірної лінії. До калібрування відстань показується в умовних одиницях.');
explain('plan-route free-polyline free-polygon','Клацайте вершини по черзі. Натисніть Enter для завершення або Esc для скасування.');
explain('free-pencil geo-freehand','Малюйте із затиснутою лівою кнопкою миші. Відпустіть її, щоб завершити лінію.');
explain('geo-circle','Позначте центр та точку на межі кола. Для точного радіуса скористайтеся введенням координат.');
explain('geo-rectangle geo-arrow','Вкажіть початкову й кінцеву точки на карті. Esc скасовує незавершену побудову.');
explain('time-scale timeQuickView','Показує події на пропорційній шкалі. Для зміни масштабу утримуйте Ctrl і прокручуйте коліщатко.');
explain('time-density','Допомагає побачити періоди концентрації подій. Перевірте фільтри дат перед порівнянням.');
explain('time-compare','Зіставте події на одній часовій осі. Уточніть межі періоду для детального огляду.');
explain('textMarquee','Протягніть рамку по написах навіть усередині картки. Ctrl додає інші написи. Виберіть розмір у панелі, що з’явиться. Esc завершує.');
const tip=document.createElement('div');
tip.id='atlas-context-tip';tip.role='tooltip';tip.hidden=true;
const style=document.createElement('style');
style.textContent=`
button i.atlas-question{display:inline-flex!important;align-items:center;justify-content:center;flex:none;width:15px;height:15px;margin-inline-start:5px;border:1px solid currentColor;border-radius:50%;font:600 11px/1 system-ui;vertical-align:middle;color:inherit;opacity:.78;cursor:help;pointer-events:auto}
i.atlas-question::before{content:"?"}
button i.atlas-question:hover{background:#116669;color:white;opacity:1}
#atlas-context-tip{position:fixed;z-index:2147483647;width:min(310px,calc(100vw - 20px));padding:11px 14px;border:1px solid #a7bfbe;border-radius:9px;box-shadow:0 6px 24px #142e3c30;background:#fff;color:#193540;font:13px/1.48 system-ui;text-align:left;white-space:normal;overflow-wrap:anywhere;pointer-events:none}
#atlas-context-tip[hidden]{display:none!important}
.chart-data-row:has(input[hidden]){grid-template-columns:minmax(0,1fr) 25px}
`;
document.head.append(style);
let active;
function hide(){
 if(!active)return;
 tip.hidden=true;tip.remove();active=null;
}
function show(button,badge){
 hide();active=button;
 (button.closest('dialog')??document.body).append(tip);
 tip.textContent=button.dataset.atlasHelp;tip.hidden=false;
 const r=badge.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
 tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';
 tip.style.top=Math.max(8,r.bottom+h+16>innerHeight?r.top-h-8:r.bottom+8)+'px';
}
function decorate(b){
 const msg=tips.get(b.id)||tips.get(b.dataset.chartType)||tips.get('plan-'+b.dataset.planTool)||tips.get('free-'+b.dataset.freeTool)||tips.get('time-'+b.dataset.timeView)||tips.get('geo-'+b.dataset.geoTool)||tips.get(b.dataset.tool);
 if(!msg||b.querySelector('.atlas-question'))return;
 const badge=document.createElement('i');badge.className='atlas-question';badge.title='';badge.setAttribute('aria-hidden','true');
 b.dataset.atlasHelp=msg;b.setAttribute('aria-description',msg);
 (b.querySelector('strong')??b).append(badge);
 badge.onpointerenter=()=>show(b,badge);badge.onpointerleave=hide;
}
function scan(node){
 if(node.nodeType!==1)return;
 if(node.matches('button'))decorate(node);
 node.querySelectorAll('button').forEach(decorate);
}
scan(document.body);
new MutationObserver(records=>{
 if(active&&(!active.isConnected||!active.getClientRects().length))hide();
 for(const r of records){
  if(r.target.localName==='button')decorate(r.target);
  for(const n of r.addedNodes)if(n.localName&&n.namespaceURI==='http://www.w3.org/1999/xhtml')scan(n);
 }
}).observe(document.body,{childList:true,subtree:true});
for(const type of ['pointerdown','mousedown','click','dblclick'])window.addEventListener(type,e=>{
 const badge=e.target.closest?.('.atlas-question');
 if(!badge){if(type==='pointerdown')hide();return;}
 e.preventDefault();e.stopImmediatePropagation();
 if(type==='click')show(badge.closest('button'),badge);
},true);
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&active){hide();e.preventDefault();e.stopImmediatePropagation();}
},true);
window.addEventListener('focusin',e=>{
 hide();if(e.target.dataset?.atlasHelp&&e.target.matches(':focus-visible'))show(e.target,e.target);
});
for(const event of ['focusout','resize','scroll','blur','close'])window.addEventListener(event,hide,true);
mountGuide(tips,hide);
