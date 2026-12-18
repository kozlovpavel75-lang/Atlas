import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGN48OouSYhhVMOohuGrAQD68acf+6b/iAAAAABJRU5ErkJggg==','base64')
async function downloaded(page, button) {
  const pending = page.waitForEvent('download')
  await button.click()
  const file = await pending
  return { name:file.suggestedFilename(), bytes:await readFile(await file.path()) }
}
async function sheetExport(page, kind) {
  await page.getByRole('button',{name:'Експорт',exact:true}).click()
  await page.getByLabel('Формат', {exact:true}).selectOption(kind)
  return downloaded(page,page.getByRole('button',{name:'Зберегти аркуш',exact:true}))
}

let requests
let errors
test.beforeEach(async({page,context})=>{
  requests = []
  errors = []
  page.on('pageerror',e=>errors.push(e.message))
  await context.route('**/*',route=>{
    const url=route.request().url()
    if (url.startsWith('http://127.0.0.1:4173/') || /^(data|blob):/.test(url)) return route.continue()
    requests.push(url)
    return route.abort()
  })
  await page.goto('/')
})
test.afterEach(async()=>{
  expect(errors).toEqual([])
  expect(requests).toEqual([])
})

test('FLOW through the normal UI, native project contents and vector export',async({page})=>{
  const canvas = page.locator('.diagram')
  await page.getByRole('button',{name:'Блок',exact:true}).click()
  await canvas.click({position:{x:75,y:100}})
  await page.getByRole('button',{name:'Умова',exact:true}).click()
  await canvas.click({position:{x:350,y:200}})
  await page.getByRole('button',{name:'З’єднання',exact:true}).click()
  await canvas.locator('[data-node]').nth(0).click()
  await canvas.locator('[data-node]').nth(1).click()
  await expect(canvas.locator('[data-edge]')).toHaveCount(1)
  await page.getByRole('button',{name:'Скасувати дію',exact:true}).click()
  await expect(canvas.locator('[data-edge]')).toHaveCount(0)
  await page.getByRole('button',{name:'Повторити дію',exact:true}).click()
  await expect(canvas.locator('[data-edge]')).toHaveCount(1)
  await page.getByRole('tab',{name:'Властивості',exact:true}).click()
  await canvas.locator('[data-node]').first().click()
  await page.getByLabel('Підпис',{exact:true}).fill('Первинне джерело')
  await page.getByLabel('Підпис',{exact:true}).press('Enter')
  await page.getByRole('tab',{name:'Джерела',exact:true}).click()
  await page.getByLabel('Джерело',{exact:true}).fill('Навчальний приклад')
  await page.getByLabel('Джерело',{exact:true}).press('Enter')
  await page.getByLabel('Достовірність',{exact:true}).selectOption('hypothesis')
  await page.getByRole('button',{name:'Зображення',exact:true}).click()
  await page.locator('input[type=file]').setInputFiles({name:'dot.png',mimeType:'image/png',buffer:png})
  await expect(canvas.locator('[data-node]')).toHaveCount(3)
  await page.getByRole('tab',{name:'Шари',exact:true}).click()
  await page.getByRole('button',{name:'Додати шар',exact:true}).click()
  await page.getByRole('button',{name:'Основний шар · Приховати',exact:true}).click()
  await expect(canvas.locator('[data-node]')).toHaveCount(0)
  await page.getByRole('button',{name:'Основний шар · Показати',exact:true}).click()
  await expect(canvas.locator('[data-node]')).toHaveCount(3)
  const saved = await downloaded(page,page.getByRole('button',{name:'Зберегти проєкт',exact:true}))
  expect(saved.name).toMatch(/\.atlas$/)
  const project = JSON.parse(saved.bytes)
  expect(project.sheets[0].nodes[0].meta).toMatchObject({source:'Навчальний приклад',confidence:'hypothesis'})
  expect(Object.keys(project.assets)).toHaveLength(1)
  const svg = (await sheetExport(page,'svg')).bytes.toString()
  expect(svg).toContain('Первинне джерело')
  expect(svg).toContain('data:image/png;base64,')
  expect(svg).not.toContain('data-editor')
  const picture = await sheetExport(page,'png')
  expect(picture.bytes.subarray(0,8)).toEqual(png.subarray(0,8))
  await page.reload()
  await page.locator('input[type=file]').setInputFiles({name:saved.name,mimeType:'application/json',buffer:saved.bytes})
  await expect(canvas.locator('[data-node]')).toHaveCount(3)
  await expect(canvas.locator('[data-edge]')).toHaveCount(1)
})

test('GEO offline coordinates, local basemap, imported features, legend and PDF',async({page})=>{
  await page.getByRole('button',{name:'Додати аркуш',exact:true}).click()
  await page.getByRole('button',{name:'Новий аркуш GEO',exact:true}).click()
  await expect(page.getByLabel('Інтерактивна карта',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Координати',exact:true}).click()
  await page.getByLabel('Широта, довгота').fill('501916N 0265232E')
  await page.getByLabel('Підпис',{exact:true}).fill('Тестова точка')
  await page.getByRole('button',{name:'Додати точку',exact:true}).click()
  await expect(page.getByText('Легенда',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Локальний растр',exact:true}).click()
  await page.locator('input[type=file]').setInputFiles({name:'basemap.png',mimeType:'image/png',buffer:png})
  for(const [key,value] of Object.entries({Захід:'26.82',Південь:'50.28',Схід:'26.93',Північ:'50.37'})){
    await page.getByRole('dialog').getByRole('textbox',{name:key,exact:true}).fill(value)
  }
  await page.getByRole('button',{name:'Додати підкладку',exact:true}).click()
  await page.getByRole('button',{name:'Геодані',exact:true}).click()
  await page.locator('input[type=file]').setInputFiles({name:'sample.csv',mimeType:'text/csv',
    buffer:Buffer.from('name,lat,lon\nStop,50.32,26.85')})
  await expect(page.getByText('Імпортовано об’єктів: 1',{exact:true})).toBeVisible()
  await expect(page.locator('.map-legend')).toContainText('basemap.png')
  const saved = await downloaded(page,page.getByRole('button',{name:'Зберегти проєкт',exact:true}))
  const data = JSON.parse(saved.bytes)
  expect(data.sheets[1].features[0].geometry.coordinates[0]).toBeCloseTo(26.8755556)
  expect(data.sheets[1].features[0].geometry.coordinates[1]).toBeCloseTo(50.3211111)
  expect(data.sheets[1].rasters).toHaveLength(1)
  expect(Object.keys(data.assets)).toHaveLength(1)
  const maps = await downloaded(page,page.getByRole('button',{name:'Експортувати GeoJSON',exact:true}))
  expect(JSON.parse(maps.bytes).features).toHaveLength(2)
  const pdf = await sheetExport(page,'pdf')
  expect(pdf.bytes.subarray(0,5).toString()).toBe('%PDF-')
  await page.reload()
  await page.locator('input[type=file]').setInputFiles({name:'test.atlas',mimeType:'application/json',buffer:saved.bytes})
  await page.getByRole('tab',{name:'Карта 1',exact:true}).click()
  await expect(page.locator('.map-legend')).toContainText('sample.csv')
  expect((await sheetExport(page,'svg')).bytes.toString()).toContain('data:image/png')
})

test('malformed files, Draw.io import, recovery and language',async({page})=>{
  await page.locator('input[type=file]').setInputFiles({name:'broken.atlas',mimeType:'application/json',buffer:Buffer.from('{"version":10}')})
  await expect(page.getByRole('alert')).toContainText('Невалідний формат')
  await page.getByRole('button',{name:'Draw.io / GraphML',exact:true}).click()
  await page.locator('input[type=file]').setInputFiles({name:'flow.drawio',mimeType:'text/xml',buffer:Buffer.from(
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" parent="1" vertex="1" value="Imported node"><mxGeometry x="120" y="140" width="190" height="80"/></mxCell></root></mxGraphModel>')})
  await expect(page.locator('.diagram')).toContainText('Imported node')
  await expect(page.getByText('Автозбереження виконано',{exact:true})).toBeVisible()
  await page.reload()
  await page.getByRole('button',{name:'Відновити попередній сеанс',exact:true}).click()
  await page.getByRole('tab',{name:'flow.drawio',exact:true}).click()
  await expect(page.locator('.diagram')).toContainText('Imported node')
  await page.getByRole('button',{name:'English interface',exact:true}).click()
  await expect(page.getByRole('button',{name:'Export',exact:true})).toBeVisible()
})

test('diagram workspace example renders',async({page})=>{
  await page.getByRole('button',{name:'Демо-проєкт',exact:true}).click()
  await expect(page.locator('.diagram')).toContainText('Зафіксувати джерело')
  if (process.env.ATLAS_SCREENSHOT) await page.screenshot({path:process.env.ATLAS_SCREENSHOT})
})

test('diagram style switcher and database JSON package import',async({page})=>{
  await page.getByRole('button',{name:'Демо-проєкт',exact:true}).click()
  const styleSelect = page.getByLabel('Стиль схеми',{exact:true})
  await styleSelect.selectOption('blueprint')
  await expect(page.locator('.diagram')).toHaveAttribute('data-diagram-style','blueprint')
  const svg = (await sheetExport(page,'svg')).bytes.toString()
  expect(svg).toContain('#0f2233')

  const pkg = JSON.stringify({
    entities: {
      ids: [101, 102],
      entities: {
        '101': { id: 101, entity_type: 14, country: 'UKR', title: 'Іваненко Іван', logo: 'data:image/png;base64,' + png.toString('base64'), is_init: true, description: 'Тестовий опис', alternativeTitles: ['ІНПП: 123456'] },
        '102': { id: 102, entity_type: 16, country: 'UKR', title: 'ТОВ "ТЕСТ"', is_init: false, description: 'код: 999999' },
      },
    },
    relationships: {
      ids: ['501'],
      entities: {
        '501': { id: '501', entity_id_1: 101, entity_id_2: 102, relationship_type_id: 1, brief: 'Власник', description: 'Іваненко Іван власник ТОВ "ТЕСТ"' },
      },
    },
  })
  await page.getByRole('button',{name:'Пакет бази (JSON)',exact:true}).click()
  await page.locator('input[type=file]').setInputFiles({name:'project_test.json',mimeType:'application/json',buffer:Buffer.from(pkg)})
  await expect(page.locator('.diagram [data-node]')).toHaveCount(2)
  await expect(page.locator('.diagram [data-edge]')).toHaveCount(1)
  await expect(page.locator('.diagram')).toContainText('Іваненко Іван')
  await expect(page.locator('.diagram')).toContainText('Власник')
})
