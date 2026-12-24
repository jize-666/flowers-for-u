"""Offline browser checks for the lightweight UI only, never the Three.js renderer.

Run: python tests/browser_lightweight.py
Requires Playwright and a Chromium browser; set CHROMIUM_PATH when needed.
"""
from pathlib import Path
import re, base64, json, mimetypes, os, shutil
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs'/'previews'; OUT.mkdir(exist_ok=True)

def data_file(path):
    path=ROOT/path.lstrip('/')
    return 'data:'+ (mimetypes.guess_type(path)[0] or 'application/octet-stream')+';base64,'+base64.b64encode(path.read_bytes()).decode()

cache={}
def module_url(path):
    path=path.resolve()
    if path in cache:return cache[path]
    code=path.read_text()
    code=re.sub(r'from\s+["\'](\./[^"\']+)["\']',lambda m:'from "'+module_url(path.parent/m.group(1))+'"',code)
    code=code.replace('new URLSearchParams(location.search).has("debug")','true')
    code=code.replace('/static/audio/night-garden.mp3',data_file('/static/audio/night-garden.mp3'))
    result='data:text/javascript;base64,'+base64.b64encode(code.encode()).decode()
    cache[path]=result
    return result

html=(ROOT/'templates/index.html').read_text()
css=(ROOT/'static/css/style.css').read_text()
css=re.sub(r'url\("(/static/[^\"]+)"\)',lambda m:'url("'+data_file(m.group(1))+'")',css)
html=html.replace('<link rel="stylesheet" href="/static/css/style.css">','<style>'+css+'</style>')
html=re.sub(r'<link rel="icon"[^>]+>','',html)
html=re.sub(r'<script[^>]*>.*?</script>','',html,flags=re.S)
html=html.replace('/static/icons/sprite.svg#','#')
sprite=(ROOT/'static/icons/sprite.svg').read_text().replace('<svg xmlns="http://www.w3.org/2000/svg">','<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">')
html=html.replace('<body class="loading">','<body class="loading">'+sprite)
for image in ['garden-desktop.webp','garden-mobile.webp']:
    html=html.replace('/static/textures/'+image,data_file('/static/textures/'+image))
positions=json.loads((ROOT/'static/models/fallback-positions.json').read_text())
url=module_url(ROOT/'static/js/fallback.js')


def init(page):
    page.goto('about:blank')
    page.set_content(html)
    page.evaluate('data => { window.fetch = async (url) => { if(String(url).endsWith("fallback-positions.json")) return new Response(JSON.stringify(data),{status:200,headers:{"content-type":"application/json"}}); throw new Error("Unexpected fetch: "+url); }; window.__audioPlayCalls=0; const original=HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play=function(){window.__audioPlayCalls++;return original.call(this);}; }',positions)
    page.evaluate('async url => { const app = await import(url); await app.start({reason:"Local in-memory fallback test; WebGL/GSAP not tested here"}); document.querySelector("#loading-screen").hidden=true; }',url)
    page.wait_for_timeout(2400)

def wait_for(page,state):page.wait_for_function('state=>document.querySelector("#letter-dialog").dataset.state===state',arg=state)
def words(page):return page.locator('#letter-full').text_content()
def written(page):return page.locator('.letter-sheet').first.evaluate('(el)=>el.classList.contains("is-written")')

results=[]
with sync_playwright() as p:
    executable = os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
    browser=p.chromium.launch(executable_path=executable,headless=True)
    page=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    init(page)
    assert not page.locator('#letter-dialog').evaluate('(el)=>el.open')
    assert page.evaluate('window.__audioPlayCalls')==0
    results.append('Letter stays closed at startup; audio never autoplays.')
    page.screenshot(path=str(OUT/'desktop-lightweight.png'))
    page.mouse.click(100,350)
    assert not page.locator('#letter-dialog').evaluate('(el)=>el.open')
    results.append('Background click does not open a letter.')
    page.locator('.fallback-hotspot').first.click()
    wait_for(page,'open')
    assert not written(page) and page.locator('#letter-action').inner_text()=='Show it all'
    results.append('Designated flower opens a letter; words start only after the paper has unfolded.')
    page.locator('#letter-action').click()
    page.wait_for_function('document.querySelector("#letter-action").textContent==="Put it back"')
    assert written(page)
    results.append('Show it all completes the letter, then the same button puts it back.')
    page.wait_for_timeout(1300)
    page.screenshot(path=str(OUT/'letter-desktop.png'))
    first=words(page)
    page.keyboard.press('Escape');wait_for(page,'closed')
    assert not page.locator('#letter-dialog').evaluate('(el)=>el.open')
    assert page.evaluate('document.activeElement.className')=='fallback-hotspot'
    results.append('Escape closes the letter and returns focus to its flower.')
    letters=[]
    for i in [1,2,0]:
        page.locator('.fallback-hotspot').nth(i).click();page.wait_for_timeout(230)
        letters.append(words(page))
        page.keyboard.press('Escape');wait_for(page,'closed')
        assert not page.locator('#letter-dialog').evaluate('(el)=>el.open')
    results.append('All three triggers work; closing during entrance cancels cleanly.')
    assert len({first,*letters})==4 and letters[-1].endswith('Always yours.')
    results.append('Every flower gives its own letter; the centre one gives the last letter once all three are read.')
    page.locator('.fallback-hotspot').first.focus();page.keyboard.press('Enter');wait_for(page,'open')
    assert written(page)
    assert page.evaluate('window.__audioPlayCalls')==0
    page.keyboard.press('Escape');wait_for(page,'closed')
    results.append('Keyboard activation works without starting audio; a letter read before is there at once.')
    assert not errors,errors
    mobile=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
    mobile_errors=[];mobile.on('pageerror',lambda error:mobile_errors.append(str(error)))
    init(mobile)
    mobile.screenshot(path=str(OUT/'mobile-lightweight.png'))
    mobile.locator('.fallback-hotspot').first.tap();wait_for(mobile,'open')
    mobile.locator('#letter-action').tap()
    mobile.wait_for_function('document.querySelector("#letter-action").textContent==="Put it back"')
    box=mobile.locator('.letter-stage').bounding_box()
    assert box['x']>=0 and box['x']+box['width']<=390 and box['y']>=0 and box['y']+box['height']<=844,box
    mobile.wait_for_timeout(1300)
    mobile.screenshot(path=str(OUT/'letter-mobile.png'))
    mobile.locator('#close-letter').tap();wait_for(mobile,'closed')
    assert not mobile.locator('#letter-dialog').evaluate('(el)=>el.open')
    assert not mobile_errors,mobile_errors
    results.append('390 x 844 touch viewport: flower tap, whole letter in view, show it all and close work.')
    reduced=browser.new_page(viewport={'width':1366,'height':768},reduced_motion='reduce')
    init(reduced)
    reduced.locator('.fallback-hotspot').first.click();wait_for(reduced,'open')
    assert written(reduced) and not reduced.locator('.letter-folds').count()
    results.append('Reduced-motion preference shows the whole letter at once, without folds or writing.')
    browser.close()
print(json.dumps({'mode':'local in-memory lightweight UI (not live Three.js/GSAP)','results':results,'page_errors':errors+mobile_errors},indent=2))
(ROOT/'docs'/'ui-test-results.json').write_text(json.dumps({'mode':'local in-memory lightweight UI (not live Three.js/GSAP)','results':results,'page_errors':errors+mobile_errors},indent=2))
