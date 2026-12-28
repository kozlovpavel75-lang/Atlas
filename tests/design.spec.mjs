import {test,expect} from '@playwright/test';
import {isStudioAsset} from '../desktop/studio-assets.cjs';
import path from 'node:path';

test('Studio previews a composed sheet without mutating the original, applies and undoes',async({page})=>{
 await page.route('http://atlas.test/**',async route=>{
  const file=new URL(route.request().url()).pathname;
  if(!isStudioAsset(file))return route.abort();
  await route.fulfill({path:path.resolve('src'+file),contentType:file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8'});
 });
 await page.goto('http://atlas.test/studio/index.html');
 await page.locator('#designStudio').click();
 await page.selectOption('#df','A3');
 await page.locator('#compare').click();
 await expect(page.locator('#choices img')).toHaveCount(6);
 await page.locator('[data-layout="circle"]').click();
 await expect(page.locator('#dm')).toHaveValue('circle');
 await page.locator('[data-theme="signature"]').click();
 await expect(page.locator('#atlasDesign output')).toContainText('Коло');
 await expect.poll(()=>page.locator('#atlasDesign img').evaluate(i=>i.naturalWidth)).toBeGreaterThan(0);
 await expect(page.locator('#schemeTheme')).toHaveValue('');
 await page.locator('#designApply').click();
 await expect(page.locator('#schemeTheme')).toHaveValue('signature');
 await page.keyboard.press('Control+z');
 await expect(page.locator('#schemeTheme')).toHaveValue('');
});
