#!/usr/bin/env python3
"""Profile UI generation cancellation across real WebGL context transitions."""
import argparse
import importlib.metadata
import json
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from recover_browser import PIN, verify_runtime
from smoke_browser import verify_dist
from font_webgl_smoke import Loopback

KEY="dalveter-billiard-v1"
TITLE="Перенос профиля"
OPEN="Выбрать файл"
CONFIRM="Заменить профиль"
CANCEL="Отменить импорт"
EXPORT="Скачать профиль"
BASE={"coins":42,"cue":"ash","felt":"club","ownedCues":["ash"],"ownedFelts":["club"],
      "volume":.31,"shake":True,"haptic":False,"camera":"over","wins":4,"losses":2,"streak":1,"bestStreak":2,
      "lastDaily":"","lastChalk":0,"difficulty":"club","callPocket":False,"dailyBest":0}

def main():
    if not __debug__: raise RuntimeError("Run without -O")
    expect.set_options(timeout=30000)
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ["dist","runtime","output"]:parser.add_argument("--"+key,required=True,type=Path)
    for key in ["manifest-version","manifest-sha256","worker-sha256"]:parser.add_argument("--"+key,required=True)
    a=parser.parse_args()
    pin=json.loads(PIN.read_text());verify_runtime(a.runtime,pin["runtime"])
    assert importlib.metadata.version("playwright")==pin["playwright_version"]
    files=verify_dist(a.dist,a.manifest_version,a.manifest_sha256,a.worker_sha256)
    service=Loopback(files);steps=[];errors=[];external=[]
    report={"build_version":a.manifest_version,"manifest_sha256":a.manifest_sha256,"worker_sha256":a.worker_sha256,
            "browser":pin["browser_version"],"binary_sha256":pin["runtime"]["chromium-headless-shell"]["sha256"],
            "steps":steps,"errors":errors,"external":external,"native_transitions":[],"status":"IN_PROGRESS"}
    a.output.mkdir(exist_ok=False,parents=True)
    def save():(a.output/"results.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    def mark(s):steps.append(s);save();print("PASS",s,flush=True)
    def data(coins=84,raw=False):
        profile={**BASE,"coins":coins,"volume":0,"haptic":True,"cue":"brass","ownedCues":["ash","brass"]}
        return json.dumps(profile if raw else {"format":"dalveter-billiard-profile","version":1,"profile":profile}).encode()
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(a.runtime/"chromium-headless-shell"),
             args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]) as browser:
            assert browser.version==pin["browser_version"]
            with browser.new_context(viewport={"width":390,"height":700},service_workers="block",reduced_motion="reduce",accept_downloads=True) as ctx:
                ctx.set_default_timeout(120000)
                def route(r):
                    if r.request.url.startswith(service.origin+"/"):r.continue_()
                    else:external.append("external");r.abort()
                ctx.route("**/*",route)
                ctx.add_init_script("""(() => {
                    const key='dalveter-billiard-v1', oldSet=Storage.prototype.setItem, oldRead=File.prototype.arrayBuffer;
                    if(!localStorage.getItem(key))oldSet.call(localStorage,key,JSON.stringify(BASE_PROFILE));
                    window.qaWrites=0;window.qaFail=false;
                    Storage.prototype.setItem=function(k,v){if(this===localStorage&&k===key){qaWrites++;if(qaFail)throw new DOMException('synthetic','QuotaExceededError');}return oldSet.call(this,k,v);};
                    window.qaRead=null;window.qaReadCount=0;
                    File.prototype.arrayBuffer=function(){qaReadCount++;if(this.name==='delayed.json')return new Promise((ok,no)=>{
                        window.qaRead=()=>oldRead.call(this).then(b=>{ok(b);return true;},no);});return oldRead.call(this);};
                })()""".replace("BASE_PROFILE",json.dumps(BASE)))
                page=ctx.new_page()
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" or "WebGL: INVALID_" in m.text or "GL_INVALID_" in m.text else None)
                page.goto(service.origin+"/",wait_until="domcontentloaded")
                page.wait_for_function("window.__frames>3",timeout=90000)
                page.evaluate("""() => {
                  const gl=document.querySelector('canvas').getContext('webgl2'), ext=gl.getExtension('WEBGL_lose_context');
                  if(!ext) throw Error('native loss extension unavailable');
                  const events=[],c=document.querySelector('canvas');
                  c.addEventListener('webglcontextlost',e=>events.push({type:e.type,trusted:e.isTrusted,prevented:e.defaultPrevented}));
                  c.addEventListener('webglcontextrestored',e=>events.push({type:e.type,trusted:e.isTrusted}));
                  window.qaGraphics={c,gl,ext,events};
                }""")
                def btn(name):return page.get_by_role("button",name=name,exact=True)
                def activate(name):
                    b=btn(name);expect(b).to_be_enabled();b.focus();assert b.evaluate("e=>e===document.activeElement");page.keyboard.press("Enter")
                def open_profile():
                    if btn(TITLE).get_attribute("aria-expanded")=="false":activate(TITLE)
                    expect(btn(EXPORT)).to_be_visible()
                def select(coins=84,raw=False,delayed=False):
                    page.locator("input[type=file]").set_input_files({"name":"delayed.json" if delayed else "profile.json",
                       "mimeType":"application/json","buffer":data(coins,raw)})
                def raw():return json.loads(page.evaluate("(k)=>localStorage.getItem(k)",KEY))
                def writes():return page.evaluate("qaWrites")
                def download():
                    with page.expect_download() as e:activate(EXPORT)
                    d=e.value;assert d.failure() is None and d.suggested_filename=="dalveter-billiard-profile.json"
                    return json.loads(d.path().read_bytes())["profile"]
                def pause():
                    page.evaluate("qaGraphics.ext.loseContext()")
                    page.wait_for_function("qaGraphics.gl.isContextLost() && document.querySelector('[inert]') !== null",timeout=90000)
                    expect(page.get_by_text("Партия на паузе",exact=True)).to_be_visible()
                def resume():
                    page.evaluate("qaGraphics.ext.restoreContext()")
                    page.wait_for_function("!qaGraphics.gl.isContextLost()",timeout=90000)
                    before=page.evaluate("window.__frames")
                    activate("Продолжить партию")
                    page.wait_for_function("(n)=>window.__frames>n && !document.querySelector('[inert]')",arg=before,timeout=90000)
                    events=page.evaluate("qaGraphics.events.splice(0)")
                    assert [e["type"] for e in events]==["webglcontextlost","webglcontextrestored"]
                    assert all(e["trusted"] for e in events) and events[0]["prevented"]
                    assert page.evaluate("qaGraphics.c===document.querySelector('canvas') && qaGraphics.gl.getError()===0")
                    report["native_transitions"].append(events);save()
                def no_pending():
                    open_profile()
                    # The count checks the actual mounted DOM; a stale hidden button is not permitted.
                    expect(page.locator("#profile-transfer").get_by_text(CONFIRM,exact=True)).to_have_count(0)
                    expect(page.locator("#profile-transfer").get_by_text("Чтение файла…",exact=True)).to_have_count(0)
                    expect(page.locator("#profile-transfer").get_by_text("Проверить старый формат",exact=True)).to_have_count(0)
                    assert raw()==BASE and writes()==0
                open_profile();assert download()==BASE and writes()==0
                select();expect(btn(CONFIRM)).to_be_visible();pause()
                assert writes()==0 and raw()==BASE
                resume();no_pending();mark("native context loss invalidates existing import preview on resume")
                select(raw=True);expect(btn("Проверить старый формат")).to_be_visible()
                pause();resume();no_pending();mark("legacy opt-in prompt is invalidated across context loss")
                select(coins=777,delayed=True);page.wait_for_function("typeof window.qaRead==='function'")
                expect(page.get_by_text("Чтение файла…",exact=True)).to_be_visible()
                pause();page.evaluate("qaRead()");page.evaluate("window.qaRead=null")
                resume();no_pending();mark("delayed file finishing during pause cannot create preview")
                select(coins=999,delayed=True);page.wait_for_function("typeof window.qaRead==='function'")
                pause();resume();no_pending()
                select(coins=84);expect(btn(CONFIRM)).to_be_visible()
                page.evaluate("qaRead()")
                page.evaluate("() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
                expect(page.get_by_text("84",exact=True)).to_be_visible()
                expect(page.get_by_text("999",exact=True)).to_have_count(0)
                assert writes()==0 and raw()==BASE
                activate(CANCEL);no_pending();mark("file from pre-loss generation cannot displace fresh post-resume preview")
                # Simulate arrival from the browser chooser that was open at the moment of loss:
                # old detached native input must not become a fresh generation.
                with page.expect_file_chooser() as fc:activate(OPEN)
                old_input=fc.value.element
                pause();resume();no_pending()
                assert not old_input.evaluate("e=>e.isConnected")
                before_reads=page.evaluate("qaReadCount")
                old_input.evaluate("""(e,json)=>{const dt=new DataTransfer();dt.items.add(new File([json],'retired.json',{type:'application/json'}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));}""",data(991).decode())
                page.evaluate("() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
                no_pending();assert page.evaluate("qaReadCount")==before_reads
                expect(page.get_by_text("991",exact=True)).to_have_count(0)
                mark("pre-loss file chooser is detached; its valid distinctive late file is not read")
                select(coins=84);expect(btn(CONFIRM)).to_be_visible()
                activate(CONFIRM);expect(page.get_by_text("Профиль заменён и сохранён.")).to_be_visible()
                assert writes()==1 and raw()["coins"]==84 and download()==raw()
                mark("fresh file after graphics recovery still confirms exactly once and downloads")
                page.evaluate("window.qaFail=true");activate("Мел · 40 очков")
                assert writes()==2 and raw()["coins"]==84
                pause();resume();open_profile();assert download()["coins"]==124 and writes()==2 and raw()["coins"]==84
                mark("unsaved session progress remains exportable after graphics recovery")
                assert not errors and not external,(errors,external)
                mark("no observed external requests or unexpected page/GL errors")
                page.screenshot(path=str(a.output/"profile-after-resume.png"),timeout=90000)
        report["status"]="PASS"
    except Exception as error:
        report["status"]="FAIL";report["failure"]=str(error).splitlines()[0];raise
    finally:
        service.stop();save()

if __name__=="__main__":main()
