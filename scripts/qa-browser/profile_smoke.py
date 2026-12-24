#!/usr/bin/env python3
"""Profile transfer acceptance on a verified build and a fresh synthetic browser profile."""
import argparse
import importlib.metadata
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from recover_browser import PIN, verify_runtime
from smoke_browser import verify_dist
from font_webgl_smoke import Loopback

KEY = "dalveter-billiard-v1"
TITLE = "Перенос профиля"
OPEN = "Выбрать файл"
CONFIRM = "Заменить профиль"
CANCEL = "Отменить импорт"
EXPORT = "Скачать профиль"
BASE = {"coins":42,"cue":"ash","felt":"club","ownedCues":["ash"],"ownedFelts":["club"],
        "volume":.31,"shake":True,"haptic":False,"camera":"over","wins":4,"losses":2,"streak":1,"bestStreak":2,
        "lastDaily":"","lastChalk":0,"difficulty":"club","callPocket":False,"dailyBest":0}

def main():
    if not __debug__: raise RuntimeError("Run without -O")
    expect.set_options(timeout=30_000)
    p=argparse.ArgumentParser(description=__doc__)
    for key in ["dist","runtime","output"]:p.add_argument("--"+key,required=True,type=Path)
    p.add_argument("--manifest-version",required=True);p.add_argument("--manifest-sha256",required=True);p.add_argument("--worker-sha256",required=True)
    a=p.parse_args()
    pin=json.loads(PIN.read_text());verify_runtime(a.runtime,pin["runtime"])
    assert importlib.metadata.version("playwright")==pin["playwright_version"]
    files=verify_dist(a.dist,a.manifest_version,a.manifest_sha256,a.worker_sha256)
    service=Loopback(files);steps=[];external=[];errors=[]
    report={"build_version":a.manifest_version,"browser":pin["browser_version"],"steps":steps,"external":external,"errors":errors,
            "viewport_css":[320,568],"text_scale":"200% root font (not OS/browser zoom)","device":"desktop Chromium software WebGL"}
    a.output.mkdir(exist_ok=False,parents=True)
    def mark(s):steps.append(s);print("PASS",s,flush=True)
    def payload(coins=84,raw=False):
        data={**BASE,"coins":coins,"volume":0,"haptic":True,"cue":"brass","ownedCues":["ash","brass"]}
        return json.dumps(data if raw else {"format":"dalveter-billiard-profile","version":1,"profile":data},ensure_ascii=False).encode()
    try:
        with sync_playwright() as pw, pw.chromium.launch(executable_path=str(a.runtime/"chromium-headless-shell"),args=[
                "--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]) as browser:
            ctx=browser.new_context(viewport={"width":320,"height":568},locale="ru-RU",reduced_motion="reduce",
                                    accept_downloads=True,service_workers="block")
            ctx.set_default_timeout(120_000);ctx.set_default_navigation_timeout(120_000)
            ctx.route("**/*",lambda r:r.continue_() if r.request.url.startswith(service.origin+"/") else r.abort())
            ctx.on("request",lambda r:external.append(urlsplit(r.url).scheme) if r.url.startswith(("http:","https:","ws:","wss:")) and not r.url.startswith(service.origin+"/") else None)
            # Instrument only synthetic data: detect every attempt, pause selected File reads, simulate browser storage errors.
            ctx.add_init_script("""(() => {
              const key='dalveter-billiard-v1'; const w=window;
              const oldSet=Storage.prototype.setItem, oldGet=Storage.prototype.getItem, oldRead=File.prototype.arrayBuffer;
              if(!localStorage.getItem(key))oldSet.call(localStorage,key,JSON.stringify(BASE_PROFILE));
              w.qaWrites=0;w.qaReads=0;w.qaFail=false;
              if(sessionStorage.getItem('qaDenial')==='yes')Storage.prototype.getItem=function(k){
                if(this===localStorage&&k===key)throw new DOMException('synthetic','SecurityError');
                return oldGet.call(this,k);
              };
              Storage.prototype.setItem=function(k,v){if(this===localStorage&&k===key){w.qaWrites++;if(w.qaFail)throw new DOMException('synthetic','QuotaExceededError');}return oldSet.call(this,k,v);};
              File.prototype.arrayBuffer=function(){w.qaReads++;if(this.name==='delayed.json')return new Promise((ok,no)=>{w.qaRelease=()=>oldRead.call(this).then(ok,no);});return oldRead.call(this);};
            })()""".replace("BASE_PROFILE",json.dumps(BASE)))
            page=ctx.new_page();page.set_default_timeout(120_000)
            page.on("pageerror",lambda e: errors.append(str(e)))
            page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
            page.goto(service.origin+"/",wait_until="networkidle")
            def btn(label):return page.get_by_role("button",name=label,exact=True)
            def value():return json.loads(page.evaluate("(k)=>localStorage.getItem(k)",KEY))
            def writes():return page.evaluate("qaWrites")
            def read(name,data):
                page.locator("input[type=file]").set_input_files({"name":name,"mimeType":"application/json","buffer":data})
            def file(data):read("profile.json",data)
            def txt(s):expect(page.get_by_text(s,exact=False).first).to_be_visible()
            def download(tab=page):
                with tab.expect_download() as e:tab.get_by_role("button",name=EXPORT,exact=True).click()
                d=e.value;assert d.failure() is None and d.suggested_filename=="dalveter-billiard-profile.json"
                return json.loads(d.path().read_bytes())["profile"]
            expect(btn(TITLE)).to_be_visible(timeout=5000)
            btn(TITLE).evaluate("e => e.scrollIntoView({block:'center'})")
            print("Profile entry geometry",btn(TITLE).bounding_box(),flush=True)
            btn(TITLE).click()
            assert download()==BASE and writes()==0;mark("real browser download matches current in-memory profile")
            reads=page.evaluate("qaReads");file(b" "*(16*1024+1));txt("16 КиБ")
            assert reads==page.evaluate("qaReads") and writes()==0;mark("oversized file rejected without reading bytes")
            file(b"not-json");txt("Некорректный JSON");assert writes()==0;mark("malformed file shows localized error without writing")
            # Source-level duplicate hardening regression; every test enters through real profile input.
            for ambiguous in (
                payload().replace(b'"version": 1',b'"version": 1, "version": 1'),
                payload().replace(b'"coins": 84',b'"coins": 84, "\\u0063oins": 999'),
                payload(raw=True).replace(b'"coins": 84',b'"coins": 84, "coins": 999'),
            ):
                json.loads(ambiguous)  # real syntactically valid control, not malformed JSON
                assert ambiguous not in (payload(),payload(raw=True))
                file(ambiguous);txt("Некорректный JSON")
                expect(btn(CONFIRM)).to_have_count(0)
                expect(btn("Проверить старый формат")).to_have_count(0)
                assert writes()==0 and value()==BASE
            mark("duplicates across V1 envelope, escaped nested keys and legacy rejected without preview/write")
            good=payload().replace(b'"coins"',b'"\\u0063oins"')
            file(b"\r\n\t "+good+b"\n");expect(btn(CONFIRM)).to_be_visible();txt("84")
            assert writes()==0 and value()==BASE
            file(payload().replace(b'"coins": 84',b'"coins": 84, "coins": 999'))
            txt("Некорректный JSON");expect(btn(CONFIRM)).to_have_count(0)
            assert writes()==0 and value()==BASE
            mark("unchanged escaped/whitespace V1 preview works; duplicate replaces pending preview with localized error")
            file(payload());expect(btn(CONFIRM)).to_be_visible();txt("без объединения")
            txt("42");txt("84");txt("Латунь");assert writes()==0 and value()==BASE
            btn(CANCEL).click();expect(btn(CONFIRM)).to_have_count(0);assert writes()==0 and value()==BASE
            mark("preview then cancellation preserves exact previous profile")
            read("delayed.json",payload(998));page.wait_for_function("typeof window.qaRelease==='function'")
            file(payload(87));expect(btn(CONFIRM)).to_be_visible()
            page.evaluate("()=>qaRelease()");txt("87");assert page.get_by_text("998",exact=True).count()==0
            mark("late first read cannot replace a newer file preview")
            read("delayed.json",payload(998));txt("Чтение файла");btn(CANCEL).click()
            page.evaluate("()=>qaRelease()");expect(btn(CONFIRM)).to_have_count(0);assert writes()==0
            mark("cancel during read discards late completion")
            read("delayed.json",payload(998));txt("Чтение файла")
            with page.expect_file_chooser() as fc:btn(OPEN).click()
            fc.value.set_files([]);page.evaluate("()=>qaRelease()");expect(btn(CONFIRM)).to_have_count(0);assert writes()==0
            mark("opening a new picker then dismissing selection invalidates old read")
            read("delayed.json",payload(998));txt("Чтение файла");btn("Лавка").click()
            expect(btn(TITLE)).to_have_count(0);btn("Назад").click();btn(TITLE).click()
            page.evaluate("()=>qaRelease()");expect(btn(CONFIRM)).to_have_count(0);assert writes()==0
            mark("leaving menu and reopening rejects stale read")
            file(payload(raw=True));expect(btn(CONFIRM)).to_have_count(0)
            btn("Проверить старый формат").click();expect(btn(CONFIRM)).to_be_visible();assert writes()==0
            btn(CANCEL).click();mark("old format requires express validation and separate commit")
            file(payload());expect(btn(CONFIRM)).to_be_visible()
            page.add_style_tag(content="html{font-size:200% !important}")
            for el in [btn(CONFIRM),btn(CANCEL),btn(OPEN),btn(EXPORT)]:
                el.scroll_into_view_if_needed();box=el.bounding_box();assert box and box["x"]>=0 and box["x"]+box["width"]<=320.5 and box["height"]>=44
                assert el.evaluate("""e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}""")
            assert page.locator("#profile-transfer").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            btn(CONFIRM).scroll_into_view_if_needed();page.screenshot(path=str(a.output/"profile-confirm-320-text200.png"))
            mark("320 CSS-pixel viewport at 200% root font: actions fit, hit-tested, scrollable")
            page.add_style_tag(content="html{font-size:100% !important}")
            # Native Chromium page-scale change (distinct from CSS text enlargement).
            cdp=ctx.new_cdp_session(page)
            cdp.send("Emulation.setPageScaleFactor",{"pageScaleFactor":2})
            scale=page.evaluate("()=>({scale:visualViewport.scale,width:visualViewport.width})")
            assert abs(scale["scale"]-2)<.01 and abs(scale["width"]-160)<1,scale
            btn(CANCEL).focus();page.keyboard.press("Enter");expect(btn(CONFIRM)).to_have_count(0)
            assert writes()==0 and value()==BASE
            report["actual_visual_zoom"]=scale
            cdp.send("Emulation.setPageScaleFactor",{"pageScaleFactor":1});cdp.detach()
            file(payload());expect(btn(CONFIRM)).to_be_visible()
            mark("actual browser 2x visual zoom: focused Cancel responds to trusted Enter; no write")
            page.evaluate("window.qaFail=true");btn(CONFIRM).click();txt("Не удалось записать")
            assert writes()==1 and value()==BASE and download()==BASE;mark("failed confirm leaves previous memory and durable data intact")
            btn("Мел · 40 очков").click()
            assert writes()==2 and value()==BASE and download()["coins"]==82
            mark("actual JSON download includes memory-only progress after storage write fails")
            page.evaluate("window.qaFail=false");file(payload());expect(btn(CONFIRM)).to_be_visible()
            btn("Дневной сбор").click();before=writes();btn(CONFIRM).click();txt("Профиль изменился")
            assert writes()==before and value()["coins"]==232
            mark("changed profile during preview is not overwritten")
            # Real localStorage write observed across two clean tabs of the same synthetic context.
            file(payload());expect(btn(CONFIRM)).to_be_visible()
            other=ctx.new_page();other.goto(service.origin+"/");other.evaluate("(k)=>localStorage.setItem(k,JSON.stringify({...JSON.parse(localStorage.getItem(k)),coins:233}))",KEY);other.close()
            before=writes();btn(CONFIRM).click();txt("Профиль изменился")
            assert writes()==before and value()["coins"]==233;mark("other tab change invalidates pending confirmation")
            page.reload();btn(TITLE).click();file(payload());expect(btn(CONFIRM)).to_be_visible()
            # Explicitly foreground both real game tabs. Keyboard activates the same real controls
            # without relying on RAF-based pointer stability in two simultaneous software GL windows.
            def keyactivate(tab,name,role="button"):
                el=tab.get_by_role(role,name=name,exact=True);expect(el).to_be_enabled();el.focus()
                assert el.evaluate("e=>document.activeElement===e")
                tab.keyboard.press("Enter")
            def keydownload(tab):
                with tab.expect_download() as e:keyactivate(tab,EXPORT)
                d=e.value;assert d.failure() is None and d.suggested_filename=="dalveter-billiard-profile.json"
                return json.loads(d.path().read_bytes())["profile"]
            stale=ctx.new_page();stale.bring_to_front();stale.goto(service.origin+"/",wait_until="domcontentloaded")
            expect(stale.locator("header")).to_contain_text("233 очков")
            keyactivate(stale,TITLE)
            old_b=keydownload(stale);assert old_b["coins"]==233
            page.bring_to_front();assert writes()==0;keyactivate(page,CONFIRM);txt("Профиль заменён")
            assert writes()==1 and value()==json.loads(payload())["profile"] and download()==value()
            stale.bring_to_front()
            shake_switch=stale.get_by_role("switch",name="Тряска камеры",exact=True)
            expect(shake_switch).to_have_attribute("aria-checked",str(old_b["shake"]).lower())
            keyactivate(stale,"Тряска камеры",role="switch")
            expect(shake_switch).to_have_attribute("aria-checked",str(not old_b["shake"]).lower())
            expect(stale.get_by_role("status").filter(has_text="Сохранение здесь остановлено")).to_be_visible()
            assert stale.evaluate("qaWrites")==0 and value()==json.loads(payload())["profile"]
            assert keydownload(stale)=={**old_b,"shake":not old_b["shake"]}
            stale.close();page.bring_to_front()
            mark("two real open game tabs: stale settings edit does not overwrite confirmed import; unsaved old-tab profile exports")
            page.reload();btn(TITLE).click();assert download()==json.loads(payload())["profile"]
            mark("explicit confirmation writes once; actual download and reload match imported profile")
            btn("Тренировка").click();expect(btn("Меню")).to_be_visible();expect(btn(TITLE)).to_have_count(0);expect(btn(EXPORT)).to_have_count(0)
            mark("active gameplay has no profile controls")
            page.evaluate("sessionStorage.setItem('qaDenial','yes')");page.reload();btn(TITLE).click()
            file(payload());txt("Хранилище недоступно. Импорт невозможен")
            expect(btn(CONFIRM)).to_have_count(0);assert writes()==0
            before=download()["coins"];btn("Дневной сбор").click();assert download()["coins"]==before+150 and writes()==0
            mark("denied startup storage: import refused, real download includes session-only progress")
            page.evaluate("(k)=>{sessionStorage.removeItem('qaDenial');localStorage.setItem(k,JSON.stringify({...BASE_PROFILE,lastChalk:Date.now()+86400000}));}".replace("BASE_PROFILE",json.dumps(BASE)),KEY)
            page.reload();btn(TITLE).click();saved=value();unexpected_download=[]
            page.on("download",lambda d:unexpected_download.append(d.suggested_filename))
            btn(EXPORT).click();txt("Проверьте дату и время устройства")
            assert value()==saved and writes()==0 and not unexpected_download
            mark("future chalk timestamp after clock change: localized warning, no file and no timestamp rewrite")
            assert not external and not errors,(external,errors)
            mark("no observed external HTTP requests, console errors or page errors")
            report["status"]="PASS";ctx.close()
    except Exception:
        report["status"]="FAIL";raise
    finally:
        service.stop();(a.output/"results.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
if __name__=="__main__":main()
