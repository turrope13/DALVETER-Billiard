#!/usr/bin/env python3
"""Real browser acceptance of the read-only local achievements dialog."""
import argparse
import importlib.metadata
import json
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from recover_browser import PIN, verify_runtime
from smoke_browser import verify_dist
from font_webgl_smoke import Loopback

KEY="dalveter-billiard-v1"
TITLE="Прогресс и достижения"
BASE={"coins":777,"cue":"brass","felt":"club","ownedCues":["ash","brass"],"ownedFelts":["club"],
      "volume":.31,"shake":True,"haptic":False,"camera":"over","wins":12,"losses":2,"streak":1,"bestStreak":6,
      "lastDaily":"","lastChalk":0,"difficulty":"club","callPocket":False,"dailyBest":5}
LOW={**BASE,"coins":84,"cue":"ash","ownedCues":["ash"],"wins":0,"losses":0,"streak":0,"bestStreak":0,"dailyBest":0}
BROKEN={**LOW,"coins":91,"wins":1,"losses":0,"streak":0,"bestStreak":3}

def main():
    if not __debug__:raise RuntimeError("Run without -O")
    expect.set_options(timeout=30000)
    p=argparse.ArgumentParser(description=__doc__)
    for key in ["dist","runtime","output"]:p.add_argument("--"+key,required=True,type=Path)
    for key in ["manifest-version","manifest-sha256","worker-sha256"]:p.add_argument("--"+key,required=True)
    p.add_argument("--entry-only",action="store_true",help="Stop on absence of required entry for RED baseline")
    a=p.parse_args()
    pin=json.loads(PIN.read_text());verify_runtime(a.runtime,pin["runtime"])
    assert importlib.metadata.version("playwright")==pin["playwright_version"]
    files=verify_dist(a.dist,a.manifest_version,a.manifest_sha256,a.worker_sha256)
    service=Loopback(files);steps=[];errors=[];external=[];geometry=[]
    a.output.mkdir(exist_ok=False,parents=True)
    report={"build_version":a.manifest_version,"manifest_sha256":a.manifest_sha256,"worker_sha256":a.worker_sha256,
            "browser":pin["browser_version"],"binary_sha256":pin["runtime"]["chromium-headless-shell"]["sha256"],
            "steps":steps,"geometry":geometry,"errors":errors,"external":external,"status":"IN_PROGRESS"}
    def save():(a.output/"results.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    def mark(s):steps.append(s);save();print("PASS",s,flush=True)
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(a.runtime/"chromium-headless-shell"),args=[
                "--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]) as browser:
            assert browser.version==pin["browser_version"]
            with browser.new_context(viewport={"width":320,"height":568},locale="ru-RU",reduced_motion="reduce",
                                     service_workers="block",has_touch=True,accept_downloads=True) as ctx:
                ctx.set_default_timeout(120000)
                def route(r):
                    if r.request.url.startswith(service.origin+"/"):r.continue_()
                    else:external.append("external");r.abort()
                ctx.route("**/*",route)
                ctx.add_init_script("""(() => {
                  const key='dalveter-billiard-v1', orig=Storage.prototype.setItem;
                  if(!localStorage.getItem(key))orig.call(localStorage,key,JSON.stringify(BASE_DATA));
                  window.qaWrites=0;window.qaFail=false;
                  Storage.prototype.setItem=function(k,v){if(this===localStorage&&k===key){qaWrites++;if(qaFail)throw new DOMException('synthetic','QuotaExceededError');}return orig.call(this,k,v);};
                })()""".replace("BASE_DATA",json.dumps(BASE)))
                page=ctx.new_page()
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" or "WebGL: INVALID_" in m.text or "GL_INVALID_" in m.text else None)
                page.goto(service.origin+"/",wait_until="domcontentloaded")
                page.wait_for_function("window.__frames>2",timeout=90000)
                def btn(name):return page.get_by_role("button",name=name,exact=True)
                def opening():return page.get_by_role("button",name=TITLE,exact=True)
                def dialog():return page.get_by_role("dialog",name=TITLE,exact=True)
                def body():return page.get_by_role("region",name="Статистика и достижения",exact=True)
                def tab_open():
                    e=opening();e.focus();assert e.evaluate("e=>document.activeElement===e");page.keyboard.press("Enter")
                    expect(dialog()).to_be_visible();assert dialog().evaluate("e=>e.matches(':modal')")
                    expect(dialog().get_by_role("button",name="Закрыть",exact=True)).to_be_focused()
                def tap_open():
                    opening().tap();expect(dialog()).to_be_visible();assert dialog().evaluate("e=>e.matches(':modal')")
                    expect(dialog().get_by_role("button",name="Закрыть",exact=True)).to_be_focused()
                def close():
                    page.keyboard.press("Escape");expect(dialog()).to_have_count(0);expect(opening()).to_be_focused()
                    expect(opening()).to_have_attribute("aria-expanded","false")
                def metric(label,value):
                    # Read actual semantic <dt>/<dd> pairs, not visual text from unrelated medals.
                    assert dialog().locator("dl").evaluate("(e,k)=>[...e.querySelectorAll('dt')].find(t=>t.textContent.trim()===k)?.nextElementSibling?.textContent?.trim()",label)==value
                def badge(id):return dialog().locator(f'[data-achievement-id="{id}"]')
                def raw():return json.loads(page.evaluate("(k)=>localStorage.getItem(k)",KEY))
                def writes():return page.evaluate("qaWrites")
                def select(data):
                    payload=json.dumps({"format":"dalveter-billiard-profile","version":1,"profile":data}).encode()
                    page.locator("input[type=file]").set_input_files({"name":"profile.json","mimeType":"application/json","buffer":payload})
                def show_transfer():
                    e=btn("Перенос профиля")
                    if e.get_attribute("aria-expanded")=="false":e.click()
                    expect(btn("Скачать профиль")).to_be_visible()
                def actual_download():
                    with page.expect_download() as e:btn("Скачать профиль").click()
                    d=e.value;assert d.failure() is None
                    return json.loads(d.path().read_bytes())["profile"]
                # Before implementing the new feature, a production baseline must fail here.
                expect(opening()).to_be_visible(timeout=5000)
                if a.entry_only:mark("profile progression entry present");report["status"]="PASS";return
                tap_open()
                metric("Записанные исходы","14");metric("Победы","12");metric("Поражения","2");metric("Доля побед","85,7%")
                metric("Текущая серия","1");metric("Лучшая серия","6");metric("Рекорд стола дня","5 уд.")
                expect(dialog().get_by_text("8 из 13 достигнуто",exact=True)).to_be_visible()
                expect(badge("recorded-wins-10").get_by_text("Достигнуто",exact=True)).to_be_visible()
                expect(badge("recorded-wins-50").get_by_text("В процессе",exact=True)).to_be_visible()
                assert badge("recorded-wins-10").get_by_role("progressbar").evaluate("e=>e.value===10 && e.max===10")
                assert badge("recorded-wins-50").get_by_role("progressbar").evaluate("e=>e.value===12 && e.max===50")
                page.screenshot(path=str(a.output/"progress-summary-320.png"),timeout=90000)
                expect(dialog().locator("li[data-achievement-id]")).to_have_count(13)
                assert writes()==0 and raw()==BASE
                mark("real profile seed renders accurate summary and 13 cosmetic milestones without storage writes")
                close();tab_open()
                # Focus moves to the labelled scrolling region, modal stays native: keyboard can scroll all items.
                page.keyboard.press("Tab");expect(body()).to_be_focused()
                page.keyboard.press("End")
                page.wait_for_function("e=>e.scrollTop>0",arg=body().element_handle())
                expect(badge("full-felt-collection")).to_be_visible()
                assert badge("full-felt-collection").evaluate("e=>{const r=e.getBoundingClientRect(),b=e.closest('[role=region]').getBoundingClientRect();return r.bottom<=b.bottom+2 && r.top>=b.top-2;}")
                close()
                mark("keyboard native modal focus, scrolling to last badge, Escape and opener focus return")
                for width,height,scale in [(320,568,100),(320,568,200),(568,320,100),(568,320,200)]:
                    page.set_viewport_size({"width":width,"height":height})
                    page.add_style_tag(content=f"html{{font-size:{scale}% !important}}")
                    tab_open()
                    handle=dialog().element_handle()
                    result=dialog().evaluate("""d=>{
                        const b=d.querySelector('[role=region]'),close=d.querySelector('button'),heading=d.querySelector('h2'),r=d.getBoundingClientRect(),c=close.getBoundingClientRect(),s=b.getBoundingClientRect(),h=heading.getBoundingClientRect();
                        const hit=document.elementFromPoint(c.x+c.width/2,c.y+c.height/2);
                        return {dialog:{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom},
                                close:{x:c.x,y:c.y,w:c.width,h:c.height,right:c.right,bottom:c.bottom,hit:close.contains(hit)},
                                heading:{w:h.width,h:h.height,line:parseFloat(getComputedStyle(heading).lineHeight),scrollWidth:heading.scrollWidth,clientWidth:heading.clientWidth},
                                body:{w:s.width,h:s.height,scroll:b.scrollHeight,client:b.clientHeight,scrollWidth:b.scrollWidth,clientWidth:b.clientWidth}};
                    }""")
                    d,c,s,h=result["dialog"],result["close"],result["body"],result["heading"]
                    assert h["h"]<=h["line"]*2+1 and h["scrollWidth"]<=h["clientWidth"]+1,result
                    assert d["x"]>=0 and d["y"]>=0 and d["right"]<=width+.5 and d["bottom"]<=height+.5,result
                    assert c["w"]>=44 and c["h"]>=44 and c["hit"] and c["x"]>=0 and c["right"]<=width,result
                    assert s["h"]>=44 and s["scroll"]>s["client"] and s["scrollWidth"]<=s["clientWidth"]+1,result
                    body().evaluate("e=>e.scrollTop=e.scrollHeight")
                    assert badge("full-felt-collection").evaluate("e=>{const a=e.getBoundingClientRect(),b=e.closest('[role=region]').getBoundingClientRect();return a.bottom<=b.bottom+2 && a.bottom>b.top;}")
                    result.update(width=width,height=height,text_scale=scale)
                    geometry.append(result);save()
                    page.screenshot(path=str(a.output/f"progress-{width}x{height}-text{scale}.png"),timeout=90000)
                    dialog().get_by_role("button",name="Закрыть",exact=True).tap()
                    expect(dialog()).to_have_count(0);expect(opening()).to_be_focused()
                    assert writes()==0 and raw()==BASE
                mark("320×568 and 568×320 at text100/200: bounded modal, scroll, no clipping, real tap close and focus return")
                page.set_viewport_size({"width":320,"height":568});page.add_style_tag(content="html{font-size:100% !important}")
                cdp=ctx.new_cdp_session(page);cdp.send("Emulation.setPageScaleFactor",{"pageScaleFactor":2})
                zoom=page.evaluate("()=>({scale:visualViewport.scale,width:visualViewport.width})")
                assert abs(zoom["scale"]-2)<.01 and abs(zoom["width"]-160)<1
                tab_open();close();cdp.send("Emulation.setPageScaleFactor",{"pageScaleFactor":1});cdp.detach()
                report["visual_zoom"]=zoom;mark("native visual zoom2x: trusted keyboard open/Escape and focus return")
                show_transfer();select(LOW);expect(btn("Заменить профиль")).to_be_visible()
                tab_open();metric("Победы","12");close()
                assert raw()==BASE and writes()==0
                btn("Заменить профиль").click()
                expect(page.get_by_text("Профиль заменён и сохранён.")).to_be_visible()
                assert raw()==LOW and writes()==1 and actual_download()==LOW
                tab_open();metric("Записанные исходы","0");metric("Доля побед","Пока нет результатов");metric("Рекорд стола дня","Нет рекорда")
                expect(dialog().get_by_text("0 из 13 достигнуто",exact=True)).to_be_visible();close()
                mark("profile preview remains unchanged by read-only drawer; real import/downloading v1 resets derived data without extra writes")
                select(BROKEN);expect(btn("Заменить профиль")).to_be_visible();btn("Заменить профиль").click()
                expect(page.get_by_text("Профиль заменён и сохранён.")).to_be_visible()
                assert writes()==2 and raw()==BROKEN
                tab_open();metric("Лучшая серия","Нет данных");expect(badge("best-streak-3").get_by_text("Недостаточно данных",exact=True)).to_be_visible()
                expect(badge("recorded-win-1").get_by_text("Достигнуто",exact=True)).to_be_visible()
                assert badge("best-streak-3").get_by_role("progressbar").count()==0;close()
                mark("validly encoded but impossible imported streak is displayed as unavailable; independent win fact survives")
                page.evaluate("window.qaFail=true");btn("Мел · 40 очков").click()
                assert writes()==3 and raw()==BROKEN
                tab_open()
                expect(dialog().get_by_text("Прогресс этой сессии пока не сохранён.",exact=True)).to_be_visible();close()
                unsaved=actual_download()
                assert unsaved=={**BROKEN,"coins":BROKEN["coins"]+40,"lastChalk":unsaved["lastChalk"]}
                assert unsaved["lastChalk"]>0 and writes()==3 and raw()==BROKEN
                mark("failed normal save is disclosed in drawer, opening/closing causes no additional write")
                tab_open()
                page.evaluate("""() => {
                  const c=document.querySelector('canvas'),gl=c.getContext('webgl2'),ext=gl.getExtension('WEBGL_lose_context');
                  if(!ext)throw Error('missing loss extension');window.qaExt=ext;window.qaGl=gl;window.qaEvents=[];
                  c.addEventListener('webglcontextlost',e=>qaEvents.push([e.type,e.isTrusted,e.defaultPrevented]));
                  c.addEventListener('webglcontextrestored',e=>qaEvents.push([e.type,e.isTrusted]));
                  ext.loseContext();
                }""")
                page.wait_for_function("qaGl.isContextLost() && !document.querySelector('dialog:modal')",timeout=90000)
                expect(page.get_by_text("Партия на паузе",exact=True)).to_be_visible()
                page.evaluate("qaExt.restoreContext()");page.wait_for_function("!qaGl.isContextLost()",timeout=90000)
                btn("Продолжить партию").tap()
                page.wait_for_function("!document.querySelector('[inert]') && window.__frames>2",timeout=90000)
                assert page.evaluate("qaEvents")==[["webglcontextlost",True,True],["webglcontextrestored",True]]
                assert page.evaluate("qaGl.getError()")==0 and writes()==3 and raw()==BROKEN
                tab_open();expect(dialog().get_by_text("Прогресс этой сессии пока не сохранён.",exact=True)).to_be_visible();close()
                mark("real native graphics loss closes drawer, recovery remains accessible, read-only progress preserved")
                btn("Тренировка").tap();expect(btn("Меню")).to_be_visible()
                expect(opening()).to_have_count(0);expect(dialog()).to_have_count(0)
                btn("Меню").tap();expect(opening()).to_be_visible();assert writes()==3 and raw()==BROKEN
                mark("old gameplay and Menu actions work; progression controls are menu-only")
                assert not errors and not external,(errors,external)
                mark("no observed external requests or unexpected page/GL errors")
        report["status"]="PASS"
    except Exception as e:
        report["status"]="FAIL";report["failure"]=str(e).splitlines()[0];raise
    finally:
        service.stop();save()

if __name__=="__main__":main()
