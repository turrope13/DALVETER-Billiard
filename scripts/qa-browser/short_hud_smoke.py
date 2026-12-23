#!/usr/bin/env python3
"""Actual Chromium short-HUD, explicit drawer and constrained-space acceptance.
Uses a pinned trusted dist. 2x logical reflow is not physical Android/native zoom.
"""
import argparse, importlib.metadata, json, sys, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
from camera_quality import CAPTURE, project, rendered, sample

def main():
    if not __debug__: raise RuntimeError('No Python optimization')
    a=argparse.ArgumentParser(description=__doc__)
    for n in ('dist','runtime','output','qa-dir'):a.add_argument('--'+n,required=True,type=Path)
    for n in ('manifest-version','manifest-sha256','worker-sha256'): a.add_argument('--'+n,required=True)
    a.add_argument('--only',choices=['390x422','568x320','844x390','640x360','422x195','landscape','critical'])
    arg=a.parse_args();sys.path.insert(0,str(arg.qa_dir.resolve()))
    from recover_browser import PIN, verify_runtime
    from smoke_browser import digest,verify_dist
    pin=json.loads(PIN.read_text()); verify_runtime(arg.runtime,pin['runtime'])
    assert importlib.metadata.version('playwright')==pin['playwright_version']
    files=verify_dist(arg.dist,arg.manifest_version,arg.manifest_sha256,arg.worker_sha256)
    arg.output.mkdir(parents=True,exist_ok=False)
    report={'status':'IN_PROGRESS','manifest_version':arg.manifest_version,'manifest_sha256':arg.manifest_sha256,'worker_sha256':arg.worker_sha256,
            'browser':pin['browser_version'],'binary_sha256':pin['runtime']['chromium-headless-shell']['sha256'],'cases':[],'errors':[]}
    def save(): (arg.output/'results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    origin='http://127.0.0.1:4173'
    def geometry(p):
        r=sample(p)
        controls=p.evaluate("""() => [...document.querySelectorAll('.club-footer button, .club-spin-pad, [aria-label="Сила удара"], .club-camera-controls button, .club-info-toggle')].filter(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0).map(e=>{
          const b=e.getBoundingClientRect(),at=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
          return {name:e.getAttribute('aria-label')||e.innerText?.trim(),width:b.width,height:b.height,view:b.left>=0&&b.top>=0&&b.right<=innerWidth+.01&&b.bottom<=innerHeight+.01,hit:!!at&&e.contains(at),disabled:e.disabled||e.getAttribute('aria-disabled')==='true'};
        })""")
        r['all_primary_controls']=controls;r['checks']['all_visible_primary_targets_44_hit']=all(c['width']>=44 and c['height']>=44 and c['view'] and (c['hit'] or c['disabled']) for c in controls)
        return r
    def screenshot(p,row,label):
        blob=p.screenshot(timeout=60000);(arg.output/(label+'.png')).write_bytes(blob);row[label+'_sha256']=digest(blob)
    def phase(p):return p.evaluate('window.__dalveter.phase')
    def start(p,label):
        p.get_by_role('button',name=label,exact=True).tap(timeout=60000);p.wait_for_function("['aim','hand'].includes(window.__dalveter.phase)");rendered(p)
    def touch(cdp,kind,xy=None):cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if xy is None else [{'x':xy[0],'y':xy[1],'id':1}]})
    def point(p,x,z):
        w,h=p.viewport_size['width'],p.viewport_size['height']
        q=project(p.evaluate('window.getQAMatrices()'),w,h,x,0,z)[:2]
        assert p.evaluate("([x,y])=>document.elementFromPoint(x,y)?.tagName==='CANVAS'",q),q;return q
    def dialog_targets(p,dlg):
        out=[]
        for button in dlg.locator('button').all():
            button.scroll_into_view_if_needed();box=button.bounding_box();assert box
            at=button.evaluate("(e)=>{const r=e.getBoundingClientRect(),a=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!a&&e.contains(a)}")
            out.append({'name':button.inner_text(),'width':box['width'],'height':box['height'],'hit':at,'inside':box['x']>=0 and box['y']>=0 and box['x']+box['width']<=p.viewport_size['width']+.1 and box['y']+box['height']<=p.viewport_size['height']+.1})
        assert all(t['width']>=44 and t['height']>=44 and t['hit'] and t['inside'] for t in out),out
        return out
    def frozen_input(p,dlg):
        before=phase(p)
        # Native dialog owns focus and prevents game shortcuts reaching table.
        assert dlg.evaluate("e=>e.contains(document.activeElement)"),'focus not restricted to modal'
        dlg.focus();p.keyboard.down('ArrowLeft');p.wait_for_timeout(350);p.keyboard.up('ArrowLeft')
        p.keyboard.down('Space');p.wait_for_timeout(350)
        assert p.evaluate("document.querySelector('#dv-power').style.transform==='scaleY(0)'"),'modal allowed active keyboard charge'
        p.keyboard.up('Space');rendered(p)
        assert phase(p)==before,('modal shortcut changed phase',before,phase(p))
        assert p.evaluate("document.querySelector('#dv-power').style.transform==='scaleY(0)'")
        assert p.evaluate("!!document.querySelector('dialog:modal')"),'unexpected modal close'
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/'chromium-headless-shell'),headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as b:
            assert b.version==pin['browser_version']
            cases=[(390,422,2),(568,320,1),(844,390,1),(640,360,2),(422,195,2)]
            if arg.only=='landscape':cases=[c for c in cases if c[1] in (320,390,360)]
            elif arg.only=='critical':cases=[c for c in cases if c[1] in (422,195)]
            elif arg.only:cases=[c for c in cases if f'{c[0]}x{c[1]}'==arg.only]
            for w,h,dpr in cases:
                with b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,service_workers='block',has_touch=True,reduced_motion='reduce') as ctx:
                    def route(r):
                        if not r.request.url.startswith(origin+'/'):report['errors'].append('external page request blocked');r.abort();return
                        item=files.get(r.request.url[len(origin):]);assert item,'Unverified local asset';r.fulfill(body=item[0],content_type=item[1])
                    ctx.route('**/*',route);ctx.add_init_script(CAPTURE);p=ctx.new_page();p.set_default_timeout(60000)
                    p.on('pageerror',lambda e: report['errors'].append(str(e)[:250]))
                    p.on('console',lambda m: report['errors'].append(m.text[:250]) if m.type=='error' or 'WebGL: INVALID_' in m.text or 'GL_INVALID_' in m.text else None)
                    p.goto(origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>2')
                    start(p,'Тренировка');row={'viewport':[w,h],'dpr':dpr,'status':'IN_PROGRESS'};report['cases'].append(row);save()
                    cdp=ctx.new_cdp_session(p)
                    if h==195:
                        dlg=p.get_by_role('dialog',name='Недостаточно места для стола')
                        dlg.wait_for();assert p.evaluate("!!document.querySelector('dialog:modal')")
                        row['menu_targets']=dialog_targets(p,dlg);assert len(row['menu_targets'])==1
                        frozen_input(p,dlg);p.keyboard.press('Escape');assert dlg.is_visible()
                        assert p.evaluate("document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName!=='CANVAS'")
                        screenshot(p,row,'constrained-422x195')
                        p.evaluate('window.qaIdentity=window.__dalveter')
                        p.set_viewport_size(dict(width=390,height=422));p.wait_for_function("!document.querySelector('dialog:modal')")
                        rendered(p);assert phase(p)=='aim' and p.evaluate('qaIdentity===window.__dalveter')
                        row['recovered_geometry']=geometry(p);assert all(row['recovered_geometry']['checks'].values()),row['recovered_geometry']
                        # Eye pose makes otherwise hidden aim changes observable in the submitted matrix.
                        p.get_by_role('button',name='От кия',exact=True).tap();rendered(p)
                        nudge=p.get_by_role('button',name='Прицел левее').bounding_box()
                        view_before_nudge=p.evaluate('window.getQAMatrices().viewMatrix')
                        touch(cdp,'touchStart',(nudge['x']+nudge['width']/2,nudge['y']+nudge['height']/2))
                        p.wait_for_function("before=>JSON.stringify(before)!==JSON.stringify(window.getQAMatrices().viewMatrix)",arg=view_before_nudge)
                        p.set_viewport_size(dict(width=w,height=h));dlg.wait_for();rendered(p)
                        view_before=p.evaluate('window.getQAMatrices().viewMatrix')
                        p.wait_for_timeout(350);rendered(p)
                        assert view_before==p.evaluate('window.getQAMatrices().viewMatrix'),'old held nudge continued aiming beneath constraint'
                        touch(cdp,'touchEnd')
                        p.wait_for_function("document.querySelector('#club-constrained-layout')?.contains(document.activeElement)",timeout=5000)
                        row['focus_after_stale_touch_release']=p.evaluate("({tag:document.activeElement?.tagName,inside:document.querySelector('#club-constrained-layout')?.contains(document.activeElement)})")
                        row['held_nudge_canceled_on_constraint']=True;save()
                        frozen_input(p,dlg)
                        touch(cdp,'touchStart',(180,90));touch(cdp,'touchMove',(250,120));touch(cdp,'touchEnd');rendered(p)
                        assert phase(p)=='aim' and view_before==p.evaluate('window.getQAMatrices().viewMatrix'),'covered pointer/key changed eye heading'
                        row['no_aim_charge_or_fire_through_modal']=True
                        p.keyboard.press('Escape');assert dlg.is_visible()
                        p.set_viewport_size(dict(width=390,height=422));p.wait_for_function("!document.querySelector('dialog:modal')");rendered(p)
                        assert p.evaluate('qaIdentity===window.__dalveter') and phase(p)=='aim'
                        assert view_before==p.evaluate('window.getQAMatrices().viewMatrix'),'viewport recovery changed cue heading'
                        p.get_by_role('button',name='Сверху',exact=True).tap();rendered(p)
                        # The modal is an input restriction, NOT another engine pause mechanism.
                        power=p.locator('[aria-label="Сила удара"]').bounding_box();xy=(power['x']+power['width']/2,power['y']+8)
                        touch(cdp,'touchStart',xy);touch(cdp,'touchMove',(xy[0],xy[1]+.5*power['height']));touch(cdp,'touchEnd')
                        p.wait_for_function("window.__dalveter.phase==='shot'");elapsed=p.evaluate('window.__dalveter.shotTime')
                        p.set_viewport_size(dict(width=w,height=h));dlg.wait_for();rendered(p,4)
                        elapsed_after=p.evaluate('window.__dalveter.shotTime')
                        assert elapsed_after>elapsed or phase(p)=='aim',(elapsed,elapsed_after,phase(p))
                        row['already_committed_shot_continues']={'before':elapsed,'after':elapsed_after,'phase':phase(p)}
                        dlg.get_by_role('button',name='Меню',exact=True).tap()
                        p.get_by_role('button',name='Тренировка',exact=True).wait_for()
                        row['menu_and_resize_recovery']=True;row['status']='PASS_CONSTRAINED_GUIDANCE'
                        save();print(row['status'],w,h,flush=True);continue
                    row['closed']=geometry(p);screenshot(p,row,f'closed-{w}x{h}');save()
                    print('closed',w,h,round(row['closed']['minimum_ball_css_px'],3),row['closed']['checks'],flush=True)
                    assert all(row['closed']['checks'].values()),row['closed']
                    info=p.get_by_role('button',name='Информация о ходе и шарах')
                    info.tap();dlg=p.get_by_role('dialog',name='Информация и инструменты');dlg.wait_for()
                    assert p.evaluate("!!document.querySelector('dialog:modal')"),'nonmodal info'
                    assert dlg.locator('[role="img"]').count()==14
                    assert 'Линия показывает ход шара.' in dlg.inner_text()
                    row['drawer_targets']=dialog_targets(p,dlg);assert len(row['drawer_targets'])==5
                    screenshot(p,row,f'drawer-{w}x{h}');save()
                    frozen_input(p,dlg)
                    p.keyboard.press('Escape');p.wait_for_function("!document.querySelector('dialog:modal')")
                    p.wait_for_function("document.activeElement===document.querySelector('.club-info-toggle')")
                    row['escape_closes_and_restores_focus']=True
                    info.tap();dlg.wait_for()
                    assert dlg.evaluate("e=>e.contains(document.activeElement)")
                    dlg.get_by_role('button',name='К столу').tap();p.wait_for_function("!document.querySelector('dialog:modal')")
                    rendered(p);row['closed_again']=geometry(p);assert all(row['closed_again']['checks'].values());save()
                    if (w,h)==(568,320):
                        info.tap();dlg.wait_for()
                        p.evaluate("""() => {window.qaContextCanvas=document.querySelector('canvas');window.qaContextRuntime=window.__dalveter;window.qaLoss=qaContextCanvas.getContext('webgl2').getExtension('WEBGL_lose_context');qaLoss.loseContext();}""")
                        p.get_by_text('Партия на паузе',exact=True).wait_for()
                        p.wait_for_function("!document.querySelector('dialog:modal')")
                        p.evaluate('qaLoss.restoreContext()');p.get_by_role('button',name='Продолжить партию').wait_for()
                        p.get_by_role('button',name='Продолжить партию').tap();rendered(p)
                        assert phase(p)=='aim' and p.evaluate('qaContextRuntime===window.__dalveter && qaContextCanvas===document.querySelector("canvas")')
                        assert all(geometry(p)['checks'].values())
                        assert p.evaluate("qaContextCanvas.getContext('webgl2').getError()===0")
                        row['native_gl_pause_dismisses_info_and_resumes']=True;save()

                    # On the shortest playable portrait, test a real charge canceled by opening the native drawer.
                    if (w,h)==(390,422):
                        power=p.locator('[aria-label="Сила удара"]').bounding_box();xy=(power['x']+power['width']/2,power['y']+8)
                        touch(cdp,'touchStart',xy);touch(cdp,'touchMove',(xy[0],xy[1]+.3*power['height']))
                        p.wait_for_function("parseFloat(document.querySelector('#dv-power').style.transform.slice(7))>.2")
                        info.focus();p.keyboard.press('Enter');dlg.wait_for()
                        p.wait_for_function("document.querySelector('#dv-power').style.transform==='scaleY(0)'")
                        touch(cdp,'touchEnd');assert phase(p)=='aim';dlg.get_by_role('button',name='К столу').tap();rendered(p)
                        row['live_charge_canceled']=True
                        p.get_by_role('button',name='Меню',exact=True).tap();start(p,'Двое')
                        instruction=p.locator('.club-hud-essential')
                        assert 'Поставьте биток' in instruction.inner_text()
                        assert instruction.evaluate("e=>e.scrollHeight<=e.clientHeight+1&&getComputedStyle(e).whiteSpace==='normal'"),'placement instruction clipped'
                        row['hand']=geometry(p);screenshot(p,row,'short-hand-390x422')
                        assert row['hand']['checks']['table_visible'] and row['hand']['checks']['ball_at_least_6_css_px'] and row['hand']['checks']['all_visible_primary_targets_44_hit'],row['hand']
                        p.touchscreen.tap(*point(p,-.85,.02));p.wait_for_function("window.__dalveter.phase==='aim'");rendered(p)
                        power=p.locator('[aria-label="Сила удара"]').bounding_box();xy=(power['x']+power['width']/2,power['y']+8)
                        touch(cdp,'touchStart',xy);touch(cdp,'touchMove',(xy[0],xy[1]+.07*power['height']));touch(cdp,'touchEnd')
                        p.get_by_text('Нажмите, когда телефон у соперника').wait_for(timeout=90000)
                        assert phase(p)=='pass' and p.get_by_text('Фол:',exact=False).count()>0
                        screenshot(p,row,'short-visible-foul-pass')
                        p.get_by_text('Нажмите, когда телефон у соперника').tap();p.wait_for_function("window.__dalveter.phase==='hand'");rendered(p)
                        assert p.locator('.club-hud-essential').evaluate("e=>e.scrollHeight<=e.clientHeight+1&&getComputedStyle(e).whiteSpace==='normal'")
                        notice=p.locator('.club-hud-copy [role="status"]')
                        assert notice.is_visible() and notice.inner_text().startswith('Фол:')
                        row['foul_hand']=geometry(p);screenshot(p,row,'short-visible-foul-in-hand')
                        assert row['foul_hand']['checks']['table_visible'] and row['foul_hand']['checks']['ball_at_least_6_css_px'] and row['foul_hand']['checks']['all_visible_primary_targets_44_hit']
                        row['hand_and_real_hotseat_foul']=True
                    row['status']='PASS';save();print('PASS',w,h,flush=True)
        assert not report['errors'],report['errors']
        report['status']='PASS' if len(report['cases'])==len(cases) and all(r['status'] in ['PASS','PASS_CONSTRAINED_GUIDANCE'] for r in report['cases']) else 'FAIL';save()
    except Exception as e:
        report['status']='FAIL';report['failure_type']=type(e).__name__;report['failure_line']=traceback.extract_tb(e.__traceback__)[-1].lineno;report['failure']=str(e)[:1500];save();raise
if __name__=='__main__':main()
