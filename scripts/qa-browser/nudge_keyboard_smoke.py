#!/usr/bin/env python3
"""Real menu/profile/training keyboard and pointer aim movement, no engine injection."""
import argparse, io, importlib.metadata, json, math, sys, traceback
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

LEFT='Прицел левее'; RIGHT='Прицел правее'; PROFILE='Прогресс и достижения'
N=8

def changed_metrics(a,b,mask):
    da=np.abs(a.astype(np.int16)-b.astype(np.int16)).max(axis=2)
    ch=(da>16)&mask
    def brass(x):
        r,g,z=(x[...,i].astype(np.int16) for i in range(3))
        return (r>=210)&(g>=190)&(z>=140)&(r>=g-5)&(g>=z-8)&(r-z<=90)
    return {'changed_pixels':int(ch.sum()),'bright_changed_pixels':int((ch&(brass(a)|brass(b))).sum()),'max_delta':int(da[mask].max(initial=0)),'absolute_delta':int(da[mask].sum())}

def guide_line(image,other,mask):
    """Dominant changed pale guide/cue line, angle in screen pixels modulo 180 degrees."""
    delta=np.abs(image.astype(np.int16)-other.astype(np.int16)).max(axis=2)
    r,g,b=image[...,0].astype(np.int16),image[...,1].astype(np.int16),image[...,2].astype(np.int16)
    select=mask&(delta>16)&(r>=210)&(g>=190)&(b>=140)&(r>=g-5)&(g>=b-8)&(r-b<=90)
    yy,xx=np.nonzero(select)
    pts=np.column_stack((xx,yy)).astype(float)
    if len(pts)<8:return {'pixels':len(pts),'angle_degrees':None,'support':0,'span':0}
    best=None
    for theta in range(180):
        t=math.radians(theta);normal=np.array([-math.sin(t),math.cos(t)])
        proj=pts@normal
        bins=np.rint(proj/1.5).astype(int);counts=np.bincount(bins-bins.min());v=int(np.argmax(counts)+bins.min())
        use=np.abs(proj-v*1.5)<=1.6
        if use.sum()<8:continue
        support=pts[use];along=support@np.array([math.cos(t),math.sin(t)]);span=float(np.ptp(along))
        if span<12:continue
        score=float(use.sum())+span*.025
        if best is None or score>best[0]:best=(score,theta,support)
    if best is None:return {'pixels':len(pts),'angle_degrees':None,'support':0,'span':0}
    _,_,support=best
    centered=support-support.mean(axis=0)
    _,_,vectors=np.linalg.svd(centered,full_matrices=False)
    axis=vectors[0];angle=float(math.degrees(math.atan2(axis[1],axis[0]))%180)
    return {'pixels':len(pts),'angle_degrees':angle,'support':len(support),'span':float(np.ptp(support@axis))}

def angle_delta(a,b):
    if a['angle_degrees'] is None or b['angle_degrees'] is None:return None
    d=abs(a['angle_degrees']-b['angle_degrees'])
    return min(d,180-d)

def main():
    assert __debug__
    ap=argparse.ArgumentParser(description=__doc__)
    for n in ('dist','runtime','output','qa-dir'):ap.add_argument('--'+n,required=True,type=Path)
    for n in ('manifest-version','manifest-sha256','worker-sha256'):ap.add_argument('--'+n,required=True)
    ap.add_argument('--only',choices=['320x568','568x320'])
    ap.add_argument('--origin',default='http://127.0.0.1:4181')
    arg=ap.parse_args()
    sys.path.insert(0,str(arg.qa_dir.resolve()))
    from recover_browser import PIN,verify_runtime
    from smoke_browser import digest,verify_dist
    pin=json.loads(PIN.read_text());verify_runtime(arg.runtime,pin['runtime']);assert importlib.metadata.version('playwright')==pin['playwright_version']
    files=verify_dist(arg.dist,arg.manifest_version,arg.manifest_sha256,arg.worker_sha256)
    arg.output.mkdir(parents=True,exist_ok=False)
    report={'status':'IN_PROGRESS','manifest_version':arg.manifest_version,'manifest_sha256':arg.manifest_sha256,'worker_sha256':arg.worker_sha256,'browser':pin['browser_version'],'binary_sha256':pin['runtime']['chromium-headless-shell']['sha256'],'cases':[],'errors':[]}
    def save():(arg.output/'results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    def frames(p,count=2):
        n=p.evaluate('window.__frames');p.wait_for_function('n=>window.__frames>=n',arg=n+count)
    def screenshot(p,row,label,view):
        data=p.screenshot(timeout=60000);path=arg.output/f'{view}-{label}.png';path.write_bytes(data);row.setdefault('screenshots',{})[path.name]=digest(data)
        return np.array(Image.open(io.BytesIO(data)).convert('RGB'))
    def menu_target(p,name):
        return p.evaluate("""name=>{
          const b=[...document.querySelectorAll('button')].find(e=>(e.getAttribute('aria-label')||e.textContent.trim())===name);
          if(!b)return null;
          let sc=b.parentElement;while(sc&&!['auto','scroll'].includes(getComputedStyle(sc).overflowY))sc=sc.parentElement;
          const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
          const r=box(b),q=sc?box(sc):null;const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          const inside=r.x>=0&&r.right<=innerWidth+.1&&r.y>=0&&r.bottom<=innerHeight+.1&&(!q||r.x>=q.x-.1&&r.right<=q.right+.1&&r.y>=q.y-.1&&r.bottom<=q.bottom+.1);
          return {box:r,menu:q,scrollTop:sc?.scrollTop??0,scrollHeight:sc?.scrollHeight??0,clientHeight:sc?.clientHeight??0,hit:inside&&!!hit&&b.contains(hit),inside}
        }""",arg=name)
    def physical_menu_reach(p,name):
        history=[]
        for _ in range(16):
            g=menu_target(p,name);assert g and g['menu'],name
            history.append(g)
            if g['hit'] and g['box']['height']>=44 and g['box']['width']>=44:return g,history
            q=g['menu'];b=g['box'];direction=1 if b['bottom']>q['bottom'] else -1
            prev=g['scrollTop']
            p.mouse.move(q['x']+q['width']/2,max(4,min(p.viewport_size['height']-4,q['y']+q['height']/2)))
            p.mouse.wheel(0,direction*max(30,min(120,int(q['height']*.5))))
            p.wait_for_function("""prev=>{let b=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Тренировка');let s=b?.parentElement;while(s&&!['auto','scroll'].includes(getComputedStyle(s).overflowY))s=s.parentElement;return s&&s.scrollTop!==prev}""",arg=prev,timeout=10000)
            p.wait_for_timeout(120)
        raise AssertionError(f'Native menu scrolling cannot reach {name}')
    def tap_box(p,g):
        q=g['box'];p.touchscreen.tap(q['x']+q['width']/2,q['y']+q['height']/2)
    def aim_state(p):
        return p.evaluate("""()=>{
          const c=document.querySelector('[data-club-phase]'),power=document.getElementById('dv-power');
          const boxes=[...document.querySelectorAll('[data-camera-occluder]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none').map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}});
          const badge=[...document.querySelectorAll('.club-compact-coins,header > div:last-child')].filter(e=>e.getClientRects().length).map(e=>e.textContent.trim());
          return {phase:c?.dataset.clubPhase,coins:badge,power:power?getComputedStyle(power).transform:null,boxes,focus:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent?.trim().slice(0,40)}
        }""")
    def focus_key(p,name):
        for i in range(36):
            if p.evaluate("document.activeElement?.getAttribute('aria-label')") == name:return i
            p.keyboard.press('Tab')
        raise AssertionError(f'Trusted Tab did not reach {name}')
    def nudge_box(p,name):
        box=p.get_by_role('button',name=name,exact=True).bounding_box();assert box
        assert box['width']>=44 and box['height']>=44
        hit=p.evaluate("p=>document.elementFromPoint(p.x,p.y)?.closest('button')?.getAttribute('aria-label')",arg={'x':box['x']+box['width']/2,'y':box['y']+box['height']/2})
        assert hit==name,(name,hit)
        return box
    save()
    try:
        cases=[(320,568),(568,320)]
        if arg.only:cases=[(w,h) for w,h in cases if f'{w}x{h}'==arg.only]
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/'chromium-headless-shell'),headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as browser:
            assert browser.version==pin['browser_version']
            for w,h in cases:
                view=f'{w}x{h}';row={'viewport':[w,h],'status':'IN_PROGRESS'};report['cases'].append(row);save()
                with browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,service_workers='block',has_touch=True,reduced_motion='reduce') as ctx:
                    def route(req):
                        if not req.request.url.startswith(arg.origin+'/'):report['errors'].append('external request blocked');req.abort();return
                        asset=files.get(req.request.url[len(arg.origin):]);assert asset,'Unverified local asset';req.fulfill(body=asset[0],content_type=asset[1])
                    ctx.route('**/*',route);p=ctx.new_page();p.set_default_timeout(60000)
                    p.on('pageerror',lambda e:report['errors'].append(str(e)[:250]))
                    p.on('console',lambda m:report['errors'].append(m.text[:250]) if m.type=='error' or 'WebGL: INVALID_' in m.text or 'GL_INVALID_' in m.text else None)
                    p.goto(arg.origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>2')
                    screenshot(p,row,'menu-initial',view)
                    progress,trail=physical_menu_reach(p,PROFILE);row['profile_scroll_trace']=trail
                    tap_box(p,progress);p.get_by_role('dialog',name='Прогресс и достижения',exact=True).wait_for()
                    screenshot(p,row,'profile-open',view)
                    p.keyboard.press('Escape');p.wait_for_function("!document.querySelector('dialog:modal')")
                    p.wait_for_function("document.activeElement?.getAttribute('aria-label')==='Прогресс и достижения'")
                    row['profile_escape_focus_restored']=True
                    train,traintrail=physical_menu_reach(p,'Тренировка');row['training_scroll_trace']=traintrail
                    tap_box(p,train);p.wait_for_function("document.querySelector('[data-club-phase]')?.dataset.clubPhase==='aim'")
                    frames(p,4);row['training_start']=aim_state(p)
                    p.evaluate("""()=>{window.__nudgeInput=[];for(const type of ['pointerdown','pointerup','click','keydown','keyup'])document.addEventListener(type,e=>{let b=e.target.closest?.('button');const name=b?.getAttribute('aria-label');if(name==='Прицел левее'||name==='Прицел правее')window.__nudgeInput.push({type,name,trusted:e.isTrusted,detail:e.detail??null,key:e.key??null,pointerType:e.pointerType??null,timeStamp:e.timeStamp})},true)}""")
                    row['tab_steps_left']=focus_key(p,LEFT)
                    images={};states={}
                    def capture(label):
                        frames(p);states[label]=aim_state(p);images[label]=screenshot(p,row,label,view);save()
                    capture('start');p.wait_for_timeout(180);capture('idle')
                    for _ in range(N):p.keyboard.press('Enter')
                    capture('keyboard-enter-left')
                    row['tab_steps_right']=focus_key(p,RIGHT)
                    for _ in range(N):p.keyboard.press('Space')
                    capture('keyboard-space-right')
                    for name,label in ((LEFT,'touch-left'),(RIGHT,'touch-right')):
                        b=nudge_box(p,name)
                        for _ in range(N):p.touchscreen.tap(b['x']+b['width']/2,b['y']+b['height']/2)
                        capture(label)
                    b=nudge_box(p,LEFT);p.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2);p.mouse.down();p.wait_for_timeout(360);p.mouse.up()
                    capture('mouse-hold-release');p.wait_for_timeout(220);capture('mouse-hold-idle')
                    row['input_trace']=p.evaluate("window.__nudgeInput");row['aim_states']=states
                    # Mask all visible UI occluders from all snapshots, leaving actual rendered table.
                    mask=np.ones((h,w),dtype=bool)
                    for state in states.values():
                        for box in state['boxes']:
                            x1=max(0,int(math.floor(box['x']))-3);x2=min(w,int(math.ceil(box['right']))+3)
                            y1=max(0,int(math.floor(box['y']))-3);y2=min(h,int(math.ceil(box['bottom']))+3)
                            if x2>x1 and y2>y1:mask[y1:y2,x1:x2]=False
                    row['unoccluded_pixel_count']=int(mask.sum());assert mask.sum()>w*h*.15
                    pairs={'idle':('start','idle'),'keyboard_enter':('idle','keyboard-enter-left'),'keyboard_space':('keyboard-enter-left','keyboard-space-right'),'keyboard_restored':('idle','keyboard-space-right'),'touch_move':('keyboard-space-right','touch-left'),'touch_restore':('idle','touch-right'),'keyboard_vs_touch':('keyboard-enter-left','touch-left'),'hold_move':('touch-right','mouse-hold-release'),'hold_stopped':('mouse-hold-release','mouse-hold-idle')}
                    metrics={k:changed_metrics(images[a],images[b],mask) for k,(a,b) in pairs.items()}
                    row['pixel_metrics']=metrics
                    lines={}
                    for key,(a,b) in {'keyboard_enter':pairs['keyboard_enter'],'touch_move':pairs['touch_move']}.items():
                        la=guide_line(images[a],images[b],mask);lb=guide_line(images[b],images[a],mask);lines[key]={'before':la,'after':lb,'screen_angle_delta_degrees':angle_delta(la,lb)}
                    row['guide_line_metrics']=lines
                    noise=metrics['idle']['changed_pixels']
                    moving=lambda k:metrics[k]['changed_pixels']>=max(20,noise*5+10) and metrics[k]['bright_changed_pixels']>=3
                    stable=lambda k:metrics[k]['changed_pixels']<=max(8,noise*3+5)
                    clicks=lambda name,detail:[e for e in row['input_trace'] if e['type']=='click' and e['name']==name and e['detail']==detail]
                    keyclicks={name:clicks(name,0) for name in (LEFT,RIGHT)}
                    pointer_clicks={name:[e for e in row['input_trace'] if e['type']=='click' and e['name']==name and e['detail'] and e['detail']>0] for name in (LEFT,RIGHT)}
                    # Tap clicks and hold are all trusted; exactly N keyboard clicks each and >=N touch/mouse clicks.
                    unchanged_all=all(s['phase']=='aim' and s['coins']==states['start']['coins'] and s['power']==states['start']['power'] for s in states.values())
                    row['checks']={
                        'profile_and_training_reachable':row['profile_escape_focus_restored'],
                        'trusted_native_keyboard_clicks':all(len(v)==N and all(e['trusted'] for e in v) for v in keyclicks.values()),
                        'trusted_pointer_clicks':all(len(v)>=N and all(e['trusted'] for e in v) for v in pointer_clicks.values()),
                        'stable_idle_control':metrics['idle']['changed_pixels']<=30,
                        'keyboard_enter_moves_aim':moving('keyboard_enter'),
                        'keyboard_space_moves_aim':moving('keyboard_space'),
                        'keyboard_opposite_direction_restores':stable('keyboard_restored'),
                        'touch_pointer_positive_control':moving('touch_move'),
                        'touch_opposite_direction_restores':stable('touch_restore'),
                        'keyboard_touch_same_rendered_angle_no_double':stable('keyboard_vs_touch'),
                        'pointer_hold_moves_aim_then_stops':moving('hold_move') and stable('hold_stopped'),
                        'no_shot_charge_or_coin_change':unchanged_all,
                    }
                    row['status']='PASS' if all(row['checks'].values()) else 'FAIL_ACCESSIBILITY'
                    print(view,row['status'],row['checks'],metrics,lines,flush=True);save()
        report['status']='PASS' if len(report['cases'])==len(cases) and all(r['status']=='PASS' for r in report['cases']) and not report['errors'] else 'FAIL'
        save()
    except Exception as e:
        report['status']='FAIL';report['failure_type']=type(e).__name__;report['failure_line']=traceback.extract_tb(e.__traceback__)[-1].lineno;report['failure']=str(e)[:1000];save();raise
    sys.exit(0 if report['status']=='PASS' else 1)

if __name__=='__main__':main()
