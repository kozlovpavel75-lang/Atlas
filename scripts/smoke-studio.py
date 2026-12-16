"""Offline Chromium renderer integration smoke, not Electron/Windows acceptance.

Uses the checkout's real HTML, ESM modules and panels with only relative import
specifiers rewritten to an in-memory import map. No application code stubs.
Run with Python playwright installed; set ATLAS_CHROMIUM to browser executable.
"""
import base64
import json
import os
import posixpath
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1] / 'src'
RELATIVE = re.compile(r"(?m)(\bfrom\s*|\bimport\s*|\bimport\(\s*)(['\"])(\.{1,2}/[^'\"]+)\2")


def embedded_studio():
    imports = {}
    for f in sorted([*(ROOT/'core').glob('*.mjs'), *(ROOT/'studio').glob('*.mjs')]):
        key = f.relative_to(ROOT).as_posix()
        source = RELATIVE.sub(lambda m: m[1]+m[2]+'atlas/'+posixpath.normpath(posixpath.join(posixpath.dirname(key), m[3]))+m[2], f.read_text(encoding='utf-8'))
        imports['atlas/'+key] = 'data:text/javascript;base64,'+base64.b64encode(source.encode()).decode()
    html = (ROOT/'studio/index.html').read_text(encoding='utf-8')
    marker = '<script type="module" src="./studio.mjs"></script>'
    assert html.count(marker) == 1
    return html.replace(marker, '<script type="importmap">'+json.dumps({'imports': imports})+'</script><script type="module">import "atlas/studio/studio.mjs";</script>')


def smoke(page):
    page.set_default_timeout(3500)
    page.on('dialog', lambda d: d.accept())
    errors, network = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('request', lambda r: network.append(r.url) if r.url.startswith(('http:', 'https:', 'ws:', 'wss:')) else None)
    page.set_content(embedded_studio(), wait_until='load')
    q = page.locator
    done = []
    def check(label):
        assert not errors, errors
        assert not network, network
        done.append(label)
        print('PASS', label, flush=True)
    def click(selector):
        q(selector).click()
    def category(name):
        kind = {'Дані модуля': 'data', 'Малювання': 'draw', 'Створення': 'create',
                'Перевірка': 'review', 'Експорт / показ': 'output'}[name]
        if q('.workspace').evaluate('(e)=>e.classList.contains("hide-left")'):
            click('#workspacePanels')
        q('[data-category-tab="'+kind+'"]').click()
    def reveal(selector):
        # Open only existing disclosure controls using their summaries.
        node = q(selector)
        while True:
            details = node.locator('xpath=ancestor::details[not(@open)]').first
            if not details.count():
                break
            details.locator(':scope > summary').click()
        expect(node).to_be_visible()
        return node
    def sheet(module, name=None):
        category('Створення')
        reveal('#wiz-module').select_option(module)
        q('#wiz-name').fill(name or 'Smoke '+module)
        q('#wiz-source').select_option('blank')
        click('#wiz-create')
        expect(q('#tabs button.active')).to_contain_text(name or 'Smoke '+module)
        category('Дані модуля')
    def canvas_count(kind, n):
        expect(q('#canvas [data-kind="'+kind+'"]')).to_have_count(n)
    expect(q('#canvas svg')).to_have_count(1)
    canvas_count('shape', 5)
    canvas_count('connector', 4)
    check('startup: actual demo and all modules mounted')
    # A shape is placed in one click. Escape keeps the default caption.
    expect(q('.workspace')).to_have_class(re.compile(r'hide-left'))
    click('[data-tool="rect"]')
    q('#canvas').click(position={'x': 115, 'y': 115})
    expect(q('#canvasLabel')).to_be_focused()
    page.keyboard.press('Escape')
    canvas_count('shape', 6)
    click('#undo'); canvas_count('shape', 5)
    click('#redo'); canvas_count('shape', 6)
    check('FLOW: placement directly on the canvas and undo/redo')
    page.keyboard.press('Escape')
    click('[data-tool="connect"]')
    q('#canvas [data-kind="shape"]').first.click()
    expect(q('#status')).to_contain_text('Оберіть блок призначення')
    q('#canvas [data-kind="shape"]').nth(1).click()
    canvas_count('connector', 5)
    expect(q('[data-tool="select"]')).to_have_class('active')
    check('FLOW: two-click connector guidance and one-shot tool')
    expect(q('#canvas [data-edge-handle="start"]')).to_have_count(1)
    expect(q('#canvas [data-edge-handle="end"]')).to_have_count(1)
    click('#canvasMenuButton')
    click('#canvasMenu [data-action="route-straight"]')
    expect(q('#canvas [data-edge-handle="start"]')).to_have_count(1)
    click('#undo'); click('#redo')
    check('FLOW: selected connector attachment handles and route switching')
    # Reviewed text import creates three actual sheets and fact-backed views.
    category('Створення')
    reveal('#parser-text').fill('A -> B | works\n2026-12-01: Review event\n50.25,26.5')
    click('#parser-scan')
    expect(q('#parser-review input[type=checkbox]')).to_have_count(3)
    click('#parser-all'); click('#parser-apply')
    expect(q('#tabs button.active')).to_have_attribute('data-module','LINK')
    expect(q('#tabs button')).to_have_count(4)
    canvas_count('shape', 2)
    canvas_count('connector', 1)
    check('LINK/TIME/GEO: reviewed parser creates three editable sheets')
    category('Дані модуля')
    click('#link-stats')
    expect(q('#link-result')).to_contain_text('Компоненти')
    check('LINK: graph statistics')
    q('#tabs button[data-module=GEO]').get_by_text('Імпорт', exact=False).click()
    expect(q('#geo-map-state')).to_have_text('Оглядова карта · працює офлайн')
    expect(q('#canvas g[aria-label*="Natural Earth"]')).to_have_count(1)
    expect(q('[data-tool="rect"]')).not_to_be_visible()
    click('#workspacePanels')
    expect(q('#geo-map-state')).not_to_be_visible()
    click('#geoQuickMap')
    expect(q('#geo-overview')).to_be_focused()
    click('#geo-grid')
    expect(q('#canvas g[aria-label*="Natural Earth"]')).to_have_count(0)
    click('#geo-overview')
    click('#geoQuickPin')
    q('#canvas').click(position={'x': 125, 'y': 125})
    canvas_count('geo', 2)
    click('#undo')
    click('[data-geo-tool="line"]')
    q('#canvas').click(position={'x': 130, 'y': 180})
    q('#canvas').click(position={'x': 220, 'y': 230})
    click('#geoFinish')
    canvas_count('geo', 2)
    expect(q('#canvas [data-geo-vertex]')).to_have_count(2)
    click('#undo')
    canvas_count('geo', 1)
    check('GEO: direct map drawing and undo')
    reveal('#geo-add')
    q('#geo-name').fill('Smoke point'); q('#geo-coords').fill('50.30,26.60'); click('#geo-add')
    expect(q('#geo-result')).to_contain_text('Додано: 1')
    canvas_count('geo', 2)
    reveal('#map-file').set_input_files({
        'name': 'local.png',
        'mimeType': 'image/png',
        'buffer': base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII='),
    })
    q('#map-nw').fill('51, 26'); q('#map-se').fill('50, 27'); q('#map-credit').fill('Локальний тест')
    click('#map-apply')
    expect(q('#geo-map-state')).to_have_text('Власна PNG-підкладка')
    expect(q('#canvas image')).to_have_count(1)
    click('#geo-overview')
    expect(q('#canvas g[aria-label*="Natural Earth"]')).to_have_count(1)
    check('GEO: coordinate entry and local PNG with selectable basemap')
    q('#tabs button[data-module=TIME]').get_by_text('Імпорт', exact=False).click()
    click('#timeQuickAdd'); q('[data-event=label]').fill('Unknown event'); q('[data-event=kind]').select_option('unknown'); click('[data-event=save]')
    expect(q('#canvas svg')).to_contain_text('Unknown event')
    click('#timeQuickView'); expect(q('#timeQuickView')).to_have_text('Хронологічні картки')
    expect(q('#canvas svg')).to_contain_text('Тематичні смуги')
    click('#timeQuickView'); expect(q('#timeQuickView')).to_have_text('Шкала часу')
    click('#timeQuickView'); expect(q('#timeQuickView')).to_have_text('Тематичні смуги')
    click('#timeQuickView'); click('#timeQuickView')
    check('TIME: quick event dialog and view switching')
    click('#addSheet'); click('[data-pick-module="STRUCTURE"]')
    expect(q('.workspace')).to_have_class(re.compile(r'hide-left'))
    expect(q('#emptyCanvasTitle')).to_have_text('Хто на чолі ієрархії?')
    expect(q('#ts-relate')).not_to_be_visible()
    expect(q('#if-choose')).not_to_be_visible()
    expect(q('.panel.right')).not_to_be_visible()
    q('#canvas').click(button='right', position={'x': 420, 'y': 185})
    expect(q('#canvasMenu')).to_be_visible()
    click('#canvasMenu [data-action="add-block"]')
    q('#canvasLabel').fill('Керівник'); q('#canvasLabel').press('Enter')
    parent = q('#canvas [data-kind="shape"]').filter(has_text='Керівник')
    expect(parent).to_have_count(1)
    parent.click(button='right')
    click('#canvasMenu [data-action="subordinate"]')
    q('#canvasLabel').fill('Відділ'); q('#canvasLabel').press('Enter')
    expect(q('#canvas svg')).to_contain_text('Пряме підпорядкування')
    canvas_count('shape', 2); canvas_count('connector', 1)
    expect(q('#ts-type')).not_to_be_visible()
    check('STRUCTURE: right-click drawing creates a real hierarchy without opening forms')
    # Pointer-driven resizing is undoable and changing the caption doesn't change the geometry.
    parent.click()
    handle=q('#resizeShape')
    expect(handle).to_be_visible()
    width_before=parent.locator('rect').first.get_attribute('width')
    bounds=handle.bounding_box()
    x,y=bounds['x']+bounds['width']/2,bounds['y']+bounds['height']/2
    page.mouse.move(x,y); page.mouse.down(); page.mouse.move(x+52,y+26,steps=5); page.mouse.up()
    assert float(parent.locator('rect').first.get_attribute('width'))>float(width_before)
    click('#undo')
    expect(parent.locator('rect').first).to_have_attribute('width',width_before)
    bounds=parent.bounding_box()
    page.mouse.dblclick(bounds['x']+bounds['width']/2,bounds['y']+bounds['height']/2)
    expect(q('.object-card-dialog[open]')).to_be_visible()
    q('.object-card-dialog[open] [data-card=label]').fill('Керівництво'); click('.object-card-dialog[open] [data-card=save]')
    parent=q('#canvas [data-kind="shape"]').filter(has_text='Керівництво')
    expect(parent).to_have_count(1)
    check('STRUCTURE: resize handle, undo, and double-click object card')
    # The canvas menu provides a keyboard route to advanced tools. Locked objects offer no edits.
    q('#canvas').focus()
    page.keyboard.press('Shift+F10')
    expect(q('#canvasMenu')).to_be_visible()
    expect(q('#canvasMenu [data-action="rename"]')).to_be_focused()
    page.keyboard.press('Escape')
    expect(q('#canvasMenu')).not_to_be_visible()
    q('#canvas').click(button='right',position={'x': 100, 'y': 550})
    click('#canvasMenu [data-action="layers"]')
    reveal('#layers .layer button[aria-label^="Заблокувати шар"]').click()
    click('#workspacePanels')
    parent.click(button='right')
    expect(q('#canvasMenu [data-action="rename"]')).to_be_disabled()
    expect(q('#canvasMenu [data-action="delete"]')).to_be_disabled()
    page.keyboard.press('Escape')
    expect(parent).to_have_count(1)
    check('workspace: keyboard menu and locked layers respected')
    # Change the active tool then switch sheet; clicking must not create a node.
    click('[data-tool="rect"]'); q('#tabs button').first.click()
    expect(q('[data-tool="select"]')).to_have_class('active')
    check('workspace: tool reset after sheet change')
    sheet('PLAN')
    expect(q('[data-tool="rect"]')).not_to_be_visible()
    click('[data-plan-tool="wall"]'); q('#canvas').click(position={'x':150,'y':150}); q('#canvas').click(position={'x':350,'y':150}); canvas_count('planMark',1)
    click('#undo'); canvas_count('planMark',0)
    check('PLAN: dedicated toolbar and direct wall drawing')
    reveal('#fp-points').fill('0,0\n100,0'); q('#fp-meters').fill('5'); click('#fp-scale')
    expect(q('#fp-result')).to_contain_text('Масштаб:')
    q('#fp-mark').select_option('dimension'); q('#fp-name').fill('Wall width'); click('#fp-addmark')
    canvas_count('planMark',1)
    click('#fp-measure'); expect(q('#fp-result')).to_contain_text('5')
    reveal('#media-angle').fill('0,0;1,0;1,1'); click('#media-measure'); expect(q('#media-result')).to_contain_text('90.00')
    check('PLAN: calibration, dimension, angle')
    sheet('INFO')
    click('#workspacePanels')
    click('#infoQuickChart')
    expect(q('.chart-picker button[data-chart-type]:visible')).to_have_count(6)
    previews = q('.chart-picker button[data-chart-type]:visible img').evaluate_all('(images)=>images.map(i=>i.src)')
    assert len(set(previews)) == 6
    click('[data-chart-type="line"]')
    expect(q('#if-purpose')).to_contain_text('зміну за часом')
    q('#if-rows input[aria-label="Назва рядка"]').first.fill('Перший місяць')
    q('#if-rows input[aria-label="Значення рядка"]').first.fill('22')
    q('#if-rows input[aria-label="Назва рядка"]').nth(1).fill('Другий місяць')
    q('#if-rows input[aria-label="Значення рядка"]').nth(1).fill('31')
    q('#if-label').fill('Smoke chart'); click('#if-add'); canvas_count('visual',1)
    expect(q('#canvas [data-kind="visual"] polyline')).to_have_count(1)
    reveal('#cmp-source').select_option(index=0); q('#cmp-label').fill('Live view'); click('#cmp-add'); canvas_count('component',1)
    check('INFO: chart and live component')
    sheet('FREE')
    click('#if-choose'); click('[data-chart-type="bezier"]')
    q('#if-label').fill('Smoke curve'); q('#if-points').fill('0,0\n0,1\n1,0\n1,1')
    click('#if-add'); canvas_count('visual',1)
    check('FREE: editable curve')
    # Search and switch back to a fact-backed element.
    page.keyboard.press('Control+f'); q('.atlas-search input').fill('Review event')
    q('.atlas-search-results button').first.click()
    expect(q('#tabs button.active')).to_have_attribute('data-module','TIME')
    check('workspace: global search and cross-sheet navigation')
    # No export preview can contaminate the canvas through duplicate SVG IDs.
    category('Створення'); reveal('#wiz-module').select_option('FLOW'); q('#wiz-source').select_option('template'); click('#wiz-preview')
    expect(q('#wiz-svg img')).to_have_count(1)
    expect(q('#wiz-svg img')).to_have_js_property('complete', True)
    assert q('#wiz-svg img').evaluate('(e)=>e.naturalWidth') > 0
    check('workspace: isolated wizard preview')
    # Exercise presentation in the real modal (no file dialog).
    click('.view-settings summary'); click('#workspaceMode'); click('.view-settings summary')
    category('Перевірка'); reveal('#rv-capture').click(); click('#rv-compare')
    expect(q('#rv-preview img')).to_have_count(2)
    expect(q('#rv-result')).to_contain_text('без змін 2')
    check('review: side-by-side snapshots use isolated SVG images')
    category('Експорт / показ'); reveal('#show-add').click(); click('#show-preview')
    expect(q('dialog[open] #show-count')).to_have_text('1 / 1')
    click('#show-close'); expect(q('dialog[open]')).to_have_count(0)
    check('presentation: modal step playback')
    # Export actual browser-generated SVG, verify contents, not only download.
    click('#outputMenu summary')
    with page.expect_download() as info:
        click('#export')
    svg = Path(info.value.path()).read_text(encoding='utf-8')
    assert '<svg' in svg and 'Review event' in svg and 'data-element=' not in svg
    check('export: actual SVG bytes')
    click('#addSheet')
    expect(q('.module-picker[open] [data-pick-module]')).to_have_count(8)
    click('[data-pick-module="GEO"]')
    expect(q('#tabs button.active')).to_contain_text('Карта')
    expect(q('#geo-map-state')).to_be_visible()
    expect(q('.panel.right')).not_to_be_visible()
    check('workspace: card picker opens a usable map directly')
    # Small camera changes keep the same hit targets. A sheet restores its last zoom.
    click('#addSheet'); click('[data-pick-module="FLOW"]')
    flow=q('#tabs button.active').inner_text()
    click('#emptyCanvasAction')
    expect(q('#emptyCanvas')).not_to_be_visible()
    q('#canvas').click(position={'x':145,'y':135})
    q('#canvasLabel').fill('Контроль масштабу'); q('#canvasLabel').press('Enter')
    assert q('#canvas').evaluate('''async canvas => {
      const svg=canvas.firstElementChild, prior=svg.getAttribute('viewBox');
      const r=canvas.getBoundingClientRect();
      canvas.dispatchEvent(new WheelEvent('wheel',{clientX:r.x+r.width/2,clientY:r.y+r.height/2,deltaY:-32,cancelable:true}));
      await new Promise(resolve=>requestAnimationFrame(resolve));
      return svg===canvas.firstElementChild && svg.getAttribute('viewBox')!==prior;
    }''')
    before=q('#zoom').inner_text()
    click('#zoomIn')
    expect(q('#zoom')).not_to_have_text(before)
    zoom=q('#zoom').inner_text()
    q('#tabs button').first.click(); q('#tabs button').get_by_text(flow,exact=True).click()
    expect(q('#zoom')).to_have_text(zoom)
    check('workspace: first block, fast camera updates and per-sheet zoom')
    click('#addSheet'); click('[data-pick-module="LINK"]')
    click('#emptyCanvasAction')
    q('#canvasLabel').fill('Леся'); q('#canvasLabel').press('Enter')
    click('#nodePlus')
    expect(q('#linkName')).to_be_focused()
    q('#linkCategory').select_option('Організація')
    q('#linkName').fill('Майстерня')
    q('#linkSuggestions button').first.click()
    click('#linkRelationSave')
    canvas_count('shape',2); canvas_count('connector',1)
    expect(q('#canvas')).to_contain_text('працює в')
    click('#undo'); canvas_count('shape',1); canvas_count('connector',0)
    click('#redo'); canvas_count('shape',2); canvas_count('connector',1)
    check('LINK: first card, connected company and single undo/redo')
    nodes=q('#canvas [data-card-view="detailed"]')
    nodes.first.click()
    q('#nodePlus').drag_to(nodes.last)
    expect(q('#linkRelationDialog')).to_be_visible()
    q('#linkRelationLabel').fill('підтримує')
    q('#linkRelationLabel').press('Enter')
    canvas_count('connector',2)
    if not q('.panel.right').is_visible():
        click('#workspaceProperties')
    click('.atlas-context-action')
    q('#linkRelationLabel').fill('співпрацює')
    click('#linkRelationSave')
    expect(q('#canvas')).to_contain_text('співпрацює')
    click('[data-detail="sources"]')
    q('.detail-body form input').fill('Протокол 15')
    click('.detail-body form button')
    expect(q('.detail-body').last).to_contain_text('Протокол 15')
    click('[data-detail="edges"]')
    q('.detail-body').last.locator('button').first.click()
    expect(q('.atlas-context-title')).to_have_text('Леся')
    click('#nodePlus')
    page.keyboard.press('Escape')
    canvas_count('shape',2)
    check('LINK: drag, edit, source and jump to endpoint')
    click('#addSheet'); click('[data-pick-module="PLAN"]')
    click('#emptyCanvasAction')
    canvas=q('#canvas')
    canvas.drag_to(canvas,source_position={'x':190,'y':160},target_position={'x':500,'y':350})
    expect(q('#canvasLabel')).to_be_focused()
    q('#canvasLabel').fill('Студія'); q('#canvasLabel').press('Enter')
    canvas_count('planMark',1)
    expect(q('#measureBadge')).to_contain_text('Масштаб')
    click('#undo'); canvas_count('planMark',1)
    click('#undo'); canvas_count('planMark',0)
    check('PLAN: drag a named room and undo')
    click('#addSheet'); click('[data-pick-module="TIME"]')
    canvas.dblclick(position={'x':145,'y':156})
    expect(q('[data-event=label]')).to_be_visible()
    click('[data-event=cancel]')
    click('#timeRange'); expect(q('#timeFrom')).to_be_focused()
    click('#timeFilterCancel')
    check('TIME: double click creation and period filter')
    click('#addSheet'); click('[data-pick-module="GEO"]')
    click('#geoOsm')
    expect(q('#osm-load')).to_be_visible()
    click('[data-geo-tool="line"]')
    canvas.click(position={'x':137,'y':138});canvas.click(position={'x':290,'y':253})
    click('#geoFinish')
    expect(q('#measureBadge')).to_contain_text('Точок 2')
    check('GEO: OSM controls and route measurement')
    return done


if __name__ == '__main__':
    with sync_playwright() as p:
        exe = os.environ.get('ATLAS_CHROMIUM')
        browser = p.chromium.launch(**({'executable_path': exe} if exe else {}), args=['--no-sandbox'])
        page = browser.new_page(viewport={'width':1440,'height':960}, accept_downloads=True)
        try:
            passed = smoke(page)
            print(f'{len(passed)} integration scenarios passed; no observed web requests or uncaught browser errors')
        finally:
            browser.close()
