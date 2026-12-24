#!/usr/bin/env python3
"""Verify C6 called-pocket/hotseat flows in real Chromium via trusted touch events.

Observed submitted camera matrices only; no gameplay-state injection,
no full rack-to-result or physical Android acceptance claim.
"""
import argparse
from importlib.metadata import version as package_version
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from smoke_browser import verify_dist, digest
from recover_browser import verify_runtime, PIN
from font_webgl_smoke import Loopback
from camera_smoke import CAPTURE


def main():
    if not __debug__:
        raise RuntimeError("Run QA without Python optimization; assertions are safety gates")
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("dist", "runtime", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--manifest-version", required=True)
    parser.add_argument("--manifest-sha256", required=True)
    parser.add_argument("--worker-sha256", required=True,
                        help="Expected SHA-256 of generated PWA sw.js, as in other QA")
    parser.add_argument("--source-label", default="called-pocket-qa",
                        help="Caller-provided commit or artifact label (not independently proven)")
    parser.add_argument("--verify-only", action="store_true",
                        help="Validate exact dist and pinned runtime only; do not launch Chromium")
    args = parser.parse_args()
    if args.output.exists() or args.output.is_symlink():
        raise ValueError("Output must be a new directory")
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,100}", args.source_label):
        raise ValueError("Use a short commit/artifact label without paths")
    pin = json.loads(PIN.read_text())
    runtime = args.runtime
    verify_runtime(runtime, pin["runtime"])
    if package_version("playwright") != pin["playwright_version"]:
        raise ValueError("Unexpected Playwright version")
    # These three expected values are caller-owned, never inferred from the candidate.
    manifest_version = args.manifest_version
    manifest_sha = args.manifest_sha256
    sw_sha = args.worker_sha256
    files = verify_dist(args.dist, manifest_version, manifest_sha, sw_sha)
    # This read is from already verified bytes, and AI-worker identity is
    # transitively pinned by the caller's expected manifest digest.
    manifest = json.loads(files["/offline-assets.json"][0])
    ai_workers = [
        a for a in manifest["assets"]
        if re.fullmatch(r"assets/ai-safety\.worker-[A-Za-z0-9_-]+\.js", a["path"])
    ]
    if len(ai_workers) != 1:
        raise ValueError("Expected one packaged AI safety worker")
    ai_worker = ai_workers[0]
    assert digest(files["/" + ai_worker["path"]][0]) == ai_worker["sha256"]
    out = args.output
    out.mkdir(parents=True, exist_ok=False)
    result = {
        "scope": "actual trusted browser input, full call/aim/hotseat handoff loops; no full match outcome claim",
        "status": "IN_PROGRESS",
        "source_label": args.source_label,
        "source_label_is_caller_supplied": True,
        "manifest_version": manifest_version,
        "manifest_sha256": manifest_sha,
        "worker_sha256": sw_sha,
        "sw_sha256": sw_sha,
        "ai_worker_path": ai_worker["path"],
        "ai_worker_sha256": ai_worker["sha256"],
        "browser_binary_sha256": pin["runtime"]["chromium-headless-shell"]["sha256"],
        "playwright": pin["playwright_version"],
        "synthetic_mobile_not_physical_android": True,
        "viewport": {"width": 390, "height": 844},
        "random_fixture": "xorshift32 seed 0x5ca1ab1e; ordinary Math.random only",
        "steps": [], "errors": [], "external_requests": [],
    }

    def save():
        (out / "results.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")

    def mark(name, data=None):
        result["steps"].append({"name": name, "evidence": data})
        save()
        print("PASS", name, flush=True)

    if args.verify_only:
        result["scope"] = "pinned inputs only; no browser, trusted input, or gameplay check executed"
        result["status"] = "VERIFIED_INPUTS_ONLY"
        save()
        print("VERIFIED_INPUTS_ONLY")
        return 0
    save()
    service=Loopback(files)
    try:
     with sync_playwright() as pw:
      with pw.chromium.launch(executable_path=str(runtime/"chromium-headless-shell"),headless=True,args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking","--disable-dev-shm-usage"]) as browser:
       assert browser.version==pin["browser_version"];result["browser"]=browser.version
       with browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,device_scale_factor=1,reduced_motion="reduce",service_workers="block") as ctx:
        def route(r):
         if r.request.url.startswith(service.origin+"/"):r.continue_()
         else:result["external_requests"].append(f"{urlsplit(r.request.url).scheme}://{urlsplit(r.request.url).hostname or '<other>'}");r.abort()
        ctx.route("**/*",route)
        ctx.add_init_script(CAPTURE)
        p=ctx.new_page();p.set_default_timeout(45000)
        p.on("pageerror",lambda e:result["errors"].append(str(e)[:250]))
        p.on("console",lambda m:result["errors"].append(m.text[:250]) if m.type=="error" or ('GL_INVALID' in m.text or 'WebGL: INVALID_' in m.text) else None)
        p.add_init_script("let qaSeed=0x5ca1ab1e;Math.random=()=>{qaSeed^=qaSeed<<13;qaSeed^=qaSeed>>>17;qaSeed^=qaSeed<<5;return (qaSeed>>>0)/4294967296}")
        p.goto(service.origin+"/",wait_until="domcontentloaded")
        p.wait_for_function("window.__frames>2",timeout=60000)
        p.evaluate("""() => {
          window.qaEvents=[];window.qaHud=[];
          for(const type of ['pointerdown','pointermove','pointerup','pointercancel']) addEventListener(type, ev=>{
            const el=ev.target instanceof Element?ev.target:null;const dest=el?.closest('canvas')?'canvas':el?.closest('[aria-label="Сила удара"]')?'power':el?.closest('button')?'button':null;
            if(dest)qaEvents.push({kind:ev.type,real:ev.isTrusted,pointer:ev.pointerType,target:dest,x:ev.clientX,y:ev.clientY});
          },true);
          let last='';
          new MutationObserver(()=>{const title=document.querySelector('.club-hud-title')?.textContent||'',sub=document.querySelector('.club-hud-sub')?.textContent||'',phase=window.__dalveter?.phase,key=JSON.stringify([title,sub,phase]);
            if(key!==last){last=key;qaHud.push({title,sub,phase})}
          }).observe(document.body,{subtree:true,childList:true,characterData:true});
        }""")
        def phase(target=None):
         if target is not None:p.wait_for_function("v=>window.__dalveter?.phase===v",arg=target,timeout=90000)
         return p.evaluate("window.__dalveter.phase")
        def frames(count=2):
         v=p.evaluate("window.__frames");p.wait_for_function("n=>window.__frames>=n",arg=v+count,timeout=60000)
        def title():return p.locator(".club-hud-title").text_content()
        def event_slice():return p.evaluate("qaEvents.splice(0)")
        def trusted(events,target,kind):
         assert any(e["real"] and e["target"]==target and e["kind"]==kind and e["pointer"]=="touch" for e in events),(events,target,kind)
        def snapshot():return p.evaluate("""() => ({phase:__dalveter.phase,title:document.querySelector('.club-hud-title')?.textContent,sub:document.querySelector('.club-hud-sub')?.textContent,moving:__dalveter.moving,points:document.querySelector('header div:last-child')?.textContent,profile:localStorage.getItem('dalveter-billiard-v1')})""")
        def snap(name):
         blob=p.screenshot(timeout=30000);(out/(name+".png")).write_bytes(blob);return digest(blob)
        def point(x,z):
         data=p.evaluate("""() => ({m:getQAMatrices(),r:document.querySelector('canvas').getBoundingClientRect().toJSON()})""")
         q=[x,0,z,1]
         for mat in [data["m"]["viewMatrix"],data["m"]["projectionMatrix"]]:q=[sum(mat[4*i+j]*q[i] for i in range(4)) for j in range(4)]
         box=data["r"];u=box["x"]+(1+q[0]/q[3])*box["width"]/2;v=box["y"]+(1-q[1]/q[3])*box["height"]/2
         assert p.evaluate("([u,v])=>document.elementFromPoint(u,v)?.tagName==='CANVAS'",[u,v]),{"world":[x,z],"screen":[u,v]}
         return u,v
        cdp=ctx.new_cdp_session(p)
        def touch(kind,xy=None):
         cdp.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[] if xy is None else [{"x":xy[0],"y":xy[1],"id":1}]})
        def tap_world(x,z):
         xy=point(x,z);event_slice();p.touchscreen.tap(*xy);events=event_slice();trusted(events,"canvas","pointerup");return {"world":[x,z],"screen":list(xy),"events":events}
        def swipe_world(a,b):
         start,end=point(*a),point(*b);event_slice();touch("touchStart",start);touch("touchMove",end);touch("touchEnd");events=event_slice()
         trusted(events,"canvas","pointerdown");trusted(events,"canvas","pointermove");trusted(events,"canvas","pointerup");return events
        def pull(amount=.18):
         power=p.locator('[aria-label="Сила удара"]');bb=power.bounding_box();assert bb
         xy=(bb["x"]+bb["width"]/2,bb["y"]+12);end=(xy[0],xy[1]+bb["height"]*.82*amount)
         event_slice();touch("touchStart",xy);touch("touchMove",end)
         p.wait_for_function("x=>parseFloat(document.querySelector('#dv-power').style.transform.slice(7))>x",arg=amount*.65,timeout=30000)
         touch("touchEnd");events=event_slice();trusted(events,"power","pointerup")
         return events
        # Club-only setting via actual menu, not localStorage or store writes.
        call_setting=p.get_by_role("switch",name="Заказ лузы",exact=True)
        assert call_setting.get_attribute("aria-checked")=="false"
        call_setting.tap()
        assert call_setting.get_attribute("aria-checked")=="true" and "да" in call_setting.inner_text()
        p.get_by_role("button",name="Двое",exact=True).tap();phase("hand");frames();mark("hotseat start with call enabled",snapshot())
        place=tap_world(-.74,0);phase("aim");frames()
        rejected=pull(.16);p.wait_for_function("document.querySelector('.club-hud-title')?.textContent==='Назовите лузу'")
        assert phase()=="aim" and not snapshot()["moving"]
        mark("first seat missing call rejected despite trusted power release",{"placement":place,"pull":rejected,"state":snapshot()})
        frames();q=tap_world(0,-.58);p.wait_for_function("document.querySelector('.club-hud-title')?.textContent==='5 борт слева'");frames()
        mark("short tap selects actual side pocket",{"tap":q,"state":snapshot(),"png":snap("hotseat-called5")})
        dragged=swipe_world((-.35,.05),(-1.13,-.57));frames()
        assert phase()=="aim" and title()=="5 борт слева"
        mark("long aim drag ending at another visible pocket preserves call",{"pointer_events":dragged,"state":snapshot()})
        # Deliberately away from the rack; no hint injection and no fake verdict.
        tap_world(-1.04,0);frames();events=pull(.18);phase("shot");mark("first seat real physical shot",{"events":events,"state":snapshot()})
        phase("pass");p.get_by_role("button",name=re.compile("Ход: Игрок 2")).wait_for()
        mark("actual first-seat foul/handoff",{"state":snapshot(),"png":snap("hotseat-handoff")})
        p.get_by_role("button",name=re.compile("Ход: Игрок 2")).tap();phase("hand");frames()
        place2=tap_world(-.73,.11);phase("aim");frames()
        denied=pull(.16);p.wait_for_function("document.querySelector('.club-hud-title')?.textContent==='Назовите лузу'")
        assert phase()=="aim" and not snapshot()["moving"]
        mark("second seat must call independently after pass",{"placement":place2,"pull":denied,"state":snapshot()})
        frames();q2=tap_world(0,.58);p.wait_for_function("document.querySelector('.club-hud-title')?.textContent==='6 борт справа'")
        frames();tap_world(-1.04,.11);frames();events=pull(.18);phase("shot")
        mark("second seat chooses different pocket and makes physical stroke",{"tap":q2,"pull":events,"state":snapshot()})
        phase("pass");p.get_by_role("button",name=re.compile("Ход: Игрок 1")).tap();phase("hand");frames()
        p.get_by_role("button",name="Меню",exact=True).tap();p.get_by_role("button",name="Восьмёрка",exact=True).wait_for()
        mark("trusted Menu after actual two-seat turn cycle",snapshot())
        # New eight-ball match: force ordinary foul with the same away-from-rack stroke;
        # then observe its opponent's pre-shot call, without setting or intercepting response.
        p.evaluate("qaHud=[]")
        p.get_by_role("button",name="Восьмёрка",exact=True).tap();phase("hand");frames()
        tap_world(-.74,0);phase("aim");frames();tap_world(0,-.58);frames();tap_world(-1.04,0);frames();pull(.18);phase("shot")
        p.wait_for_function("qaHud.some(x=>x.phase==='ai'&&x.sub.startsWith('Клуб заказал:'))",timeout=90000)
        calls=p.evaluate("qaHud.filter(x=>x.phase==='ai'&&x.sub.startsWith('Клуб заказал:'))")
        assert len(calls)==1 and re.search(r"Клуб заказал: [1-6] ",calls[0]["sub"])
        mark("actual rival declares one pocket before its eight-ball stroke",{"announcements":calls})
        p.wait_for_function("qaHud.some(x=>x.phase==='shot'&&x.sub==='Клуб ударил')",timeout=90000)
        mark("real rival physical shot follows its own call",{"hud":p.evaluate("qaHud.slice(-8)"),"state":snapshot()})
        result["screenshots_sha256"]={f.name:digest(f.read_bytes()) for f in out.glob("*.png")}
        assert len(result["steps"])==11 and not result["errors"] and not result["external_requests"],result
        result["status"]="PASS";save()
    except Exception as exc:
     result["failure"]=str(exc)[:1500];result["status"]="FAIL";save();raise
    finally:
     service.stop()
     result["http_requests"]=service.requests;save()

    print("PASS", len(result["steps"]), "checkpoints")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
