#!/usr/bin/env python3
"""Exercise offline local font faces and WebGL-disabled fallback in real Chromium."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.metadata
import json
from pathlib import Path
import re
import threading
from urllib.parse import urlsplit

from recover_browser import PIN, verify_runtime
from smoke_browser import verify_dist


def expected_disabled_webgl_error(text, disabled):
    # Only the exact known diagnostics from the deliberately disabled test
    # browser; actual console errors in normal mode or other reasons fail.
    return disabled and " ".join(text.split()) in {
        "THREE.WebGLRenderer: A WebGL context could not be created. Reason: disabled by enterprise policy or commandline switch",
        "THREE.WebGLRenderer: Error creating WebGL context.",
        "THREE.WebGLRenderer: THREE.WebGLRenderer: Error creating WebGL context.",
    }


class Loopback:
    """Serve only verified manifest assets, never a filesystem tree."""
    def __init__(self, files):
        self.requests=[]
        requests=self.requests
        class Handler(BaseHTTPRequestHandler):
            def do_GET(handler):
                parsed=urlsplit(handler.path)
                if (handler.headers.get("Host")!=f"127.0.0.1:{handler.server.server_port}"
                    or parsed.scheme or parsed.netloc or parsed.query or parsed.fragment
                    or parsed.path not in files):
                    handler.send_error(404);return
                blob,mime=files[parsed.path]
                requests.append(parsed.path)
                handler.send_response(200)
                handler.send_header("Content-Type",mime)
                handler.send_header("Content-Length",str(len(blob)))
                handler.send_header("Cache-Control","no-store")
                handler.end_headers();handler.wfile.write(blob)
            def log_message(self,*unused): pass
        self.server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
        self.origin=f"http://127.0.0.1:{self.server.server_port}"
        self.running=True
        threading.Thread(target=self.server.serve_forever,daemon=True).start()

    def stop(self):
        if self.running:
            self.server.shutdown();self.server.server_close();self.running=False


def main():
    if not __debug__: raise RuntimeError("Run QA without Python optimization")
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist",type=Path,required=True)
    parser.add_argument("--runtime",type=Path,required=True)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--manifest-version",required=True)
    parser.add_argument("--manifest-sha256",required=True)
    parser.add_argument("--worker-sha256",required=True)
    parser.add_argument("--source-label",required=True)
    parser.add_argument("--timeout-ms",type=int,default=45000)
    args=parser.parse_args()
    if args.output.exists() or args.output.is_symlink(): raise ValueError("New output directory required")
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,100}",args.source_label): raise ValueError("Short source label required")
    if not 1000<=args.timeout_ms<=180000: raise ValueError("Invalid timeout")
    pin=json.loads(PIN.read_text());verify_runtime(args.runtime,pin["runtime"])
    if importlib.metadata.version("playwright")!=pin["playwright_version"]: raise ValueError("Unexpected Playwright version")
    from playwright.sync_api import sync_playwright
    files=verify_dist(args.dist,args.manifest_version,args.manifest_sha256,args.worker_sha256)
    manifest=json.loads(files["/offline-assets.json"][0])
    font_assets=[a for a in manifest["assets"] if a["path"].endswith(".woff2")]
    assert len(font_assets)==2,"Expected both local font assets"
    args.output.mkdir(parents=True)
    report={"status":"IN_PROGRESS","source_label":args.source_label,"source_label_is_caller_supplied":True,
            "manifest_version":args.manifest_version,"manifest_sha256":args.manifest_sha256,
            "worker_sha256":args.worker_sha256,"browser":"Chromium "+pin["browser_version"],
            "viewport":{"width":390,"height":844},"synthetic_mobile_not_physical_android":True,
            "steps":[],"external_requests":[],"unexpected_errors":[],"expected_webgl_errors":[],"media_schemes":[]}
    def save(): (args.output/"results.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    def mark(s):report["steps"].append(s);save();print("PASS",s,flush=True)
    def clean(s):
        s=str(s)
        for p in (args.dist,args.runtime,args.output,Path.home()):
            full=str(p.resolve())
            if full not in ("/","."):s=s.replace(full,"<local>")
        return s
    def snap(page,name):page.screenshot(path=str(args.output/name),timeout=args.timeout_ms)
    def context(browser,service):
        ctx=browser.new_context(viewport=report["viewport"],device_scale_factor=1,locale="ru-RU",
                                is_mobile=True,has_touch=True,reduced_motion="reduce")
        ctx.route("**/*",lambda route:route.continue_() if route.request.url.startswith(service.origin+"/") else route.abort())
        def external(r):
            if not r.url.startswith(service.origin+"/"):
                u=urlsplit(r.url);report["external_requests"].append(f"{u.scheme}://{u.hostname or '<other>'}")
        ctx.on("request",external);return ctx
    def attach(page,label,disabled=False):
        page.on("pageerror",lambda e:report["unexpected_errors"].append(label+": "+clean(e)))
        def console(msg):
            if msg.type!="error":return
            text=clean(msg.text)
            if expected_disabled_webgl_error(text,disabled):
                report["expected_webgl_errors"].append(text)
            else: report["unexpected_errors"].append(label+": "+text)
        page.on("console",console)
    def menu_ready(page):
        page.get_by_role("button",name="Тренировка",exact=True).wait_for(timeout=args.timeout_ms)
        page.wait_for_function("() => document.querySelector('canvas')?.width===390 && document.querySelector('canvas')?.height===844",timeout=args.timeout_ms)
    def fallback_ready(page):
        page.get_by_text("3D-графика не запустилась",exact=True).wait_for(timeout=args.timeout_ms)
        page.get_by_text("Проверьте поддержку WebGL 2 или попробуйте перезапустить стол.",exact=True).wait_for(timeout=args.timeout_ms)
        retry=page.get_by_role("button",name="Повторить запуск",exact=True)
        assert retry.is_visible() and retry.is_enabled()
        assert page.evaluate("() => document.querySelector('canvas').getContext('webgl2')===null")
        return retry
    def wait_worker(page):
        page.wait_for_function("async () => !!(await navigator.serviceWorker.getRegistration())?.active",timeout=args.timeout_ms)
    def font_status(page):
        page.wait_for_function("""() => ['Manrope','Cormorant Garamond'].every(name=>
          [...document.fonts].some(f=>f.family.replace(/['"]/g,'')===name && f.status==='loaded'))""",timeout=args.timeout_ms)
        faces=page.evaluate("""async () => {const specs=[
          {name:'Manrope',font:'700 52px Manrope',text:'Бильярд 0123456789'},
          {name:'Cormorant Garamond',font:'600 54px "Cormorant Garamond"',text:'DALVETER Тренировка'}];
          return await Promise.all(specs.map(async x=>({name:x.name,
            checked:document.fonts.check(x.font,x.text),
            matches:(await document.fonts.load(x.font,x.text)).map(f=>({family:f.family.replace(/['"]/g,''),status:f.status}))})));}""")
        assert all(x["checked"] and any(f["family"]==x["name"] and f["status"]=="loaded" for f in x["matches"]) for x in faces)
        return faces
    def actual_fonts(ctx,page):
        cdp=ctx.new_cdp_session(page)
        cdp.send("DOM.enable");cdp.send("CSS.enable")
        root=cdp.send("DOM.getDocument")["root"]["nodeId"]
        observed={}
        for name,selector in [("Cormorant Garamond",".club-hud-title, .club-hud-panel > p:first-child"),("Manrope",".club-hud-sub, .club-hud-panel > p.max-w-sm")]:
            node=cdp.send("DOM.querySelector",{"nodeId":root,"selector":selector})["nodeId"]
            assert node,f"Missing {name} visible text node"
            fonts=cdp.send("CSS.getPlatformFontsForNode",{"nodeId":node})["fonts"]
            assert any(f["isCustomFont"] and name.lower().replace(" ","") in f["familyName"].lower().replace(" ","") and f["glyphCount"]>0 for f in fonts),fonts
            observed[name]=fonts
        cdp.detach();return observed
    active=[]
    try:
        with sync_playwright() as pw:
            common=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]
            service=Loopback(files);active.append(service)
            with pw.chromium.launch(executable_path=str(args.runtime/"chromium-headless-shell"),headless=True,args=common) as browser:
                assert browser.version==pin["browser_version"]
                ctx=context(browser,service);page=ctx.new_page();attach(page,"online")
                page.goto(service.origin+"/",wait_until="networkidle",timeout=args.timeout_ms)
                menu_ready(page);wait_worker(page)
                cache_fonts=page.evaluate("""async () => {const c=await caches.open((await caches.keys())[0]);
                 const r=[];for(const k of await c.keys()){const path=new URL(k.url).pathname.slice(1);if(!path.endsWith('.woff2'))continue;
                 const b=await (await c.match(k)).arrayBuffer();const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');r.push({path,bytes:b.byteLength,sha256});}return r;}""")
                assert sorted((a["path"],a["bytes"],a["sha256"]) for a in cache_fonts)==sorted((a["path"],a["bytes"],a["sha256"]) for a in font_assets)
                report["font_cache"]=cache_fonts;mark("both WOFF2 cache bytes match pinned manifest")
                response=page.reload(wait_until="networkidle",timeout=args.timeout_ms)
                assert response and response.from_service_worker
                menu_ready(page);ctx.set_offline(True);service.stop();n=len(service.requests);page.close()
                page=ctx.new_page();attach(page,"offline")
                response=page.goto(service.origin+"/",wait_until="domcontentloaded",timeout=args.timeout_ms)
                assert response and response.from_service_worker and not page.evaluate("navigator.onLine")
                menu_ready(page);report["font_faces_offline"]=font_status(page)
                mark("both local FontFace entries loaded in new offline tab, FontFaceSet.check + load true")
                for scheme in ("light","dark"):
                    page.emulate_media(color_scheme=scheme,reduced_motion="reduce")
                    page.get_by_role("button",name="Тренировка",exact=True).tap(timeout=args.timeout_ms)
                    page.locator("p.max-w-sm.text-sm.text-muted").filter(has_text="Линия показывает ход шара.").wait_for(timeout=args.timeout_ms)
                    fonts=font_status(page);platform_fonts=actual_fonts(ctx,page)
                    style=page.evaluate("""() => ({matchesLight:matchMedia('(prefers-color-scheme: light)').matches,
                      matchesDark:matchMedia('(prefers-color-scheme: dark)').matches,
                      bodyBackground:getComputedStyle(document.body).backgroundColor,
                      hudBackground:getComputedStyle(document.querySelector('.club-hud-panel')).backgroundColor,
                      headingFamily:getComputedStyle(document.querySelector('.club-hud-title, .club-hud-panel > p:first-child')).fontFamily,
                      paragraphFamily:getComputedStyle(document.querySelector('.club-hud-sub, .club-hud-panel > p.max-w-sm')).fontFamily})""")
                    assert style["matchesLight"]==(scheme=="light") and style["matchesDark"]==(scheme=="dark")
                    report["media_schemes"].append({"scheme":scheme,"computed":style,"font_faces":fonts,"platform_glyph_fonts":platform_fonts})
                    snap(page,f"offline-fonts-{scheme}.png");mark(f"offline {scheme} browser media: actual custom Cyrillic glyph fonts in HUD")
                    page.locator(".club-menu").tap(timeout=args.timeout_ms)
                    page.get_by_role("button",name="Тренировка",exact=True).wait_for(timeout=args.timeout_ms)
                assert len(service.requests)==n
                report["font_http_before_after_offline"]=[n,len(service.requests)]
                report["fixed_palette_in_both_media_schemes"]=report["media_schemes"][0]["computed"]["hudBackground"]==report["media_schemes"][1]["computed"]["hudBackground"]
                ctx.close()
            # A separate fresh browser process truly disables WebGL; no game-state patching.
            service=Loopback(files);active.append(service)
            with pw.chromium.launch(executable_path=str(args.runtime/"chromium-headless-shell"),headless=True,
                 args=common+["--disable-webgl","--disable-webgl2"]) as browser:
                ctx=context(browser,service);page=ctx.new_page();attach(page,"webgl-disabled-online",True)
                page.goto(service.origin+"/",wait_until="networkidle",timeout=args.timeout_ms)
                fallback_ready(page);snap(page,"webgl-disabled-online.png");mark("WebGL2 disabled: localized fallback and enabled retry visible")
                wait_worker(page);response=page.reload(wait_until="networkidle",timeout=args.timeout_ms)
                assert response and response.from_service_worker
                fallback_ready(page);ctx.set_offline(True);service.stop();n=len(service.requests);page.close()
                page=ctx.new_page(); attach(page,"webgl-disabled-offline",True)
                response=page.goto(service.origin+"/",wait_until="domcontentloaded",timeout=args.timeout_ms)
                assert response and response.from_service_worker and not page.evaluate("navigator.onLine")
                retry=fallback_ready(page)
                mark("localized WebGL-disabled fallback works in new offline tab")
                page.evaluate("""() => {window.__oldCanvas=document.querySelector('canvas');window.__retryTouch=[];
                 document.addEventListener('pointerup',e=>{if(e.target instanceof Element && e.target.closest('button')?.textContent?.trim()==='Повторить запуск')
                   window.__retryTouch.push({trusted:e.isTrusted,pointer:e.pointerType})},true)}""")
                box=retry.bounding_box();assert box and box["width"]>=44 and box["height"]>=44
                x,y=box["x"]+box["width"]/2,box["y"]+box["height"]/2
                assert page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('button')?.textContent?.trim()==='Повторить запуск'",[x,y])
                page.touchscreen.tap(x,y)
                page.wait_for_function("() => document.querySelector('canvas')!==window.__oldCanvas",timeout=args.timeout_ms)
                fallback_ready(page)
                events=page.evaluate("window.__retryTouch");assert any(e["trusted"] and e["pointer"]=="touch" for e in events)
                report["retry_events"]=events
                snap(page,"webgl-disabled-offline-retry.png");mark("trusted retry creates a new canvas; remains localized fallback while WebGL disabled")
                assert len(service.requests)==n;report["fallback_http_before_after_offline"]=[n,len(service.requests)]
                ctx.close()
        if report["external_requests"] or report["unexpected_errors"]:
            raise AssertionError("Unexpected external requests or JS/console errors")
        report["status"]="PASS"
    except Exception as exc:
        report["status"]="FAIL";report["failure"]=clean(type(exc).__name__+": "+str(exc))
    finally:
        for service in active:service.stop()
        report["screenshots_sha256"]={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(args.output.glob("*.png"))}
        save()
    print(report["status"],len(report["steps"]),"checkpoints")
    if report["status"]!="PASS":print(report.get("failure"));raise SystemExit(1)


if __name__=="__main__":
    main()
