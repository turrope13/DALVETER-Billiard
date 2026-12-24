#!/usr/bin/env python3
"""Verify C16 menu semantics via actual pinned Chromium AX tree and trusted input.
Synthetic mobile browser only; not TalkBack/physical Android, layout, or zoom certification.
"""
import argparse
import importlib.metadata
import json
from pathlib import Path
import traceback
from playwright.sync_api import sync_playwright, expect
from recover_browser import PIN, verify_runtime
from smoke_browser import digest, verify_dist

LEVELS = ("Мягкий", "Клуб", "Острый")
SWITCHES = ("Заказ лузы", "Игровой взнос 80 очков", "Тряска камеры", "Вибрация")
GROUP = "Сложность соперника"
KEY = "dalveter-billiard-v1"
DEFAULT = dict(zip(SWITCHES, (False, False, True, True)))
# Persisted fixture at startup only (not a runtime store patch). Stake itself is session-only.
LOW_PROFILE = {"coins":79,"cue":"ash","felt":"club","ownedCues":["ash"],"ownedFelts":["club"],
               "volume":0,"shake":True,"haptic":True,"camera":"over","wins":0,"losses":0,
               "streak":0,"bestStreak":0,"lastDaily":"","lastChalk":0,"difficulty":"club",
               "callPocket":False,"dailyBest":0}

def main():
    if not __debug__: raise RuntimeError("Run with asserts")
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("dist", "runtime", "output"): parser.add_argument("--"+key, required=True, type=Path)
    for key in ("manifest-version", "manifest-sha256", "worker-sha256"): parser.add_argument("--"+key, required=True)
    arg = parser.parse_args()
    pin = json.loads(PIN.read_text())
    verify_runtime(arg.runtime, pin["runtime"])
    assert importlib.metadata.version("playwright") == pin["playwright_version"]
    files = verify_dist(arg.dist, arg.manifest_version, arg.manifest_sha256, arg.worker_sha256)
    arg.output.mkdir(parents=True, exist_ok=False)
    report = {"scope":"Pinned real Chromium menu AX roles/state, trusted keyboard and touch, synthetic low-balance startup profile. Not a physical phone/screen reader or complete UI layout audit.",
              "status":"IN_PROGRESS","build":arg.manifest_version,"manifest_sha256":arg.manifest_sha256,
              "worker_sha256":arg.worker_sha256,"probe_sha256":digest(Path(__file__).read_bytes()),
              "browser_version":pin["browser_version"],
              "browser_sha256":pin["runtime"]["chromium-headless-shell"]["sha256"],
              "viewport_css":[390,844],"steps":[],"errors":[],"external_requests":[],"screenshots":{}}
    def save(): (arg.output/"results.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    def mark(name, evidence):
        report["steps"].append({"name":name,"evidence":evidence});save();print("PASS",name,flush=True)
    def shot(p,name):
        img=p.screenshot(timeout=60000,scale="css")
        (arg.output/(name+".png")).write_bytes(img)
        report["screenshots"][name+".png"]=digest(img); save()
    origin="http://127.0.0.1:4197"
    def decorate(ctx, low=False):
        def route(r):
            if not r.request.url.startswith(origin+"/"):
                report["external_requests"].append(r.request.url[:180]);r.abort();return
            asset=files.get(r.request.url[len(origin):]);assert asset, r.request.url
            r.fulfill(body=asset[0],content_type=asset[1])
        ctx.route("**/*",route)
        if low:
            payload=json.dumps(LOW_PROFILE, ensure_ascii=False)
            ctx.add_init_script("(()=>{const key="+json.dumps(KEY)+";if(!localStorage.getItem(key))localStorage.setItem(key,"+json.dumps(payload)+");})();")
        ctx.add_init_script("""(() => {
          window.__menuClicks=[];
          document.addEventListener('click',e=>{
            const el=e.target?.closest?.('button');
            if(el)window.__menuClicks.push({label:el.getAttribute('aria-label')||el.innerText.trim(),
              trusted:e.isTrusted,detail:e.detail,role:el.getAttribute('role')||'button',
              pointerType:e.pointerType||null});
          },true);
        })()""")
        p=ctx.new_page();p.set_default_timeout(60000)
        p.on("pageerror",lambda e:report["errors"].append(str(e)[:250]))
        p.on("console",lambda m:report["errors"].append(m.text[:250]) if m.type=="error" or "GL_INVALID" in m.text or "WebGL: INVALID_" in m.text else None)
        p.goto(origin+"/",wait_until="domcontentloaded")
        p.wait_for_function("window.__frames>2")
        return p
    def balance(p,n):
        expect(p.locator("header")).to_contain_text(str(n)+" очков")
        assert p.locator("[data-club-phase]").get_attribute("data-club-phase")=="attract"
    def state(p,cdp,level,values,low=False):
        group=p.get_by_role("group",name=GROUP,exact=True)
        expect(group).to_have_count(1)
        for label in LEVELS:
            expect(group.get_by_role("button",name=label,exact=True)).to_have_attribute("aria-pressed",str(label==level).lower())
        for label,active in values.items():
            sw=p.get_by_role("switch",name=label,exact=True)
            expect(sw).to_have_attribute("aria-checked",str(active).lower())
            if low and label==SWITCHES[1]: expect(sw).to_be_disabled()
            else: expect(sw).to_be_enabled()
        # Browser AX tree, not DOM assertions alone. Chromium uses toggleButton
        # for pressed HTML buttons in some versions, so retain accepted role set.
        tree=cdp.send("Accessibility.getFullAXTree")["nodes"]
        visible=[x for x in tree if not x.get("ignored",False)]
        by_id={x["nodeId"]:x for x in tree}
        def result(node):
            return {"role":node.get("role",{}).get("value"),"name":node.get("name",{}).get("value"),
                    "properties":{v["name"]:v.get("value",{}).get("value") for v in node.get("properties",[])}}
        def unique(name,roles):
            matches=[x for x in visible if x.get("name",{}).get("value")==name and x.get("role",{}).get("value") in roles]
            assert len(matches)==1,(name,roles,[result(x) for x in matches])
            return matches[0]
        g=unique(GROUP,{"group"}); descendants=set();stack=list(g.get("childIds",[]))
        while stack:
            nid=stack.pop()
            if nid in descendants: continue
            descendants.add(nid);stack.extend(by_id.get(nid,{}).get("childIds",[]))
        evidence={"group":result(g),"difficulty":[],"switches":[]}
        for label in LEVELS:
            ax=unique(label,{"button","toggleButton"})
            fact=result(ax);assert ax["nodeId"] in descendants,(label,fact)
            assert str(fact["properties"].get("pressed")).lower()==str(label==level).lower(),fact
            evidence["difficulty"].append(fact)
        for label,active in values.items():
            fact=result(unique(label,{"switch"}))
            assert str(fact["properties"].get("checked")).lower()==str(active).lower(),fact
            expected_disabled=low and label==SWITCHES[1]
            assert str(fact["properties"].get("disabled",False)).lower()==str(expected_disabled).lower(),fact
            evidence["switches"].append(fact)
        return evidence
    def activate(p,ctl,method,label):
        before=len(p.evaluate("window.__menuClicks"))
        if method=="touch":
            ctl.tap()
        else:
            # Browser focus and then real key dispatch; never JS click or state write.
            ctl.focus()
            assert ctl.evaluate("e=>document.activeElement===e")
            p.keyboard.press(method)
        events=p.evaluate("window.__menuClicks")[before:]
        assert len(events)==1 and events[0]["label"]==label and events[0]["trusted"],events
        if method=="touch": assert events[0]["detail"]>0,events
        else: assert events[0]["detail"]==0,events
        return events[0]
    def profile(p): return p.evaluate("k=>JSON.parse(localStorage.getItem(k))",KEY)
    save()
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/"chromium-headless-shell"),headless=True,
                args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking","--disable-dev-shm-usage"]) as browser:
            assert browser.version==pin["browser_version"]
            options=dict(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,device_scale_factor=1,
                         reduced_motion="reduce",service_workers="block")
            with browser.new_context(**options) as ctx:
                p=decorate(ctx); cdp=ctx.new_cdp_session(p);cdp.send("Accessibility.enable")
                values=DEFAULT.copy();level="Клуб";balance(p,260)
                mark("initial named accessibility group, exactly one pressed and four correct switches",state(p,cdp,level,values))
                for label,method in [("Мягкий","Enter"),("Острый","touch"),("Клуб","Space")]:
                    button=p.get_by_role("group",name=GROUP,exact=True).get_by_role("button",name=label,exact=True)
                    event=activate(p,button,method,label);level=label
                    balance(p,260);mark("difficulty "+label+" via "+method,{"event":event,"ax":state(p,cdp,level,values)})
                shot(p,"difficulty-focus")
                for label,method in zip(SWITCHES,("touch","Space","touch","Enter")):
                    sw=p.get_by_role("switch",name=label,exact=True);event=activate(p,sw,method,label)
                    values[label]=not values[label];balance(p,260)
                    mark("switch "+label+" via "+method,{"event":event,"ax":state(p,cdp,level,values)})
                shot(p,"menu-switches")
                # Setting a stake is a session preference only: turning it off
                # through real touch leaves the full virtual balance intact.
                event=activate(p,p.get_by_role("switch",name=SWITCHES[1],exact=True),"touch",SWITCHES[1])
                values[SWITCHES[1]]=False;balance(p,260)
                saved=profile(p)
                assert {k:saved[k] for k in ("coins","difficulty","callPocket","shake","haptic")}=={"coins":260,"difficulty":"club","callPocket":True,"shake":False,"haptic":False}
                mark("stake off again; 260 virtual points; persisted settings exact",{"event":event,"ax":state(p,cdp,level,values),"profile":saved})
                p.reload(wait_until="domcontentloaded");p.wait_for_function("window.__frames>2")
                balance(p,260);mark("reload restores difficulty and persisted settings, stake remains off",state(p,cdp,level,values))
                cdp.detach()
            with browser.new_context(**options) as ctx:
                p=decorate(ctx,low=True);cdp=ctx.new_cdp_session(p);cdp.send("Accessibility.enable")
                balance(p,79);ax=state(p,cdp,"Клуб",DEFAULT,low=True)
                sw=p.get_by_role("switch",name=SWITCHES[1],exact=True)
                sw.scroll_into_view_if_needed();box=sw.bounding_box();assert box
                assert sw.evaluate("e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}")
                # Trusted low-level touchscreen tap: Playwright locator.tap intentionally
                # refuses disabled elements, so tap the actual visible disabled control.
                before=len(p.evaluate("window.__menuClicks"));p.touchscreen.tap(box["x"]+box["width"]/2,box["y"]+box["height"]/2)
                assert p.evaluate("window.__menuClicks")[before:]==[]
                expect(sw).to_have_attribute("aria-checked","false")
                assert not sw.evaluate("e=>{e.focus();return document.activeElement===e;}")
                balance(p,79);assert profile(p)==LOW_PROFILE
                mark("79-point profile: disabled stake switch in AX; true touch cannot change or spend it",{"ax":ax,"disabled_box":box})
                shot(p,"disabled-stake");cdp.detach()
        assert not report["errors"] and not report["external_requests"],(report["errors"],report["external_requests"])
        report["status"]="PASS";save();return 0
    except Exception as e:
        report.update(status="FAIL",exception=type(e).__name__,reason=str(e)[:1200],line=traceback.extract_tb(e.__traceback__)[-1].lineno);save();raise
if __name__=="__main__": raise SystemExit(main())
