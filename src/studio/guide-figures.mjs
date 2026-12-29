// Only fixed lesson identifiers and numeric control values enter these drawings.
export function illustration(id,step,size=18){
 const ink='#20394e',teal='#147569',gold='#976121';
 const text=(x,y,t,n=14,c=ink,w=600)=>`<text x="${x}" y="${y}" fill="${c}" font-size="${n}" font-weight="${w}" text-anchor="middle">${t}</text>`;
 const rect=(x,y,w,h,fill='white',stroke='#b3c7d3',radius=8)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}"/>`;
 const box=(x,y,w,t,hot=false)=>rect(x,y,w,36,hot?'#d6f2ea':'white',hot?teal:'#bacdda')+text(x+w/2,y+23,t,14,hot?teal:ink);
 const path=(d,c=teal,w=2,extra='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${extra}/>`;
 const arrow=d=>path(d,teal,2,'marker-end="url(#atlasHelpArrow)"');
 const dot=(x,y,n)=>`<circle cx="${x}" cy="${y}" r="12" fill="${teal}"/>`+text(x,y+4,n,12,'white');
 const border=(x,y,w,h)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#3db4aa" fill-opacity=".08" stroke="${teal}" stroke-dasharray="5 4" rx="6"/>`;
 let body='';
 switch(id){
 case 'start':
  body=box(30,43,170,'Прийняти',step===1)+arrow('M200 61H310')+box(314,43,176,'Перевірити',step===1)+text(255,46,'Перехід',12,teal)+box(190,106,140,'Зберегти  ·  Ctrl+S',step===3);break;
 case 'navigate':
  body=rect(15,12,490,134)+rect(16,13,488,30,'#233c50',ink)+text(66,34,'ATLAS',14,'white')+text(351,34,'Інструменти',12,'white')+text(449,34,'Властивості',12,'white')+rect(16,44,105,100,step===0?'#cef1e9':'#edf3f5')+rect(397,44,107,100,step===1?'#cef1e9':'#edf3f5')+text(68,72,'Додати',13)+text(68,97,'Знайти',13)+box(202,60,114,'Картка',true)+text(450,73,'Форма',13)+text(450,97,'Колір',13)+text(262,128,'Лупа      −    100%    +      Вмістити',13,teal);break;
 case 'type':
  for(const [i,name] of ['Склад','Порт','Київ'].entries()){
   const x=22+i*163;
   body+=rect(x,24,150,85)+text(x+75,60,name,size,teal,700)+text(x+75,89,['Відправлення','Перевірка','Доставка'][i],12,ink,400);
  }
  body+=border(14,step===0?15:31,493,step===0?102:41)+text(260,140,'Заголовки   ·   '+size+'      А−     А+',14,teal);break;
 case 'layers':
  body=rect(66,63,278,80,'#d1e3eb')+rect(45,42,278,80,'#f8ebcc')+rect(24,21,278,80)+border(36,32,254,58)+box(44,43,106,'Склад',true)+box(169,43,110,'Вантаж',true)+text(416,52,'Примітки',14,gold)+text(416,90,'Картки',14,teal)+text(416,128,'Підкладка',14);break;
 case 'LINK':
  body=box(310,58,181,'Склад № 2',step>0)+arrow('M177 76H306')+text(242,62,'працює у',13,teal)+rect(25,38,152,76)+dot(101,59,'О')+text(101,91,'Олена',16)+text(260,139,'Особа    →    Зв’язок    →    Організація',13,ink);break;
 case 'GEO':
  body=path('M-5 128L151 19L372 129L526 23M25 0L151 160M252 0L377 160M0 32L520 122','#fff',16)+path('M356 -8Q278 37 332 82T265 168','#b9dfeb',25)+path('M63 106L204 45L310 106L455 52',teal,4)+dot(63,106,1)+dot(204,45,2)+dot(455,52,3)+text(63,138,'Склад')+text(204,23,'Перевірка')+text(455,31,'Доставка')+text(431,149,'Умовний маршрут',11,ink);break;
 case 'TIME':
  body=rect(279,31,132,77,'#ffefd2','#deb980')+path('M35 85H483')+text(345,55,'3 дні без записів',13,gold);
  for(const [i,x] of [79,227,443].entries())body+=dot(x,85,i+1)+text(x,120,['01.12','03.12','07.12'][i])+text(x,141,['Відправлення','Перевірка','Доставка'][i],12);break;
 case 'STRUCTURE':
  body=box(169,11,182,'Керівник складу',true)+arrow('M260 47V74H132V102')+arrow('M260 74H388V102')+box(47,106,170,'Диспетчер')+box(303,106,170,'Комірник');break;
 case 'FLOW':
  body=box(13,61,108,'Огляд')+arrow('M121 79H166')+path('M170 79L226 31L282 79L226 127Z',teal,2)+text(226,84,'Ціла?',16,teal)+arrow('M282 79H305V33H351')+arrow('M305 79V126H351')+text(329,23,'Так',12,teal)+text(328,115,'Ні',12,gold)+box(355,15,153,'Прийняти',true)+box(355,108,153,'Повторний огляд');break;
 case 'PLAN':
  body=path('M148 141H86V19H269V141H205',ink,6)+path('M148 141V84M205 141A57 57 0 0 0 148 84',teal,2)+text(180,63,'24 м²',20,teal)+text(56,87,'4 м')+text(181,13,'6 м',12)+box(324,28,154,'Масштаб',step===1)+text(400,100,'6 × 4 = 24 м²',17);break;
 case 'INFO':
  body=path('M91 80H221M221 70C325 70 287 38 406 38','#68b9ad',30)+path('M91 105H221C315 105 293 124 406 124','#d8a351',20)+rect(85,53,10,65,ink,ink,2)+rect(216,53,10,65,ink,ink,2)+text(50,89,'Склад')+text(221,32,'Порт · 10')+text(459,43,'Київ · 6')+text(460,129,'Львів · 4');break;
 case 'causes':
  body=arrow('M26 83H350')+path('M86 32L158 83M187 135L270 83M79 49H109M119 66H133M172 110H227')+text(94,21,'Транспорт')+text(48,51,'Затор',12)+text(81,70,'Поломка',12)+text(179,151,'Документи')+text(136,112,'Помилка',12)+box(355,65,149,'Запізнення',true);break;
 case 'FREE':
  body=rect(40,24,216,116,'#d7e9eb',teal)+text(148,89,'Склад',20)+path('M417 89C389 160 347 18 310 105Q283 146 255 111',gold,3)+text(414,65,'Вхід',18,gold)+dot(256,110,1);break;
 case 'import':
  body=rect(27,13,184,133)+box(55,27,128,'Огляд')+path('M119 63V95','#8c9ba3',3)+box(55,96,128,'Акт')+arrow('M228 80H287')+box(333,25,130,'Огляд',true)+arrow('M398 61V92')+box(333,96,130,'Акт',true)+border(326,19,144,119);break;
 case 'export':
  body=box(21,59,144,'Проєкт .atlas',true)+arrow('M165 77H216V37H274')+arrow('M216 77V119H274')+box(278,19,220,'PDF   ·   Друк',step===2)+box(278,101,220,'PNG   ·   Зображення',step===2);break;
 case 'keys':
  for(const [i,keys] of [['Ctrl','Клацання'],['Пробіл','Миша'],['Ctrl','Z'],['Ctrl','S']].entries()){
   const x=12+i*125;body+=box(x,18,117,keys[0],i===step)+text(x+59,77,'+')+box(x,91,117,keys[1],i===step);
  }break;
 default:throw Error('Unknown guide illustration');
 }
 return `<svg viewBox="0 0 520 160" width="520" height="160" aria-hidden="true" font-family="Segoe UI,Arial,sans-serif"><defs><marker id="atlasHelpArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${teal}"/></marker></defs>${body}</svg>`;
}
