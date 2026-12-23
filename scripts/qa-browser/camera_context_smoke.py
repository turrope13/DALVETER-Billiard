#!/usr/bin/env python3
"""C6 combined camera + native GL recovery gate against exact trusted build.
No game state injection. Real touch, keyboard, viewport, native WEBGL_lose_context.
Run normal active_context_smoke.py and camera_smoke.py separately too.
"""
import argparse, importlib.metadata, json, math, sys, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
from camera_quality import CAPTURE, project, rendered, sample

FIRST_DRAW = """(() => {
  // Probe the first qualifying actual table draw after native restore, before
  // requestAnimationFrame can repair a stale projection. PMREM/shadow draws are
  // excluded by requiring the table lens, current aspect and camera geometry.
  const p=WebGL2RenderingContext.prototype;
  for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
    const original=p[name];p[name]=function(...args){
      const o=window.qaFirstDraw;
      if(o?.armed&&!o.first&&this===window.nativeQA?.gl){
        const m=window.getQAMatrices(),P=m.projectionMatrix,V=m.viewMatrix;
        if(P&&V&&P[11]===-1){
          const fov=2*Math.atan(1/P[5])*180/Math.PI;
          if(Math.abs(fov-o.fov)<.02) o.first={projectionMatrix:P.slice(),viewMatrix:V.slice(),frame:window.__frames,aspect:P[5]/P[0],paused:!!document.querySelector('[inert]')};
        }
      }
      return original.apply(this,args);
    };
  }
})()"""

NATIVE = r"""() => {
  const c=document.querySelector('canvas'), gl=c.getContext('webgl2'), ext=gl.getExtension('WEBGL_lose_context');
  if(!ext) throw Error('WEBGL_lose_context unavailable');
  const runtime=window.__dalveter, events=[], trusted=[];
  const snap=()=>({same:c===document.querySelector('canvas')&&runtime===window.__dalveter&&gl===c.getContext('webgl2'),
    frames:window.__frames,phase:runtime.phase,elapsed:runtime.shotTime,speeds:runtime.speeds(),moving:runtime.moving,
    info:document.querySelector('.club-info-toggle')?.getAttribute('aria-expanded'), points:document.querySelector('.club-compact-coins')?.textContent?.trim()||null,
    profile:localStorage.getItem('dalveter-billiard-v1')});
  window.nativeQA={c,gl,ext,snap,events,trusted};
  c.addEventListener('webglcontextlost',e=>events.push({type:e.type,trusted:e.isTrusted,prevented:e.defaultPrevented}));
  c.addEventListener('webglcontextrestored',e=>events.push({type:e.type,trusted:e.isTrusted}));
  for (const t of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])
    addEventListener(t,e=>{if(e.isTrusted)trusted.push({type:t,target:e.target===c?'canvas':e.target.closest?.('[aria-label="Сила удара"]')?'power':'other',pointer:e.pointerType,id:e.pointerId});},true);
}"""

def main():
    if not __debug__: raise RuntimeError('No Python optimization')
    a=argparse.ArgumentParser(description=__doc__)
    for n in ('dist','runtime','output','qa-dir'):a.add_argument('--'+n,required=True,type=Path)
    for n in ('manifest-version','manifest-sha256','worker-sha256'): a.add_argument('--'+n,required=True)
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
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/'chromium-headless-shell'),headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as b:
            assert b.version==pin['browser_version']
            with b.new_context(viewport=dict(width=390,height=844),device_scale_factor=1,service_workers='block',has_touch=True,reduced_motion='reduce') as ctx:
                def route(r):
                    if not r.request.url.startswith(origin+'/'): report['errors'].append('external page request blocked');r.abort();return
                    item=files.get(r.request.url[len(origin):]);assert item,'Unverified local asset'
                    r.fulfill(body=item[0],content_type=item[1])
                ctx.route('**/*',route);ctx.add_init_script(CAPTURE);ctx.add_init_script(FIRST_DRAW)
                p=ctx.new_page();p.set_default_timeout(60000)
                p.on('pageerror',lambda e: report['errors'].append(str(e)[:250]))
                p.on('console',lambda m: report['errors'].append(m.text[:250]) if m.type=='error' or 'WebGL: INVALID_' in m.text or 'GL_INVALID_' in m.text else None)
                p.goto(origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>2')
                p.evaluate(NATIVE)
                cdp=ctx.new_cdp_session(p)
                snap=lambda:p.evaluate('nativeQA.snap()')
                phase=lambda:snap()['phase']
                info=p.get_by_role('button',name='Информация о ходе и шарах')
                power=p.locator('[aria-label="Сила удара"]')
                def touch(kind,xy=None):
                    cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if xy is None else [{'x':xy[0],'y':xy[1],'id':1}]})
                def point(x,z):
                    w,h=p.viewport_size['width'],p.viewport_size['height']
                    q=project(p.evaluate('window.getQAMatrices()'),w,h,x,0,z)[:2]
                    assert p.evaluate("([u,v])=>document.elementFromPoint(u,v)?.tagName==='CANVAS'",q),q
                    return q
                def eye_pose():
                    V=p.evaluate("window.getQAMatrices().viewMatrix")
                    return [-sum(V[4*j+k]*V[12+k] for k in range(3)) for j in range(3)]
                def eye_geometry():
                    w,h=p.viewport_size['width'],p.viewport_size['height'];m=p.evaluate('window.getQAMatrices()')
                    c=project(m,w,h,-.56,.028575,0);d=c[2];r=.028575*h*m['projectionMatrix'][5]/(2*(d-.028575))
                    rects=p.evaluate("""() => [...document.querySelectorAll('[data-camera-occluder], .foul-banner')].map(e=>e.getBoundingClientRect().toJSON()).filter(r=>r.width>0&&r.height>0)""")
                    return {'cue':c[:2],'radius':r,'fov':math.degrees(2*math.atan(1/m['projectionMatrix'][5])),
                        'ok':abs(math.degrees(2*math.atan(1/m['projectionMatrix'][5]))-52)<.02 and r<=c[0]<=w-r and r<=c[1]<=h-r and all(c[0]+r<o['left'] or c[0]-r>o['right'] or c[1]+r<o['top'] or c[1]-r>o['bottom'] for o in rects)}
                def png(row,name):
                    blob=p.screenshot(timeout=60000);(arg.output/(name+'.png')).write_bytes(blob);row['screenshot_sha256']=digest(blob)
                def freeze(label,lost_size,ready_size,expected_fov):
                    row={'name':label,'status':'IN_PROGRESS'};report['cases'].append(row);save()
                    p.evaluate('nativeQA.ext.loseContext()');p.wait_for_function('nativeQA.gl.isContextLost()')
                    p.get_by_text('Партия на паузе',exact=True).wait_for();frozen=snap();assert frozen['same']
                    assert p.locator('[inert]').count()==1
                    # Actual resize and old gesture release; Info must be inert, not programmatically toggled.
                    p.set_viewport_size(dict(width=lost_size[0],height=lost_size[1]))
                    touch('touchMove',(120,140))
                    p.keyboard.press('Space');p.keyboard.press('ArrowLeft')
                    assert p.evaluate("document.querySelector('.club-info-toggle').closest('[inert]') !== null")
                    assert not p.get_by_role('button',name='Продолжить партию').count()
                    p.wait_for_timeout(300)
                    assert snap()==frozen,('lost changed game',label)
                    p.evaluate('nativeQA.ext.restoreContext()');p.wait_for_function('!nativeQA.gl.isContextLost()')
                    proceed=p.get_by_role('button',name='Продолжить партию');proceed.wait_for()
                    p.set_viewport_size(dict(width=ready_size[0],height=ready_size[1]))
                    p.keyboard.press('Space');p.keyboard.press('ArrowRight')
                    assert p.evaluate("document.querySelector('.club-info-toggle').closest('[inert]') !== null")
                    p.wait_for_timeout(300)
                    assert snap()==frozen,('native restore changed parked game',label)
                    # Inert Info cannot receive a genuine click before user resume.
                    i=p.locator('.club-info-toggle').bounding_box()
                    if i:
                        x,y=i['x']+i['width']/2,i['y']+i['height']/2
                        target=p.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('button')?.innerText||''",[x,y])
                        if target!='Продолжить партию':
                            p.mouse.click(x,y)
                            assert snap()==frozen and p.locator('[inert]').count()==1
                    p.evaluate("(fov)=>{const m=window.getQAMatrices();delete m.projectionMatrix;delete m.viewMatrix;window.qaFirstDraw={armed:true,fov,first:null}}",expected_fov)
                    events=p.evaluate('nativeQA.events.slice(-2)');assert [e['type'] for e in events]==['webglcontextlost','webglcontextrestored'] and all(e['trusted'] for e in events) and events[0]['prevented']
                    proceed.click(timeout=30000)
                    p.wait_for_function('f=>window.__frames>f',arg=frozen['frames'])
                    touch('touchEnd')  # Release the stale pre-loss pointer only AFTER resume.
                    first=p.evaluate("window.qaFirstDraw.first")
                    assert first and abs(first['aspect']-ready_size[0]/ready_size[1])<.0001,first
                    row['first_table_draw']=first
                    # If the first draw was after the stopped frame, resume may have
                    # relied on a later RAF instead of rendering a valid initial view.
                    assert first['frame']==frozen['frames'],first
                    after=snap();assert after['same'] and after['phase']==frozen['phase'] and after['speeds']==frozen['speeds'] and after['elapsed']==frozen['elapsed'] and after['profile']==frozen['profile']
                    assert not p.locator('[inert]').count()
                    row.update({'phase':after['phase'],'native_events':events,'frame_advance':after['frames']-frozen['frames'],'new_size':ready_size,'same_runtime':True})
                    save();return row
                # Loss during legal hand-placement with visible preview.
                p.get_by_role('button',name='Девятка',exact=True).tap();p.wait_for_function("nativeQA.snap().phase==='hand'");rendered(p)
                touch('touchStart',point(-.85,.16));touch('touchMove',point(-.83,.18))
                assert p.evaluate("nativeQA.trusted.some(e=>e.type==='pointerdown'&&e.target==='canvas'&&e.pointer==='touch')")
                row=freeze('hand-loss-resize', (390,844),(844,390),56);assert phase()=='hand'
                first=sample(p);row['post_resume_geometry']=first;assert first['checks']['table_visible'] and first['checks']['ball_at_least_6_css_px']
                m=row['first_table_draw'];w,h=844,390
                pts=[project(m,w,h,x,y,z) for x in [-1.23,1.23] for z in [-.67,.67] for y in [-.02,.08]]
                box=[min(q[0] for q in pts),min(q[1] for q in pts),max(q[0] for q in pts),max(q[1] for q in pts)]
                from camera_quality import overlap
                assert box[0]>=0 and box[1]>=0 and box[2]<=w and box[3]<=h and not any(overlap(box,o) for o in first['occluders']),box
                # Releasing an out-of-kitchen point is positive phase transition using only original committed legal cue.
                p.touchscreen.tap(*point(.4,.1));rendered(p);assert phase()=='aim'
                p.get_by_role('button',name='От кия',exact=True).tap();rendered(p)
                pose=eye_pose();assert abs(pose[0]+1.02)<.002 and abs(pose[1]-.145)<.002 and abs(pose[2])<.002,pose
                row['original_cue_restored']=True;row['status']='PASS';png(row,'hand-loss-eye-restored');save();print('PASS hand-loss-resize',flush=True)
                # Eye + active PowerPull charge; native pause, geometry change, restore gate, no phantom shot.
                bb=power.bounding_box();xy=(bb['x']+bb['width']/2,bb['y']+12);before=p.evaluate('window.getQAMatrices()')
                touch('touchStart',xy);touch('touchMove',(xy[0],xy[1]+.3*bb['height']));p.wait_for_function("parseFloat(document.querySelector('#dv-power').style.transform.slice(7))>.2")
                assert p.evaluate("nativeQA.trusted.some(e=>e.type==='pointerdown'&&e.target==='power'&&e.pointer==='touch')")
                assert before==p.evaluate('window.getQAMatrices()')
                row=freeze('eye-power-loss-resize', (568,320),(390,844),52)
                p.keyboard.up('Space');p.wait_for_function("document.querySelector('#dv-power').style.transform==='scaleY(0)'")
                assert phase()=='aim';eye=eye_geometry();assert eye['ok'],eye;assert abs(eye_pose()[0]+1.02)<.002
                row['resumed_eye']=eye
                first=row['first_table_draw'];w,h=390,844;cu=project(first,w,h,-.56,.028575,0)
                radius=.028575*h*first['projectionMatrix'][5]/(2*(cu[2]-.028575))
                rects=sample(p)['occluders'];ball_box=[cu[0]-radius,cu[1]-radius,cu[0]+radius,cu[1]+radius]
                assert ball_box[0]>=0 and ball_box[1]>=0 and ball_box[2]<=w and ball_box[3]<=h and not any(overlap(ball_box,o) for o in rects),ball_box
                # Fresh trusted power release is the positive control. Old gesture was not silently resumed.
                bb=power.bounding_box();xy=(bb['x']+bb['width']/2,bb['y']+8)
                touch('touchStart',xy);touch('touchMove',(xy[0],xy[1]+.20*bb['height']))
                p.wait_for_function("parseFloat(document.querySelector('#dv-power').style.transform.slice(7))>.1")
                touch('touchEnd');p.wait_for_function("['stroke','shot'].includes(nativeQA.snap().phase)",timeout=30000)
                row['fresh_shot_confirmed']=True;row['status']='PASS';png(row,'fresh-shot-after-resize');save();print('PASS eye-power-loss-resize',flush=True)
        assert not report['errors'],report['errors']
        report['status']='PASS';save()
    except Exception as e:
        report['status']='FAIL';report['failure_type']=type(e).__name__;report['failure_line']=traceback.extract_tb(e.__traceback__)[-1].lineno;report['failure']=str(e)[:350];save();raise
if __name__=='__main__':main()
