#!/usr/bin/env python3
"""Targeted compact camera/info readability and real touch probe. No stored-game mutation.
Run only with coordinated browser slot; RED allowed and raw geometry retained.
"""
import argparse, importlib.metadata, json, math, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
from camera_smoke import CAPTURE, sample
from recover_browser import PIN, verify_runtime
from smoke_browser import digest, verify_dist

GEOM=r"""e=>{
 const rect=r=>({x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height});
 const b=rect(e.getBoundingClientRect());const viewport={x:0,y:0,right:innerWidth,bottom:innerHeight};
 let node=e.parentElement,clips=[];
 while(node){const c=getComputedStyle(node),r=rect(node.getBoundingClientRect());
   if(c.overflowX!=='visible'||c.overflowY!=='visible')clips.push({tag:node.tagName,cls:node.className,xClip:c.overflowX!=='visible',yClip:c.overflowY!=='visible',rect:r});
   node=node.parentElement;}
 const inside=(a,d,xc=true,yc=true)=>(!xc||(a.x>=d.x-.25&&a.right<=d.right+.25))&&(!yc||(a.y>=d.y-.25&&a.bottom<=d.bottom+.25));
 const walk=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),glyphs=[];let t;
 while(t=walk.nextNode()){if(!t.textContent.trim())continue;const r=document.createRange();r.selectNodeContents(t);glyphs.push(...[...r.getClientRects()].filter(x=>x.width&&x.height).map(rect))}
 const full=inside(b,viewport)&&clips.every(c=>inside(b,c.rect,c.xClip,c.yClip));
 const glyphsInside=glyphs.length>0&&glyphs.every(g=>inside(g,b)&&inside(g,viewport)&&clips.every(c=>inside(g,c.rect,c.xClip,c.yClip)));
 const hit=e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
 return {box:b,glyphs,clips,full,glyphsInside,hit,font:getComputedStyle(e).fontSize,text:e.innerText.trim(),
   pressed:e.getAttribute('aria-pressed'),expanded:e.getAttribute('aria-expanded'),min44:Math.min(b.width,b.height)>=44};
}"""
def main():
    if not __debug__: raise RuntimeError("Run with asserts")
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("dist","runtime","output"):parser.add_argument("--"+name,required=True,type=Path)
    for name in ("manifest-version","manifest-sha256","worker-sha256"):parser.add_argument("--"+name,required=True)
    parser.add_argument("--only",choices=["320x568-font100","320x568-font200","568x320-font100","844x390-font100"])
    arg=parser.parse_args();pin=json.loads(PIN.read_text());verify_runtime(arg.runtime,pin["runtime"])
    assert importlib.metadata.version("playwright")==pin["playwright_version"]
    files=verify_dist(arg.dist,arg.manifest_version,arg.manifest_sha256,arg.worker_sha256)
    arg.output.mkdir(parents=True,exist_ok=False)
    report={"scope":"actual pinned browser compact HUD camera/Info touch and glyph rectangles; root font simulation, not physical Android or full accessibility certification",
            "status":"IN_PROGRESS","build":arg.manifest_version,"manifest_sha256":arg.manifest_sha256,"worker_sha256":arg.worker_sha256,
            "browser_sha256":pin["runtime"]["chromium-headless-shell"]["sha256"],"probe_sha256":digest(Path(__file__).read_bytes()),"cases":[],"errors":[]}
    def save(): (arg.output/"results.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    origin="http://127.0.0.1:4197"
    def shot(p,row,name): 
        blob=p.screenshot(timeout=30000);fn=row["id"]+"-"+name+".png";(arg.output/fn).write_bytes(blob)
        row.setdefault("screenshots",{})[fn]=digest(blob);save()
    def frames(p,count=2):
        n=p.evaluate("window.__frames");p.wait_for_function("n=>window.__frames>=n",arg=n+count,timeout=45000)
    def camera_diagnostic(p,w,h,eye=False):
        result=sample(p,w,h,eye)
        raw=p.evaluate("""()=>{const canvas=document.querySelector('canvas'),cr=canvas.getBoundingClientRect();
           return {m:getQAMatrices(),canvas:[cr.x,cr.y,cr.width,cr.height],
             occluders:[...document.querySelectorAll('[data-camera-occluder],.foul-banner')].map(e=>{
               const r=e.getBoundingClientRect();return {className:e.className,visible:getComputedStyle(e).visibility==='visible',rect:[r.left-cr.left,r.top-cr.top,r.right-cr.left,r.bottom-cr.top],w:r.width,h:r.height};
             }).filter(x=>x.visible&&x.w>0&&x.h>0)};}""")
        v,P=raw["m"]["viewMatrix"],raw["m"]["projectionMatrix"]
        position=[-sum(v[4*j+k]*v[12+k] for k in range(3)) for j in range(3)]
        result["submitted"]={"view":v,"projection":P,"position":position,"distance":math.hypot(*position),
            "origin_depth":-v[14],"near":P[14]/(P[10]-1),"far":P[14]/(P[10]+1),"canvas":raw["canvas"],"occluders":raw["occluders"]}
        # This is native projection geometry, not an assertion that the table
        # can be played. Reconstruct the exact renderer envelope on host later.
        return result
    def state(p):
        return p.evaluate("""()=>({phase:__dalveter.phase,moving:__dalveter.moving,
             points:document.querySelector('.club-compact-coins')?.textContent?.trim()??document.querySelector('header div:last-child')?.textContent?.trim(),
             info:document.querySelector('.club-info-toggle')?.getAttribute('aria-expanded'),
             power:document.querySelector('#dv-power')?.style.transform})""")
    cases=[(320,568,1),(320,568,2),(568,320,1),(844,390,1)]
    if arg.only: cases=[x for x in cases if f"{x[0]}x{x[1]}-font{x[2]*100}"==arg.only]
    save()
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/"chromium-headless-shell"),headless=True,
                args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking","--disable-dev-shm-usage"]) as browser:
            assert browser.version==pin["browser_version"]
            for w,h,scale in cases:
                row={"id":f"{w}x{h}-font{scale*100}","size":[w,h],"scale":scale,"status":"IN_PROGRESS","checks":{}}
                report["cases"].append(row);save()
                with browser.new_context(viewport={"width":w,"height":h},is_mobile=True,has_touch=True,device_scale_factor=1,
                                         reduced_motion="reduce",service_workers="block") as ctx:
                    def route(r):
                        if not r.request.url.startswith(origin+"/"):report["errors"].append("external blocked");r.abort();return
                        item=files.get(r.request.url[len(origin):]);assert item,r.request.url
                        r.fulfill(body=item[0],content_type=item[1])
                    ctx.route("**/*",route);ctx.add_init_script(CAPTURE);p=ctx.new_page();p.set_default_timeout(60000)
                    p.on("pageerror",lambda e:report["errors"].append(str(e)[:250]))
                    p.on("console",lambda m:report["errors"].append(m.text[:250]) if m.type=="error" or "GL_INVALID" in m.text or "WebGL: INVALID_" in m.text else None)
                    p.goto(origin+"/",wait_until="domcontentloaded");p.wait_for_function("window.__frames>2")
                    old=p.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)")
                    p.add_style_tag(content=f"html {{font-size:{old*scale}px !important;}}");frames(p)
                    train=p.get_by_role("button",name="Тренировка",exact=True);train.focus();assert train.evaluate("e=>document.activeElement===e")
                    p.keyboard.press("Enter");p.wait_for_function("window.__dalveter.phase==='aim'");frames(p)
                    row["initial"]=state(p)
                    row["overview_diagnostic"]=camera_diagnostic(p,w,h)
                    if scale==1: row["checks"]["normal_camera_envelope"]=row["overview_diagnostic"]["ok"]
                    over=p.get_by_role("button",name="Сверху",exact=True);eye=p.get_by_role("button",name="От кия",exact=True)
                    info=p.get_by_role("button",name="Информация о ходе и шарах",exact=True)
                    row["geometry"]={name:el.evaluate(GEOM) for name,el in [("over",over),("eye",eye),("info",info)]}
                    for name,g in row["geometry"].items():row["checks"][name+"_geometry"]=g["full"] and g["glyphsInside"] and g["hit"] and g["min44"]
                    shot(p,row,"before")
                    p.evaluate("""()=>{window.qaClicks=[];document.addEventListener('click',e=>{const b=e.target.closest?.('button');if(b)qaClicks.push({trusted:e.isTrusted,detail:e.detail,text:b.innerText.trim(),aria:b.getAttribute('aria-label')})},true)}""")
                    def actual(name,el,expectedAttr,expected):
                        g=el.evaluate(GEOM);xy=(g["box"]["x"]+g["box"]["width"]/2,g["box"]["y"]+g["box"]["height"]/2)
                        if not g["hit"] or not (0<=xy[0]<w and 0<=xy[1]<h):
                            row["checks"][name+"_trusted_touch"]=False;row[name+"_skip"]="center not reachable";return
                        count=p.evaluate("qaClicks.length");p.touchscreen.tap(*xy);frames(p)
                        ev=p.evaluate("n=>qaClicks.slice(n)",arg=count)
                        row[name+"_events"]=ev
                        row["checks"][name+"_trusted_touch"]=len(ev)==1 and ev[0]["trusted"] and ev[0]["detail"]>0 and el.get_attribute(expectedAttr)==expected
                    actual("eye",eye,"aria-pressed","true")
                    if eye.get_attribute("aria-pressed")=="true":
                        row["eye_diagnostic"]=camera_diagnostic(p,w,h,True)
                        if scale==1: row["checks"]["normal_eye_envelope"]=row["eye_diagnostic"]["ok"]
                    actual("over",over,"aria-pressed","true")
                    actual("info",info,"aria-expanded","true")
                    if info.get_attribute("aria-expanded")=="true":
                        shot(p,row,"info-open")
                        # Long portrait uses inline details; short layout uses native dialog.
                        if p.locator("dialog:modal").count():
                            p.get_by_role("button",name="К столу",exact=True).tap();frames(p)
                        else:actual("info_close",info,"aria-expanded","false")
                    row["after"]=state(p)
                    row["after_overview_diagnostic"]=camera_diagnostic(p,w,h)
                    row["checks"]["phase_balance_no_shot"]=row["after"]["phase"]=="aim" and not row["after"]["moving"] and row["after"]["power"]=="scaleY(0)" and row["after"]["points"]=="260 очков"
                    row["status"]="PASS" if all(row["checks"].values()) else "FAIL"
                    shot(p,row,"after");print(row["id"],row["status"],row["checks"],flush=True)
        report["status"]="PASS" if len(report["cases"])==len(cases) and all(c["status"]=="PASS" for c in report["cases"]) and not report["errors"] else "FAIL"
        save();return 0 if report["status"]=="PASS" else 1
    except Exception as e:
        report.update(status="ERROR",exception=type(e).__name__,reason=str(e)[:1200],line=traceback.extract_tb(e.__traceback__)[-1].lineno);save();raise
if __name__=="__main__": raise SystemExit(main())
