#!/usr/bin/env python3
"""Real submitted WebGL matrices under live CSS reduced-motion preference.
C20 production PWA only; no app state mutation, no physical GPU or terminal game outcome claim.
"""
import argparse, importlib.metadata, json, math, sys, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
from camera_smoke import CAPTURE
from recover_browser import PIN, verify_runtime
from smoke_browser import digest, verify_dist

def main():
    if not __debug__: raise RuntimeError("Run with assertions")
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ("dist","runtime","output"):parser.add_argument("--"+key,required=True,type=Path)
    for key in ("manifest-version","manifest-sha256","worker-sha256"):parser.add_argument("--"+key,required=True)
    arg=parser.parse_args()
    pin=json.loads(PIN.read_text());verify_runtime(arg.runtime,pin["runtime"])
    assert importlib.metadata.version("playwright")==pin["playwright_version"]
    files=verify_dist(arg.dist,arg.manifest_version,arg.manifest_sha256,arg.worker_sha256)
    arg.output.mkdir(parents=True,exist_ok=False)
    report={"scope":"Pinned real Chromium: submitted view/projection matrices, live media emulation, real practice camera actions and native context loss/restore. Host result callback tested separately; no actual terminal outcome or hardware GPU claim.",
            "status":"IN_PROGRESS","build":arg.manifest_version,"manifest_sha256":arg.manifest_sha256,"worker_sha256":arg.worker_sha256,
            "browser_sha256":pin["runtime"]["chromium-headless-shell"]["sha256"],"browser_version":pin["browser_version"],
            "probe_sha256":digest(Path(__file__).read_bytes()),"steps":[],"errors":[],"external_requests":[],"screenshots":{}}
    def save(): (arg.output/"results.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    def mark(name,data):report["steps"].append({"name":name,"evidence":data});save();print("PASS",name,flush=True)
    def shot(p,name):
        blob=p.screenshot(timeout=30000);(arg.output/(name+".png")).write_bytes(blob)
        report["screenshots"][name+".png"]=digest(blob);save()
    origin="http://127.0.0.1:4197"
    def frames(p,count=3):
        n=p.evaluate("window.__frames");p.wait_for_function("n=>window.__frames>=n",arg=n+count,timeout=45000)
    def sample(p):
        fact=p.evaluate("""()=>{const m=getQAMatrices();const c=document.querySelector('canvas'),gl=c.getContext('webgl2');
          return {view:m.viewMatrix?.slice(),projection:m.projectionMatrix?.slice(),frames:window.__frames,phase:window.__dalveter.phase,
            reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
            same:window.qaOriginalCanvas===c&&window.qaOriginalRuntime===window.__dalveter,
            storage:localStorage.getItem('dalveter-billiard-v1'),points:document.querySelector('header div:last-child')?.textContent,
            lost:gl.isContextLost()};}""")
        v,P=fact["view"],fact["projection"];assert len(v)==len(P)==16 and all(math.isfinite(x) for x in v+P)
        fact["camera"]=[-sum(v[4*j+k]*v[12+k] for k in range(3)) for j in range(3)]
        fact["fov"]=2*math.atan(1/P[5])*180/math.pi
        assert fact["same"] and not fact["lost"],fact
        return fact
    def series(p,count=4):
        rows=[]
        for _ in range(count):frames(p,3);rows.append(sample(p))
        assert rows[-1]["frames"]-rows[0]["frames"]>=3*(count-1)
        return rows
    def stable(rows):
        return all(x["view"]==rows[0]["view"] and x["projection"]==rows[0]["projection"] for x in rows)
    def canonical(rows):
        return stable(rows) and all(x["phase"]=="attract" and x["reduced"] and abs(x["fov"]-32)<.01 and
          max(abs(a-b) for a,b in zip(x["camera"],[0,1.62,1.85]))<.002 for x in rows)
    def switch(p,value):
        p.emulate_media(reduced_motion=value)
        p.wait_for_function("v=>matchMedia('(prefers-reduced-motion: reduce)').matches===v",arg=value=="reduce")
        frames(p,2)
    save()
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/"chromium-headless-shell"),headless=True,
                args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking","--disable-dev-shm-usage"]) as browser:
            assert browser.version==pin["browser_version"]
            with browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,device_scale_factor=1,
                                     service_workers="block",reduced_motion="reduce") as ctx:
                def route(r):
                    if not r.request.url.startswith(origin+"/"):
                        report["external_requests"].append(r.request.url[:180]);r.abort();return
                    asset=files.get(r.request.url[len(origin):]);assert asset,r.request.url
                    r.fulfill(body=asset[0],content_type=asset[1])
                ctx.route("**/*",route);ctx.add_init_script(CAPTURE)
                p=ctx.new_page();p.set_default_timeout(60000)
                p.on("pageerror",lambda e:report["errors"].append(str(e)[:250]))
                p.on("console",lambda m:report["errors"].append(m.text[:250]) if m.type=="error" or "GL_INVALID" in m.text or "WebGL: INVALID_" in m.text else None)
                p.goto(origin+"/",wait_until="domcontentloaded");p.wait_for_function("window.__frames>2")
                p.evaluate("()=>{window.qaOriginalCanvas=document.querySelector('canvas');window.qaOriginalRuntime=window.__dalveter}")
                initial=series(p);report["initial_reduced_raw"]=initial;save()
                assert canonical(initial),initial
                assert p.locator(".rise").first.evaluate("e=>getComputedStyle(e).animationName")=="none"
                assert initial[0]["points"]=="260 очков"
                mark("startup reduced camera fixed at composed pose across actual render frames",initial);shot(p,"menu-reduce-initial")
                switch(p,"no-preference");orbit=series(p)
                report["live_normal_raw"]=orbit;save()
                assert all(not x["reduced"] and x["phase"]=="attract" for x in orbit)
                assert len({tuple(x["view"]) for x in orbit})==len(orbit),orbit
                mark("live preference off resumes real moving orbit without remount",orbit);shot(p,"menu-normal")
                switch(p,"reduce");fixed=series(p)
                assert canonical(fixed) and fixed[0]["view"]==initial[0]["view"]
                mark("live preference on immediately restores stable submitted camera",fixed);shot(p,"menu-reduce-live")
                p.get_by_role("button",name="Тренировка",exact=True).tap()
                p.wait_for_function("window.__dalveter.phase==='aim'");frames(p)
                overview=sample(p)
                assert overview["phase"]=="aim" and overview["view"]!=fixed[0]["view"]
                switch(p,"no-preference");overview2=sample(p);assert overview["view"]==overview2["view"] and overview["projection"]==overview2["projection"]
                switch(p,"reduce")
                eye=p.get_by_role("button",name="От кия",exact=True);eye.tap();frames(p)
                eyepose=sample(p);assert abs(eyepose["fov"]-52)<.02 and eyepose["view"]!=overview["view"]
                switch(p,"no-preference");eye2=sample(p)
                assert eyepose["view"]==eye2["view"] and eyepose["projection"]==eye2["projection"]
                mark("real practice camera selection and aim geometry identical across live preference changes",{"overview":overview,"overview_normal":overview2,"eye":eyepose,"eye_normal":eye2})
                p.get_by_role("button",name="Меню",exact=True).tap();p.wait_for_function("window.__dalveter.phase==='attract'")
                switch(p,"reduce");back=series(p);assert canonical(back)
                p.evaluate("""()=>{const c=document.querySelector('canvas'),gl=c.getContext('webgl2'),events=[];
                   window.motionGL={c,gl,ext:gl.getExtension('WEBGL_lose_context'),events};
                   c.addEventListener('webglcontextlost',e=>events.push({type:e.type,real:e.isTrusted,prevented:e.defaultPrevented}));
                   c.addEventListener('webglcontextrestored',e=>events.push({type:e.type,real:e.isTrusted}));motionGL.ext.loseContext();}""")
                p.wait_for_function("motionGL.gl.isContextLost()",timeout=30000)
                p.get_by_text("Партия на паузе",exact=True).wait_for(timeout=30000)
                p.evaluate("motionGL.ext.restoreContext()");p.wait_for_function("!motionGL.gl.isContextLost()",timeout=30000)
                resume=p.get_by_role("button",name="Продолжить партию",exact=True);resume.wait_for(timeout=30000)
                resume.tap();frames(p,3);resumed=series(p)
                native=p.evaluate("({events:motionGL.events,gl_error:motionGL.gl.getError(),same_canvas:motionGL.c===document.querySelector('canvas')})")
                assert canonical(resumed) and resumed[0]["view"]==initial[0]["view"]
                assert all(x["points"]=="260 очков" for x in resumed)
                assert [e["type"] for e in native["events"]]==["webglcontextlost","webglcontextrestored"] and all(e["real"] for e in native["events"]),native
                assert native["events"][0]["prevented"] and native["gl_error"]==0 and native["same_canvas"]
                mark("native context loss/restore keeps reduced menu camera fixed and balance unchanged",{"native":native,"resumed":resumed})
                shot(p,"menu-reduce-resumed")
        assert not report["errors"] and not report["external_requests"],report
        report["status"]="PASS";save();return 0
    except Exception as e:
        report.update(status="FAIL",exception=type(e).__name__,reason=str(e)[:1400],line=traceback.extract_tb(e.__traceback__)[-1].lineno);save();raise
if __name__=="__main__": raise SystemExit(main())
