from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'ATLAS_preview.html').read_text()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    errors=[]; requests=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:requests.append(r.url))
    page.on('dialog',lambda d:d.accept())
    page.set_content(html);page.locator('#canvas svg').wait_for()
    def click(id):page.locator('#'+id).click()
    def shape(i):return page.locator('[data-kind="shape"]').nth(i)
    def position(i):return shape(i).bounding_box()
    def select(i,add=False):shape(i).click(modifiers=['Shift'] if add else [])
    def check(condition,name):
        assert condition,name
        print('PASS:',name,flush=True)
    check(page.locator('[data-kind="shape"]').count()==5 and page.locator('[data-kind="connector"]').count()==4,'demo rendering')
    select(0);page.select_option('#preset','graphite');click('style');check(shape(0).locator('rect').first.get_attribute('fill')=='#353e49','preset application');click('undo');check(shape(0).locator('rect').first.get_attribute('fill')=='#dbe8f0','undo style');click('redo');check(shape(0).locator('rect').first.get_attribute('fill')=='#353e49','redo style')
    page.check('#gradient');page.check('#halo');page.check('#shadow');click('effects');check(page.locator('linearGradient').count()>0 and page.locator('filter').count()>0,'gradient, halo and shadow rendered')
    select(1,True);check(page.locator('#selection').inner_text().startswith('2'),'multi selection');before=[position(i) for i in (0,1)];q=before[1];page.mouse.move(q['x']+q['width']/2,q['y']+q['height']/2);page.mouse.down();page.mouse.move(q['x']+q['width']/2+45,q['y']+q['height']/2+65,steps=8);page.mouse.up();after=[position(i) for i in (0,1)];check(abs(after[0]['y']-before[0]['y'])>30 and abs((after[0]['y']-before[0]['y'])-(after[1]['y']-before[1]['y']))<2,'group drag with common delta');click('undo');check(abs(position(0)['y']-before[0]['y'])<2,'undo drag')
    click('group');check(page.locator('[data-kind="group"]').count()==1,'group rendered');click('collapse');check(page.locator('[data-kind="shape"]').count()==3,'collapse hides children');click('collapse');check(page.locator('[data-kind="shape"]').count()==5,'expand restores children');click('ungroup');check(page.locator('[data-kind="group"]').count()==0,'ungroup')
    page.select_option('#backgroundKind','gradient');click('background');check(page.locator('linearGradient[id="aatlas-bg"]').count()==1,'screen gradient');click('legend');check(page.get_by_text('Легенда',exact=True).count()==1,'automatic legend')
    page.fill('#newLabel','Спільна картка');click('entity');click('entityView');check(page.get_by_text('Спільна картка',exact=True).count()>=1,'entity representation');page.select_option('#module','INFO');click('addSheet');click('entityView');page.fill('#label','Змінена картка');click('rename');check(page.locator('[data-kind="shape"]').first.text_content()=='Змінена картка','rename shared entity');page.locator('#tabs button').first.click();check(page.get_by_text('Змінена картка',exact=True).count()>=1,'label synchronizes across sheets')
    page.locator('[data-tool="rect"]').click();page.fill('#newLabel','Створено');rect=page.locator('#canvas').bounding_box();page.mouse.click(rect['x']+100,rect['y']+100);check(page.get_by_text('Створено',exact=True).count()==1,'create shape by pointer');page.locator('[data-tool="select"]').click();click('fitText');click('fit');old=page.locator('#zoom').inner_text();page.mouse.move(rect['x']+300,rect['y']+200);page.mouse.wheel(0,-200);page.wait_for_timeout(150);check(page.locator('#zoom').inner_text()!=old,'cursor zoom')
    with page.expect_download() as info:click('export')
    d=info.value;data=Path(d.path()).read_text();check(data.startswith('<svg') and 'data-editor' not in data and 'data-element' not in data and 'Змінена картка' in data,'SVG export excludes editor overlays')
    check(not errors,'no uncaught browser errors');check(not requests,'no network requests during in-memory scenario');page.screenshot(path=str(root/'preview.png'));b.close()
