#!/usr/bin/env python3
"""Isolated DALVETER Billiard browser smoke; only synthetic local gameplay."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.metadata
import json
from pathlib import Path, PurePosixPath
import re
import threading
from urllib.parse import urlsplit

from recover_browser import PIN, verify_runtime
from camera_smoke import CAPTURE, sample

HEX = re.compile(r"[0-9a-f]{64}")
MIMES = {"text/html","text/css","text/javascript","application/javascript",
         "image/png","image/jpeg","image/webp","image/svg+xml","image/x-icon",
         "application/json","application/manifest+json","font/woff2","application/font-woff2","text/plain","application/wasm","audio/mpeg","audio/wav"}
MAX_BYTES = 128 * 1024 * 1024


def digest(blob):
    return hashlib.sha256(blob).hexdigest()


def read_safe(root, name):
    """Allow only demonstrably regular files beneath dist, never symlinks."""
    p = PurePosixPath(name)
    if (p.is_absolute() or not p.parts or p.as_posix()!=name or "\\" in name
        or any(part in (".","..") or part.startswith(".") for part in p.parts)
        or not re.fullmatch(r"[a-zA-Z0-9_./-]+",name)):
        raise ValueError(f"Unsafe asset path: {name!r}")
    current=root
    for part in p.parts:
        current=current/part
        if current.is_symlink():
            raise ValueError("Symlinked dist asset")
    if not current.is_file() or current.stat().st_size>MAX_BYTES:
        raise ValueError("Missing or oversized dist asset")
    return current.read_bytes()


def verify_dist(root, version, manifest_hash, worker_hash):
    root=Path(root)
    if root.is_symlink() or not root.is_dir():
        raise ValueError("Missing or symlinked dist")
    if not all(HEX.fullmatch(v) for v in (version,manifest_hash,worker_hash)):
        raise ValueError("Expected 64-digit lowercase SHA-256 pins")
    raw=read_safe(root,"offline-assets.json")
    worker=read_safe(root,"sw.js")
    if digest(raw)!=manifest_hash or digest(worker)!=worker_hash:
        raise ValueError("Pinned manifest/worker SHA-256 mismatch")
    manifest=json.loads(raw)
    if manifest.get("version")!=version:
        raise ValueError("Manifest version mismatch")
    files={}
    size=0
    for asset in manifest["assets"]:
        name=asset["path"]
        if name in ("sw.js","offline-assets.json") or "/"+name in files:
            raise ValueError("Duplicate or reserved asset")
        types=asset["types"]
        if not types or any(mime not in MIMES for mime in types):
            raise ValueError("Unsupported manifest MIME")
        blob=read_safe(root,name)
        if len(blob)!=asset["bytes"] or digest(blob)!=asset["sha256"]:
            raise ValueError("Asset digest/size mismatch: "+name)
        size+=len(blob)
        if size>MAX_BYTES:
            raise ValueError("Manifest total size exceeds cap")
        files["/"+name]=(blob,types[0])
    if "/index.html" not in files or files["/index.html"][1]!="text/html":
        raise ValueError("Missing HTML entry")
    if not any(t in ("text/javascript","application/javascript") for _,t in files.values()):
        raise ValueError("Missing JS asset")
    if not any(t=="text/css" for _,t in files.values()):
        raise ValueError("Missing CSS asset")
    files["/"]=files["/index.html"]
    files["/sw.js"]=(worker,"text/javascript")
    files["/offline-assets.json"]=(raw,"application/json")
    return files


def compact_hud_limit(width, height):
    if width>height and height<=430: return 56
    if width<=430 and height>=width: return 120
    return None


def rects_overlap(a,b):
    return a["x"]<b["right"] and b["x"]<a["right"] and a["y"]<b["bottom"] and b["y"]<a["bottom"]


def main():
    if not __debug__:
        raise RuntimeError("Run QA without Python optimization; assertions are safety gates")
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist",type=Path,required=True)
    parser.add_argument("--runtime",type=Path,required=True,help="Extracted usr/lib/chromium directory")
    parser.add_argument("--output",type=Path,required=True,help="New receipt/screenshot directory")
    parser.add_argument("--manifest-version",required=True)
    parser.add_argument("--manifest-sha256",required=True)
    parser.add_argument("--worker-sha256",required=True)
    parser.add_argument("--source-label",required=True,help="Caller-provided commit or artifact label (not independently proven)")
    parser.add_argument("--strict-no-false-foul",action="store_true",help="Fail if initial legal nine-ball placement is labeled foul")
    parser.add_argument("--layout-matrix",action="store_true",help="Measure layout and perform trusted Menu taps at five viewports")
    parser.add_argument("--timeout-ms",type=int,default=45000)
    parser.add_argument("--rival-timeout-ms",type=int,default=90000)
    args=parser.parse_args()
    if args.output.exists() or args.output.is_symlink():
        raise ValueError("Output must be a new directory")
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,100}",args.source_label):
        raise ValueError("Use a short commit/artifact label without paths")
    if min(args.timeout_ms,args.rival_timeout_ms)<1000 or max(args.timeout_ms,args.rival_timeout_ms)>180000:
        raise ValueError("Timeout must be 1000..180000 ms")
    pin=json.loads(PIN.read_text())
    verify_runtime(args.runtime,pin["runtime"])
    if importlib.metadata.version("playwright")!=pin["playwright_version"]:
        raise ValueError("Unexpected Playwright version")
    from playwright.sync_api import sync_playwright
    files=verify_dist(args.dist,args.manifest_version,args.manifest_sha256,args.worker_sha256)
    manifest=json.loads(files["/offline-assets.json"][0])
    args.output.mkdir(parents=True)
    req=[]
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path=urlsplit(self.path)
            # No directory listing, arbitrary files, query aliases or proxy destinations.
            if (self.headers.get("Host")!=f"127.0.0.1:{self.server.server_port}"
                or path.scheme or path.netloc or path.query or path.fragment or path.path not in files):
                self.send_error(404);return
            blob,mime=files[path.path]
            req.append(path.path)
            self.send_response(200);self.send_header("Content-Type",mime)
            self.send_header("Content-Length",str(len(blob)));self.send_header("Cache-Control","no-store")
            self.end_headers();self.wfile.write(blob)
        def log_message(self,*unused): pass
    server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    running=True
    origin=f"http://127.0.0.1:{server.server_port}"
    report={"status":"IN_PROGRESS","source_label":args.source_label,
            "source_label_is_caller_supplied":True,"manifest_version":args.manifest_version,
            "manifest_sha256":args.manifest_sha256,"worker_sha256":args.worker_sha256,
            "browser":"Chromium "+pin["browser_version"],"playwright":pin["playwright_version"],
            "binary_sha256":pin["runtime"]["chromium-headless-shell"]["sha256"],
            "viewport":{"width":390,"height":844},"synthetic_mobile_not_physical_android":True,
            "steps":[],"errors":[],"external_requests":[],"findings":[],"input_events":[]}
    def save(): (args.output/"results.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    def mark(s): report["steps"].append(s); save();print("PASS",s,flush=True)
    def clean(text):
        # Keep local paths out of portable receipts.
        text=str(text)
        for p in (args.dist,args.runtime,args.output,Path.home()):
            full=str(p.resolve())
            if full not in ("/","."):
                text=text.replace(full,"<local>")
        return text
    def snap(page,name): page.screenshot(path=str(args.output/name),timeout=args.timeout_ms)
    def hud(page,text):
        page.locator("p.max-w-sm.text-sm.text-muted").filter(has_text=text).wait_for(timeout=args.timeout_ms)
    def game_ready(page):
        page.get_by_role("button",name="Тренировка",exact=True).wait_for(timeout=args.timeout_ms)
        page.wait_for_function("() => document.querySelector('canvas')?.width === 390 && document.querySelector('canvas')?.height === 844",timeout=args.timeout_ms)
        gl=page.evaluate("""() => {const c=document.querySelector('canvas'), gl=c.getContext('webgl2'); if(!gl)return null;
          const e=gl.getExtension('WEBGL_debug_renderer_info');return {width:c.width,height:c.height,
          renderer:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};}""")
        if not gl or gl["width"]!=390 or gl["height"]!=844:
            raise AssertionError("Expected actual 390x844 WebGL2 canvas")
        return gl
    def layout_matrix(page):
        measurements=[]
        def setup_touch():
            page.evaluate("""() => {window.__qaButtonTouches=[];addEventListener('pointerup',e=>{
              if(!(e.target instanceof Element))return;
              const b=e.target.closest('button');const kind=e.target.closest('.club-menu')?'menu':e.target.closest('.club-info-toggle')?'info':
                b?.closest('.club-details-dialog:modal')&&b.textContent.trim()==='К столу'?'modal-close':
                b?.closest('.club-details-dialog:modal')&&b.textContent.trim()==='Меню'?'constrained-menu':null;
              if(kind)window.__qaButtonTouches.push({kind,trusted:e.isTrusted,pointer:e.pointerType});},true);}""")
        def take_touches():return page.evaluate("() => window.__qaButtonTouches.splice(0)")
        def tapped(events,kind):return any(e["kind"]==kind and e["trusted"] and e["pointer"]=="touch" for e in events)
        def pips_and_power():
            return page.evaluate("""() => {
              const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
              const power=document.querySelector('[aria-label="Сила удара"]');
              return {power:box(power),groups:[...document.querySelectorAll('#club-score-details > [role="group"]')]
                .map(e=>({label:e.getAttribute('aria-label'),...box(e)}))};
            }""")
        def pips_clear(geo):
            return bool(geo["groups"]) and all(g["width"]>0 and g["height"]>0 and not rects_overlap(g,geo["power"]) for g in geo["groups"])
        def wait_frames(count=3):
            frame=page.evaluate("window.__frames")
            page.wait_for_function("n=>window.__frames>=n+"+str(count),arg=frame,timeout=args.timeout_ms)
        def hit_control(ctl,w,h):
            ctl.scroll_into_view_if_needed(timeout=args.timeout_ms)
            b=ctl.bounding_box();assert b
            x=b["x"]+b["width"]/2;y=b["y"]+b["height"]/2
            hit=ctl.evaluate("(e,p)=>{const a=document.elementFromPoint(p.x,p.y);return !!a&&(e===a||e.contains(a));}",{"x":x,"y":y})
            return {**b,"min_44":b["width"]>=44 and b["height"]>=44,"inside":b["x"]>=-0.1 and b["y"]>=-0.1 and b["x"]+b["width"]<=w+.1 and b["y"]+b["height"]<=h+.1,"hit":hit}
        setup_touch()
        for width,height in [(320,568),(390,844),(568,320),(844,390),(1280,720),(390,422)]:
            entry={"viewport":{"width":width,"height":height}}
            measurements.append(entry);report["layout_matrix"]=measurements
            try:
                page.set_viewport_size({"width":width,"height":height})
                page.wait_for_function("([w,h]) => innerWidth===w && innerHeight===h && document.querySelector('canvas')?.width===w && document.querySelector('canvas')?.height===h",arg=[width,height],timeout=args.timeout_ms)
                page.get_by_role("button",name="Тренировка",exact=True).tap(timeout=args.timeout_ms)
                hud(page,"Линия показывает ход шара.")
                wait_frames()
                geometry=page.evaluate("""() => {
                  const menu=document.querySelector('.club-menu'),panel=document.querySelector('.club-hud-panel'),
                        power=document.querySelector('[aria-label="Сила удара"]'),
                        info=document.querySelector('.club-info-toggle'),pips=document.querySelector('#club-score-details'),
                        cameras=[...document.querySelectorAll('.club-camera-controls button')];
                  if(!menu||!panel||!power||!info||!pips||cameras.length!==2)return null;
                  const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
                  const M=box(menu),H=box(panel),P=box(power),I=box(info);
                  const points=(b)=>[[b.x+b.width/2,b.y+b.height/2],[b.x+b.width*.25,b.y+b.height*.25],
                   [b.x+b.width*.75,b.y+b.height*.25],[b.x+b.width*.25,b.y+b.height*.75],[b.x+b.width*.75,b.y+b.height*.75]];
                  const hit=(e,pts)=>pts.map(([x,y])=>{const el=document.elementFromPoint(x,y);return {x,y,hit:!!el&&(el===e||e.contains(el))};});
                  const style=getComputedStyle(panel);
                  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
                  const ctx=canvas.getContext('2d');ctx.fillStyle=style.backgroundColor;ctx.fillRect(0,0,1,1);
                  const alpha=ctx.getImageData(0,0,1,1).data[3]/255;
                  let effectiveOpacity=1;for(let e=panel;e;e=e.parentElement)effectiveOpacity*=Number(getComputedStyle(e).opacity);
                  const label=[...power.querySelectorAll('span')].find(e=>e.textContent.trim()==='Сила');
                  let labelInfo=null;
                  if(label){const bg=getComputedStyle(label).backgroundColor;ctx.clearRect(0,0,1,1);ctx.fillStyle=bg;ctx.fillRect(0,0,1,1);
                    let opacity=1;for(let e=label;e;e=e.parentElement)opacity*=Number(getComputedStyle(e).opacity);
                    labelInfo={background:bg,alpha:ctx.getImageData(0,0,1,1).data[3]/255,opacity,...box(label)};}
                  return {menu:M,hud:H,power:P,menu_hit_tests:hit(menu,points(M)),
                   power_hit_tests:hit(power,[[P.x+P.width/2,P.y+P.height/2],[P.x+P.width/2,P.y+8],[P.x+P.width/2,P.bottom-8]]),
                   camera_buttons:cameras.map(e=>({label:e.textContent.trim(),...box(e),hit_tests:hit(e,points(box(e)))})),
                   info:{...I,visible:I.width>0&&I.height>0,expanded:info.getAttribute('aria-expanded'),controls:info.getAttribute('aria-controls'),hit_tests:I.width>0?hit(info,points(I)):[]},
                   pips_display:getComputedStyle(pips).display,
                   background:style.backgroundColor,background_alpha:alpha,power_label:labelInfo,
                   opacity:effectiveOpacity,document_width:document.documentElement.scrollWidth,
                   document_height:document.documentElement.scrollHeight,
                   menu_in_secondary_scroller:!!menu.closest('.club-footer-actions')};
                }""")
                if not geometry:raise AssertionError("Missing HUD, Menu, camera, Info or PowerPull")
                entry.update(geometry)
                def in_view(box):return box["x"]>=-0.1 and box["y"]>=-0.1 and box["right"]<=width+0.1 and box["bottom"]<=height+0.1
                def min_touch(box):return box["width"]>=44 and box["height"]>=44
                menu=geometry["menu"];power=geometry["power"];limit=compact_hud_limit(width,height)
                entry["hud_bottom_target"]=limit
                entry["checks"]={
                  "menu_inside_viewport":in_view(menu),
                  "menu_min_44x44":min_touch(menu),
                  "menu_hit_points":all(v["hit"] for v in geometry["menu_hit_tests"]),
                  "menu_not_in_secondary_scroller":not geometry["menu_in_secondary_scroller"],
                  "hud_opaque":geometry["background_alpha"]==1 and geometry["opacity"]==1,
                  "power_inside_viewport":in_view(power),
                  "power_min_44x44":min_touch(power),
                  "power_hit_points":all(v["hit"] for v in geometry["power_hit_tests"]),
                  "power_label_opaque":bool(geometry["power_label"]) and geometry["power_label"]["alpha"]==1 and geometry["power_label"]["opacity"]==1,
                  "camera_buttons_44x44":all(min_touch(c) and in_view(c) and all(v["hit"] for v in c["hit_tests"]) for c in geometry["camera_buttons"]),
                  "no_horizontal_overflow":geometry["document_width"]==width,
                }
                if limit is not None:entry["checks"]["compact_hud_bottom_target"]=geometry["hud"]["bottom"]<=limit+0.1
                snap(page,f"layout-{width}x{height}.png")
                info=page.locator(".club-info-toggle");pips=page.locator("#club-score-details")
                if limit is not None:
                    I=geometry["info"]
                    entry["checks"]["info_accessible_initial"]=I["visible"] and in_view(I) and min_touch(I) and all(v["hit"] for v in I["hit_tests"]) and I["expanded"]=="false" and I["controls"]=="club-score-details" and geometry["pips_display"]=="none"
                    if entry["checks"]["info_accessible_initial"]:
                        take_touches()
                        page.touchscreen.tap(I["x"]+I["width"]/2,I["y"]+I["height"]/2)
                        pips.wait_for(state="visible",timeout=min(args.timeout_ms,5000))
                        events=take_touches();entry["info_open_events"]=events
                        entry["checks"]["info_trusted_open"]=tapped(events,"info") and info.get_attribute("aria-expanded")=="true" and pips.is_visible()
                        expect_modal=(width>height and height<=430) or (width<=430 and height<=500)
                        if expect_modal:
                            # Product intentionally moves the secondary tools/score into a native modal; a table behind it is NOT deemed readable.
                            dialog=page.get_by_role("dialog",name="Информация и инструменты",exact=True)
                            dialog.wait_for(state="visible",timeout=args.timeout_ms)
                            entry["details_mode"]="native-modal"
                            entry["checks"]["details_native_modal"]=dialog.evaluate("e=>e.matches(':modal')&&e.contains(document.activeElement)")
                            score=[]
                            for name,ids in [("Сплошные шары",range(1,8)),("Полосатые шары",range(9,16))]:
                                group=dialog.get_by_role("group",name=name,exact=True)
                                assert group.is_visible()
                                score.extend([group.get_by_role("img",name=f"Шар {n}, на столе",exact=True).is_visible() for n in ids])
                            entry["checks"]["all_14_score_pips_visible"]=len(score)==14 and all(score)
                            tools=[]
                            for tool in ("Назад","Повтор","Подсказка 20 очков","Снова"):
                                ctl=dialog.get_by_role("button",name=tool,exact=True)
                                tools.append({"label":tool,**hit_control(ctl,width,height)})
                            entry["modal_tools"]=tools
                            entry["checks"]["all_tools_accessible_44px"]=all(t["min_44"] and t["inside"] and t["hit"] for t in tools)
                            entry["checks"]["shoot_controls_blocked"]=(page.locator('[aria-label="Сила удара"]').get_attribute("aria-disabled")=="true")
                            # Native modal focus is proven before intentionally focusing its blank dialog and exercising a game keyboard shortcut.
                            dialog.focus();page.keyboard.press("Space");wait_frames(2)
                            entry["checks"]["modal_space_no_shot"]=dialog.is_visible() and page.evaluate("window.__dalveter.phase==='aim'&&document.querySelector('#dv-power').style.transform==='scaleY(0)'&&document.activeElement.closest('dialog:modal')!==null")
                            close=dialog.get_by_role("button",name="К столу",exact=True);bb=hit_control(close,width,height);entry["modal_close"]=bb
                            assert bb["min_44"] and bb["inside"] and bb["hit"]
                            snap(page,f"layout-info-{width}x{height}.png")
                            take_touches();page.touchscreen.tap(bb["x"]+bb["width"]/2,bb["y"]+bb["height"]/2)
                            dialog.wait_for(state="hidden",timeout=args.timeout_ms);pips.wait_for(state="hidden",timeout=args.timeout_ms)
                            page.wait_for_function("document.activeElement===document.querySelector('.club-info-toggle')",timeout=args.timeout_ms)
                            wait_frames();events=take_touches();entry["info_close_events"]=events
                            entry["checks"]["info_trusted_close"]=tapped(events,"modal-close") and info.get_attribute("aria-expanded")=="false" and not pips.is_visible()
                            entry["checks"]["focus_restored"]=page.evaluate("document.activeElement===document.querySelector('.club-info-toggle')")
                            camera_result=sample(page,width,height);entry["modal_closed_table"]=camera_result
                            entry["checks"]["table_clear_after_modal_close"]=camera_result["ok"]
                            entry["checks"]["controls_restored_after_modal"]=page.locator('[aria-label="Сила удара"]').get_attribute("aria-disabled")=="false"
                            snap(page,f"layout-info-closed-{width}x{height}.png")
                        else:
                            entry["details_mode"]="inline"
                            entry["checks"]["details_not_modal"]=not page.locator(".club-details-dialog:modal").count()
                            entry["pips_power_expanded"]=pips_and_power()
                            entry["checks"]["expanded_pips_no_power_overlap"]=pips_clear(entry["pips_power_expanded"])
                            snap(page,f"layout-info-{width}x{height}.png")
                            close=info.bounding_box();assert close
                            page.touchscreen.tap(close["x"]+close["width"]/2,close["y"]+close["height"]/2)
                            pips.wait_for(state="hidden",timeout=min(args.timeout_ms,5000))
                            events=take_touches();entry["info_close_events"]=events
                            entry["checks"]["info_trusted_close"]=tapped(events,"info") and info.get_attribute("aria-expanded")=="false" and not pips.is_visible()
                    else:entry["checks"]["info_trusted_open"]=entry["checks"]["info_trusted_close"]=entry["checks"]["expanded_pips_no_power_overlap"]=False
                else:
                    entry["checks"]["desktop_pips_visible_info_hidden"]=not geometry["info"]["visible"] and geometry["pips_display"]!="none" and pips.is_visible()
                    entry["pips_power_expanded"]=pips_and_power()
                    entry["checks"]["expanded_pips_no_power_overlap"]=pips_clear(entry["pips_power_expanded"])
                mid=geometry["menu_hit_tests"][0]
                if mid["hit"] and in_view(menu):
                    take_touches()
                    page.touchscreen.tap(mid["x"],mid["y"])
                    page.get_by_role("button",name="Тренировка",exact=True).wait_for(timeout=args.timeout_ms)
                    events=take_touches();entry["menu_input_events"]=events
                    entry["checks"]["trusted_menu_returns"]=tapped(events,"menu")
                else:entry["checks"]["trusted_menu_returns"]=False
                entry["status"]="PASS" if all(entry["checks"].values()) else "FAIL"
                if entry["status"]=="PASS":mark(f"layout {width}x{height}: compact HUD, camera, Info, bounded power and trusted Menu")
                else:
                    report["findings"].append(f"Layout failure {width}x{height}: {[k for k,v in entry['checks'].items() if not v]}")
                    print("FAIL",width,height,entry["checks"],flush=True)
            except Exception as exc:
                entry["status"]="FAIL";entry["failure"]=clean(exc)
                report["findings"].append(f"Layout {width}x{height}: {entry['failure']}")
            finally:
                save()
                if not page.get_by_role("button",name="Тренировка",exact=True).count():
                    page.reload(wait_until="domcontentloaded",timeout=args.timeout_ms)
                    page.get_by_role("button",name="Тренировка",exact=True).wait_for(timeout=args.timeout_ms)
                    setup_touch()
        # Extremely small logical landscape cannot promise readable simultaneous play: verify the intentional honest fallback instead.
        entry={"viewport":{"width":422,"height":195},"details_mode":"explicit-constrained","checks":{}}
        measurements.append(entry);save()
        try:
            page.set_viewport_size({"width":422,"height":195});wait_frames()
            page.get_by_role("button",name="Тренировка",exact=True).tap(timeout=args.timeout_ms)
            d=page.get_by_role("dialog",name="Недостаточно места для стола",exact=True);d.wait_for(state="visible",timeout=args.timeout_ms)
            entry["checks"]["constrained_real_modal_focus"]=d.evaluate("e=>e.matches(':modal')&&e.contains(document.activeElement)")
            entry["checks"]["constrained_explains_resize"]=d.get_by_text("Партия не сбрасывается.",exact=False).is_visible()
            entry["checks"]["constrained_shoot_blocked"]=page.locator('[aria-label="Сила удара"]').get_attribute("aria-disabled")=="true"
            bb=hit_control(d.get_by_role("button",name="Меню",exact=True),422,195);entry["constrained_menu"]=bb
            entry["checks"]["constrained_menu_44px"]=bb["min_44"] and bb["inside"] and bb["hit"]
            snap(page,"layout-constrained-422x195.png")
            profile=page.evaluate("localStorage.getItem('dalveter-billiard-v1')")
            page.set_viewport_size({"width":390,"height":422});d.wait_for(state="hidden",timeout=args.timeout_ms);wait_frames()
            entry["checks"]["recover_without_profile_or_phase_change"]=page.evaluate("v=>window.__dalveter.phase==='aim'&&localStorage.getItem('dalveter-billiard-v1')===v",profile)
            cam=sample(page,390,422);entry["constrained_recovered_table"]=cam;entry["checks"]["recovered_table_clear"]=cam["ok"]
            page.set_viewport_size({"width":422,"height":195});d.wait_for(state="visible",timeout=args.timeout_ms);wait_frames()
            bb=hit_control(d.get_by_role("button",name="Меню",exact=True),422,195);take_touches();page.touchscreen.tap(bb["x"]+bb["width"]/2,bb["y"]+bb["height"]/2)
            page.get_by_role("button",name="Тренировка",exact=True).wait_for(timeout=args.timeout_ms);entry["checks"]["constrained_trusted_menu_returns"]=tapped(take_touches(),"constrained-menu")
            entry["status"]="PASS" if all(entry["checks"].values()) else "FAIL"
            if entry["status"]=="PASS":mark("422x195 honest constrained fallback; 44px menu, resume on resize, no false playability claim")
            else:report["findings"].append("Constrained layout failed: "+str(entry["checks"]))
        except Exception as exc:
            entry["status"]="FAIL";entry["failure"]=clean(exc);report["findings"].append("Constrained layout: "+entry["failure"])
        finally:save()
        page.set_viewport_size({"width":390,"height":844});game_ready(page)
        return all(entry["status"]=="PASS" for entry in measurements)

    def event_records(page,name):
        ev=page.evaluate("() => window.__smokeEvents.splice(0)")
        report["input_events"].append({"step":name,"events":ev});save();return ev
    def trusted(ev,typ,target):
        if not any(e["type"]==typ and e["trusted"] and e["pointer"]=="touch" and e["target"]==target for e in ev):
            raise AssertionError(f"Missing trusted touch {typ} on {target}")
    def touch(cdp,typ,x=None,y=None):
        cdp.send("Input.dispatchTouchEvent",{"type":typ,"touchPoints":[] if x is None else [{"x":x,"y":y,"id":1}]})
    def charge(page,threshold):
        page.wait_for_function("(v) => Number.parseFloat(document.querySelector('#dv-power').style.transform.slice(7))>v",
                               arg=threshold,timeout=args.timeout_ms)
    def zero(page):
        page.wait_for_function("() => document.querySelector('#dv-power')?.style.transform==='scaleY(0)'",timeout=args.timeout_ms)
    def attach(page,label):
        page.on("pageerror",lambda e: report["errors"].append(label+": "+clean(e)))
        page.on("console",lambda msg: report["errors"].append(label+": "+clean(msg.text)) if msg.type=="error" else None)
    def external(r):
        if not r.url.startswith(origin+"/"):
            url=urlsplit(r.url);report["external_requests"].append(f"{url.scheme}://{url.hostname or '<other>'}")
    try:
        with sync_playwright() as pw:
            with pw.chromium.launch(executable_path=str(args.runtime/"chromium-headless-shell"),headless=True,
                 args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]) as browser:
                if browser.version!=pin["browser_version"]:
                    raise ValueError("Unexpected browser runtime version")
                ctx=browser.new_context(viewport=report["viewport"],device_scale_factor=1,locale="ru-RU",
                                        is_mobile=True,has_touch=True,reduced_motion="reduce")
                ctx.route("**/*",lambda route:route.continue_() if route.request.url.startswith(origin+"/") else route.abort())
                ctx.on("request",external)
                # Observe the actual production camera matrices uploaded to WebGL; no game state or transform writes.
                ctx.add_init_script(CAPTURE)
                page=ctx.new_page();attach(page,"online")
                page.goto(origin+"/",wait_until="networkidle",timeout=args.timeout_ms)
                report["renderer_online"]=game_ready(page);mark("online WebGL2")
                page.wait_for_function("async () => !!(await navigator.serviceWorker.getRegistration())?.active",timeout=args.timeout_ms)
                cache=page.evaluate("""async () => {const r=[];for(const name of await caches.keys()){
                  const c=await caches.open(name);const files=[];for(const k of await c.keys()){
                    const b=await (await c.match(k)).arrayBuffer();const sha256=Array.from(new Uint8Array(
                    await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
                    files.push({path:new URL(k.url).pathname.slice(1),bytes:b.byteLength,sha256});}
                  r.push({name,files});}return r;}""")
                expected=sorted((a["path"],a["bytes"],a["sha256"]) for a in manifest["assets"])
                actual=sorted((a["path"],a["bytes"],a["sha256"]) for a in cache[0]["files"])
                if len(cache)!=1 or actual!=expected:
                    raise AssertionError("Browser cache differed from manifest")
                report["cache_info"]=[{"files":cache[0]["files"]}]
                mark("worker installed; every browser-cached byte hash matches manifest")
                response=page.reload(wait_until="networkidle",timeout=args.timeout_ms)
                assert response and response.from_service_worker
                game_ready(page);assert page.evaluate("!!navigator.serviceWorker.controller")
                mark("controlled online reload from service worker")
                ctx.set_offline(True);server.shutdown();server.server_close();running=False;n=len(req)
                response=page.reload(wait_until="domcontentloaded",timeout=args.timeout_ms)
                assert response and response.from_service_worker and not page.evaluate("navigator.onLine")
                report["renderer_offline_reload"]=game_ready(page);mark("offline reload with HTTP server stopped")
                page.close()
                page=ctx.new_page();attach(page,"offline")
                response=page.goto(origin+"/",wait_until="domcontentloaded",timeout=args.timeout_ms)
                assert response and response.from_service_worker and not page.evaluate("navigator.onLine")
                report["renderer_offline_new_tab"]=game_ready(page);assert len(req)==n
                report["http_requests_before_offline"]=n;mark("offline new tab after closing previous tab")
                snap(page,"offline-new-tab.png")
                layout_ok=layout_matrix(page) if args.layout_matrix else True
                # Observe trusted input events only; never inject or mutate game state.
                page.evaluate("""() => {window.__smokeEvents=[];for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])
                  addEventListener(type, ev=>{const el=ev.target instanceof Element?ev.target:null;
                  const target=el?.closest('canvas')?'canvas':el?.closest('[aria-label="Сила удара"]')?'power':null;
                  if(target)window.__smokeEvents.push({type:ev.type,trusted:ev.isTrusted,pointer:ev.pointerType,target,x:ev.clientX,y:ev.clientY});},true);}""")
                page.get_by_role("button",name="Девятка",exact=True).tap(timeout=args.timeout_ms)
                hud(page,"Биток в доме. Первым бейте единицу.")
                power=page.locator('[aria-label="Сила удара"]')
                assert power.get_attribute("aria-disabled")=="true"
                legacy_banner=page.locator(".foul-banner")
                notices=page.locator('[role="status"]').filter(has_text=re.compile(r"^Фол:"))
                if (legacy_banner.count() and legacy_banner.first.is_visible()) or notices.count():
                    report["findings"].append("Legal nine-ball placement appears in foul banner/status")
                    if args.strict_no_false_foul:
                        raise AssertionError("False foul banner on normal nine-ball placement")
                report["legal_nine_false_foul_absent"]=not ((legacy_banner.count() and legacy_banner.first.is_visible()) or notices.count())
                snap(page,"offline-nine-hand.png")
                # C6 camera fits the currently visible playfield; previous fixed CSS pixels are no longer a proven legal point.
                # Wait for the new hand-layout frame and project legal kitchen points using actual WebGL uniforms.
                frame=page.evaluate("window.__frames")
                page.wait_for_function("n=>window.__frames>=n+3",arg=frame,timeout=args.timeout_ms)
                matrices=page.evaluate("window.getQAMatrices()")
                view=matrices["viewMatrix"]; projection=matrices["projectionMatrix"]
                assert len(view)==len(projection)==16
                def project_hand(wx,wz):
                    # Production rackNine cue starts at x=-0.56, object rack x>=0.56;
                    # these points lie inside the kitchen and clear all rails/jaws and other balls.
                    assert -1.12+.034575<wx<=-.56 and abs(wz)<.56-.034575
                    q=[wx,0,wz,1]
                    for mat in (view,projection): q=[sum(mat[4*i+j]*q[i] for i in range(4)) for j in range(4)]
                    assert q[3]>0
                    u=(1+q[0]/q[3])*390/2;v=(1-q[1]/q[3])*844/2
                    assert 0<u<390 and 0<v<844
                    assert page.evaluate("([u,v])=>document.elementFromPoint(u,v)?.tagName",[u,v])=="CANVAS"
                    return [u,v]
                x,y=project_hand(-.85,.17);mx,my=project_hand(-.75,.11)
                report["hand_fixture"]={"world_start":[-.85,0,.17],"world_move":[-.75,0,.11],"css_start":[x,y],"css_move":[mx,my],"canvas_hit_both":True,"matrix_source":"production WebGL uniforms", "view_matrix":view,"projection_matrix":projection}
                save();cdp=ctx.new_cdp_session(page)
                event_records(page,"reset");touch(cdp,"touchStart",x,y);touch(cdp,"touchMove",mx,my);touch(cdp,"touchCancel")
                ev=event_records(page,"hand-cancel");trusted(ev,"pointerdown","canvas");trusted(ev,"pointercancel","canvas")
                hud(page,"Биток в доме. Первым бейте единицу.");assert power.get_attribute("aria-disabled")=="true"
                mark("trusted touch cancel leaves ball-in-hand active")
                touch(cdp,"touchStart",x,y);touch(cdp,"touchEnd")
                ev=event_records(page,"hand-release");trusted(ev,"pointerdown","canvas");trusted(ev,"pointerup","canvas")
                hud(page,"Крутите прицел.");assert power.get_attribute("aria-disabled")=="false"
                mark("trusted touch release commits ball-in-hand (positive control)")
                # Camera layout may have changed on transition hand->aim; wait for its rendered coordinate system.
                frame=page.evaluate("window.__frames")
                page.wait_for_function("n=>window.__frames>=n+3",arg=frame,timeout=args.timeout_ms)
                assert not page.evaluate("() => !!document.activeElement?.closest('button,input,textarea,select,a,[contenteditable=true],[role=button]')")
                page.keyboard.down("Space");charge(page,.1)
                page.get_by_role("button",name="От кия",exact=True).focus();page.keyboard.up("Space");zero(page)
                hud(page,"Крутите прицел.");assert power.get_attribute("aria-disabled")=="false"
                mark("charged Space release on UI focus does not shoot")
                bb=power.bounding_box();assert bb;px=bb["x"]+bb["width"]/2;py=bb["y"]+12
                touch(cdp,"touchStart",px,py);touch(cdp,"touchMove",px,py+bb["height"]*.43);charge(page,.3)
                touch(cdp,"touchCancel");ev=event_records(page,"power-cancel")
                trusted(ev,"pointerdown","power");trusted(ev,"pointercancel","power")
                zero(page);hud(page,"Крутите прицел.");assert power.get_attribute("aria-disabled")=="false"
                mark("charged touch cancel resets power without firing");snap(page,"offline-power-cancel.png")
                touch(cdp,"touchStart",px,py);touch(cdp,"touchMove",px,py+bb["height"]*.16);charge(page,.1)
                touch(cdp,"touchEnd");ev=event_records(page,"power-release");trusted(ev,"pointerup","power")
                hud(page,"Шары идут");mark("trusted touch power release fires real offline shot");snap(page,"offline-shot.png")
                page.locator(".club-hud-title, .club-hud-panel > p:first-child").filter(has_text="Ход клуба").wait_for(timeout=args.rival_timeout_ms)
                replay=page.get_by_role("button",name="Повтор",exact=True)
                assert replay.is_disabled();box=replay.bounding_box();assert box
                page.touchscreen.tap(box["x"]+box["width"]/2,box["y"]+box["height"]/2)
                assert not page.locator(".club-hud-title, .club-hud-panel > p:first-child").filter(has_text="Повтор").is_visible()
                mark("rival turn: replay disabled and trusted tap does not trigger it");snap(page,"offline-rival-replay-disabled.png")
                assert len(req)==n
                if not layout_ok: raise AssertionError("One or more requested layout checkpoints failed")
                report["http_requests_after_offline"]=len(req)
                ctx.close()
        if report["errors"] or report["external_requests"]:
            raise AssertionError("Browser errors or external page requests observed")
        report["status"]="PASS"
    except Exception as exc:
        report["status"]="FAIL";report["failure"]=clean(type(exc).__name__+": "+str(exc))
    finally:
        if running: server.shutdown();server.server_close()
        report["http_requests"]=req
        report["screenshots_sha256"]={p.name:digest(p.read_bytes()) for p in sorted(args.output.glob("*.png"))}
        save()
    print(report["status"],len(report["steps"]),"checkpoints")
    if report["status"]!="PASS":
        print(report.get("failure","No further result"));raise SystemExit(1)


if __name__=="__main__":
    main()
