#!/usr/bin/env python3
"""Real Training and persistent Table Menu geometry/input; 320x568 normal and synthetic 2x root font.
No mocked phase, state writes, disabled features or GL hook. Raw rows preserve failures."""
import argparse, importlib.metadata, json, re, sys, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
def main():
    if not __debug__: raise RuntimeError("Run with asserts")
    a=argparse.ArgumentParser(description=__doc__)
    for k in ("dist","runtime","qa-dir","output"):a.add_argument("--"+k,required=True,type=Path)
    for k in ("manifest-version","manifest-sha256","worker-sha256"):a.add_argument("--"+k,required=True)
    arg=a.parse_args();sys.path.insert(0,str(arg.qa_dir.resolve()))
    from recover_browser import PIN,verify_runtime
    from smoke_browser import digest,verify_dist
    pin=json.loads(PIN.read_text());verify_runtime(arg.runtime,pin["runtime"]);assert importlib.metadata.version("playwright")==pin["playwright_version"]
    files=verify_dist(arg.dist,arg.manifest_version,arg.manifest_sha256,arg.worker_sha256)
    arg.output.mkdir(parents=True,exist_ok=False)
    report=dict(status="IN_PROGRESS",manifest_version=arg.manifest_version,manifest_sha256=arg.manifest_sha256,worker_sha256=arg.worker_sha256,browser=pin["browser_version"],binary_sha256=pin["runtime"]["chromium-headless-shell"]["sha256"],probe_sha256=digest(Path(__file__).read_bytes()),cases=[],errors=[])
    def save(): (arg.output/"results.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    save();origin="http://127.0.0.1:4197"
    def shot(p,row,label):
        data=p.screenshot(timeout=60000,scale='css');path=arg.output/(row["id"]+"-"+label+".png");path.write_bytes(data);row.setdefault("screenshots",{})[path.name]=digest(data);save()
    def frames(p,count=2):
        n=p.evaluate('window.__frames');p.wait_for_function('from=>window.__frames>=from+'+str(count),arg=n,timeout=90000)
    def state(p):
        return p.evaluate("""()=>{const el=s=>document.querySelector(s),t=s=>el(s)?.innerText.trim(),can=el('canvas'),gl=can.getContext('webgl2');const coins=[...document.querySelectorAll('.club-compact-coins,header > div:last-child')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>e.innerText.trim());return {phase:el('[data-club-phase]')?.dataset.clubPhase,coins,hud:t('.club-hud-title'),sub:t('.club-hud-sub'),power:el('#dv-power')?.style.transform,quality:el('#club-quality')?.value??null,canvas:{css:[can.clientWidth,can.clientHeight],native:[gl.drawingBufferWidth,gl.drawingBufferHeight]},same_canvas:window.__qaCanvas===can,modal:!!el('dialog:modal')}}""")
    geom=r"""e=>{const box=r=>({x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height});const b=box(e.getBoundingClientRect());const viewport={x:0,y:0,right:innerWidth,bottom:innerHeight};let scrollers=[],p=e.parentElement;while(p){const css=getComputedStyle(p);if(['auto','scroll','hidden','clip'].includes(css.overflowY)||['auto','scroll','hidden','clip'].includes(css.overflowX))scrollers.push({...box(p.getBoundingClientRect()),scrollTop:p.scrollTop,scrollLeft:p.scrollLeft,scrollWidth:p.scrollWidth,clientWidth:p.clientWidth,scrollHeight:p.scrollHeight,clientHeight:p.clientHeight});p=p.parentElement}
        const inside=(a,d)=>a.x>=d.x-.1&&a.right<=d.right+.1&&a.y>=d.y-.1&&a.bottom<=d.bottom+.1;const tw=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n,rects=[];if(e.tagName!=='SELECT'){while(n=tw.nextNode())if(n.textContent.trim()){let r=document.createRange();r.selectNodeContents(n);rects.push(...[...r.getClientRects()].filter(x=>x.width&&x.height).map(box))}}const area=[viewport,...scrollers],hit=e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),css=getComputedStyle(e);
        const facts={tag:e.tagName,button:b,scrollers,text:e.tagName==='SELECT'?e.selectedOptions[0].textContent:e.innerText.trim().replace(/\s+/g,' '),rects,full:area.every(d=>inside(b,d)),glyphs_inside:rects.length>0&&rects.every(r=>[b,...area].every(d=>inside(r,d))),hit,font:css.fontSize};
        if(e.tagName==='SELECT'){let ctx=document.createElement('canvas').getContext('2d');ctx.font=[css.fontStyle,css.fontWeight,css.fontSize,css.fontFamily].join(' ');facts.option_text_width=ctx.measureText(facts.text).width;facts.content_width=e.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);facts.option_wider_than_entire_button=facts.option_text_width>b.width;}
        return facts}"""
    def tab_to(p,ctl,reverse=False,limit=60):
        for i in range(limit):
            if ctl.evaluate("e=>document.activeElement===e"):return i
            p.keyboard.press("Shift+Tab" if reverse else "Tab")
        return None
    def reveal_scroll(p,ctl):
        # Actual wheel input, not locator scrollIntoView; only for vertically clipped menu targets.
        trail=[]
        for _ in range(24):
            g=ctl.evaluate(geom);trail.append(g)
            if g["full"] and g["hit"]: break
            sq=next((x for x in g["scrollers"] if x["scrollHeight"]>x["clientHeight"]+1),None)
            if not sq: break
            diff=g["button"]["bottom"]-sq["bottom"] if g["button"]["bottom"]>sq["bottom"] else g["button"]["y"]-sq["y"]
            if abs(diff)<1:break
            p.mouse.move(max(1,min(319,sq["x"]+sq["width"]/2)),max(1,min(567,sq["y"]+sq["height"]/2)))
            p.mouse.wheel(0,int(diff)+(8 if diff>0 else -8));p.wait_for_timeout(160)
        return trail
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/'chromium-headless-shell'),headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as b:
            assert b.version==pin["browser_version"]
            for scale in (1,2):
                row=dict(id=f"320x568-font{scale*100}",font_scale=scale,status="IN_PROGRESS",flags={});report["cases"].append(row);save();flags=row["flags"]
                with b.new_context(viewport=dict(width=320,height=568),device_scale_factor=1,service_workers='block',has_touch=True,reduced_motion='reduce') as ctx:
                    def route(r):
                        if not r.request.url.startswith(origin+"/"): report['errors'].append('external page request blocked');r.abort();return
                        asset=files.get(r.request.url[len(origin):]);assert asset,'Unverified local asset';r.fulfill(body=asset[0],content_type=asset[1])
                    ctx.route("**/*",route);p=ctx.new_page();p.set_default_timeout(60000)
                    p.on('pageerror',lambda e:report['errors'].append(str(e)[:250]))
                    p.on('console',lambda m:report['errors'].append(m.text[:250]) if m.type=='error' or 'WebGL: INVALID_' in m.text or 'GL_INVALID_' in m.text else None)
                    p.goto(origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>2')
                    p.evaluate("""()=>{window.__qaCanvas=document.querySelector('canvas');window.__qaEvents=[];for(const type of ['change','click'])document.addEventListener(type,e=>{const t=e.target.closest?.('button,select');if(t)window.__qaEvents.push({type,tag:t.tagName,text:t.tagName==='SELECT'?t.value:t.innerText.trim(),trusted:e.isTrusted,detail:e.detail??null})},true)}""")
                    old_root=p.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)")
                    if scale!=1:
                        p.add_style_tag(content=f'html {{font-size:{old_root*scale}px !important;}}')
                        frames(p)
                    row["root_font"]=[old_root,p.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)")]
                    flags["actual_root_font_scale"]=row["root_font"][1]==old_root*scale
                    shot(p,row,"initial-menu")
                    train=p.get_by_role('button',name='Тренировка',exact=True)
                    row['training_tab_steps']=tab_to(p,train);assert row['training_tab_steps'] is not None
                    frames(p,1)
                    g=row['training']=train.evaluate(geom)
                    flags['train_visible_glyph_and_hit_44']=g['full'] and g['glyphs_inside'] and g['hit'] and min(g['button']['width'],g['button']['height'])>=44 and g['text']=='Тренировка'
                    # Verify mode grid avoids glyph overlap with its six sibling buttons, even those out of vertical view.
                    row['mode_grid']=train.evaluate(r'''
                      e=>{const b=r=>({x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height});const controls=[...e.parentElement.querySelectorAll('button')];return {grid:b(e.parentElement.getBoundingClientRect()),items:controls.map(x=>{const r=document.createRange();r.selectNodeContents(x);return {text:x.innerText.trim(),box:b(x.getBoundingClientRect()),glyphs:[...r.getClientRects()].filter(z=>z.width&&z.height).map(b)}})}}
                    ''')
                    flags['mode_grid_has_six_labels_and_no_glyph_spill']=len(row['mode_grid']['items'])==6 and all(item['glyphs'] and all(z['x']>=item['box']['x']-.1 and z['right']<=item['box']['right']+.1 and z['y']>=item['box']['y']-.1 and z['bottom']<=item['box']['bottom']+.1 for z in item['glyphs']) for item in row['mode_grid']['items'])
                    shot(p,row,'training-focus')
                    # Trusted native keyboard start, recorded as one semantic activation; no engine fixture.
                    p.keyboard.press('Enter');p.wait_for_function("document.querySelector('[data-club-phase]')?.dataset.clubPhase==='aim'");frames(p)
                    row['started']=state(p);flags['one_keyboard_start_keeps_260_points']=row['started']['coins']==['260 очков'] and row['started']['phase']=='aim' and row['started']['power']=='scaleY(0)' and row['started']['same_canvas']
                    menu=p.get_by_role('button',name='Меню',exact=True)
                    left=p.get_by_role('button',name='Прицел левее',exact=True)
                    right=p.get_by_role('button',name='Прицел правее',exact=True)
                    spin=p.locator('[aria-label="Винт и оттяжка"]')
                    # Real keyboard focus reaches hint in the rail, then Shift+Tab reaches the dedicated Menu.
                    hint=p.get_by_role('button',name='Подсказка 20 очков',exact=True)
                    row['hint_tab_steps']=tab_to(p,hint);assert row['hint_tab_steps'] is not None;frames(p,1)
                    q=row['hint']=hint.evaluate(geom)
                    flags['hint_action_price_remain_visible_not_spent']=q['text']=='Подсказка 20 очков' and q['full'] and q['glyphs_inside'] and q['hit'] and state(p)['coins']==['260 очков']
                    shot(p,row,'hint-focus')
                    row['menu_shift_tab_steps']=tab_to(p,menu,True);assert row['menu_shift_tab_steps'] is not None;frames(p,1)
                    back=row['back']=menu.evaluate(geom)
                    row['neighbor_targets']={name:loc.evaluate(geom) for name,loc in (('left',left),('right',right),('spin',spin))}
                    flags['back_visible_glyph_and_hit_44']=back['full'] and back['glyphs_inside'] and back['hit'] and min(back['button']['width'],back['button']['height'])>=44 and back['text']=='Меню'
                    flags['three_other_primary_controls_hit_44']=all(m['full'] and m['hit'] and min(m['button']['width'],m['button']['height'])>=44 for m in row['neighbor_targets'].values())
                    box=back['button']
                    row['actual_back_hit_target_at_center']=p.evaluate("r=>{const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {tag:e?.tagName??null,label:e?.closest('button,[aria-label]')?.getAttribute('aria-label')??e?.innerText?.trim()??null,cls:e?.className??null}}",arg=box)
                    shot(p,row,'menu-focus')
                    # Tap actual target centre, even on baseline, without locator's scroll/fallback. Practice contains only virtual points.
                    p.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2);frames(p)
                    row['after_real_touch']=state(p)
                    row['trusted_trace_touch']=p.evaluate('window.__qaEvents')
                    flags['physical_menu_touch_returns_and_preserves_balance']=row['after_real_touch']['phase']=='attract' and row['after_real_touch']['coins']==['260 очков'] and row['after_real_touch']['same_canvas']
                    if not flags['physical_menu_touch_returns_and_preserves_balance']:
                        # Preserve the failed tap evidence; show whether trusted keyboard remains a fallback.
                        shot(p,row,'failed-menu-touch')
                        row['fallback_tab_steps']=tab_to(p,menu)
                        if row['fallback_tab_steps'] is not None:
                            p.keyboard.press('Enter');frames(p,2);row['fallback_keyboard']=state(p)
                    else:
                        # Re-enter via the actual focused Training, then return using the keyboard as independent positive control.
                        row['second_training_tab_steps']=tab_to(p,train);assert row['second_training_tab_steps'] is not None
                        p.keyboard.press('Enter');p.wait_for_function("document.querySelector('[data-club-phase]')?.dataset.clubPhase==='aim'");frames(p)
                        row['second_menu_tab_steps']=tab_to(p,menu);assert row['second_menu_tab_steps'] is not None
                        p.keyboard.press('Enter');frames(p);row['fallback_keyboard']=state(p)
                    flags['keyboard_menu_returns_and_preserves_balance']=row.get('fallback_keyboard',{}).get('phase')=='attract' and row['fallback_keyboard']['coins']==['260 очков'] and row['fallback_keyboard']['same_canvas']
                    row['trusted_trace']=p.evaluate('window.__qaEvents')
                    row['failed']=[k for k,v in flags.items() if not v];row['status']='PASS' if not row['failed'] else 'FAIL';save();shot(p,row,'returned');print(row['id'],row['status'],row['failed'],flush=True)
        report["status"]="PASS" if not report["errors"] and len(report["cases"])==2 and all(r['status']=='PASS' for r in report["cases"]) else "FAIL";save()
    except Exception as e:
        report.update(status="ERROR",exception=type(e).__name__,failure=str(e)[:1000],failure_line=traceback.extract_tb(e.__traceback__)[-1].lineno);save();raise
    return 0 if report["status"]=="PASS" else 1
if __name__=="__main__":sys.exit(main())
