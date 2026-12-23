#!/usr/bin/env python3
"""Independent closed/expanded Info camera quality + 2x browser zoom-equivalent reflow.
No app code writes. Test against a trusted pinned dist and runtime only.
"""
import argparse, importlib.metadata, json, math, sys, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright

CAPTURE = """(() => {
  const p=WebGL2RenderingContext.prototype, names=new WeakMap(), mats={};
  const get=p.getUniformLocation, write=p.uniformMatrix4fv;
  p.getUniformLocation=function(program,name){const l=get.call(this,program,name); if(l&&(name==='projectionMatrix'||name==='viewMatrix')) names.set(l,name);return l;};
  p.uniformMatrix4fv=function(loc,t,m,...args){if(names.has(loc))mats[names.get(loc)]=Array.from(m).slice(args[0]||0,(args[0]||0)+16);return write.call(this,loc,t,m,...args);};
  window.getQAMatrices=()=>mats;
})()"""

def mul(m,v): return [sum(m[k*4+j]*v[k] for k in range(4)) for j in range(4)]
def project(m,w,h,x,y,z):
    X,Y,Z,W=mul(m['projectionMatrix'],mul(m['viewMatrix'],[x,y,z,1]))
    return [(1+X/W)*w/2,(1-Y/W)*h/2,W]
def overlap(a,b):
    return a[0]<b[2] and a[2]>b[0] and a[1]<b[3] and a[3]>b[1]
def rendered(p,n=2):
    first=p.evaluate('window.__frames'); p.wait_for_function('n=>window.__frames>=n',arg=first+n,timeout=60000)
def sample(p):
    data=p.evaluate("""() => {
      const cs=document.querySelector('canvas'),cr=cs.getBoundingClientRect();
      const bounds=e=>{const r=e.getBoundingClientRect();return [r.left-cr.left,r.top-cr.top,r.right-cr.left,r.bottom-cr.top]};
      const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility==='visible';
      const checks=e=>{
        const r=e.getBoundingClientRect(),b=bounds(e);
        const inside=b[0]>=-.1&&b[1]>=-.1&&b[2]<=cr.width+.1&&b[3]<=cr.height+.1;
        const center=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {name:e.innerText?.trim()||e.getAttribute('aria-label'),rect:b,inside,min_44:r.width>=44&&r.height>=44,hit:!!center&&e.contains(center)};
      };
      return {viewport:[cr.width,cr.height],dpr:devicePixelRatio,visualViewportScale:visualViewport?.scale,
        m:window.getQAMatrices(),occluders:[...document.querySelectorAll('[data-camera-occluder], .foul-banner')].filter(visible).map(bounds),
        controls:[...document.querySelectorAll('.club-menu,.club-camera-controls button,.club-info-toggle,[aria-label="Сила удара"]')].filter(visible).map(checks),
        camera_info_open:document.querySelector('.club-info-toggle')?.getAttribute('aria-expanded'),scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
      };
    }""")
    w,h=data['viewport'];m=data.pop('m')
    corners=[project(m,w,h,x,y,z) for x in [-1.23,1.23] for z in [-.67,.67] for y in [-.02,.08]]
    box=[min(c[0] for c in corners),min(c[1] for c in corners),max(c[0] for c in corners),max(c[1] for c in corners)]
    data['envelope']=box
    data['minimum_ball_css_px']=.05715*h*m['projectionMatrix'][5]/(2*max(c[2] for c in corners))
    data['checks']={
      'table_visible':box[0]>=0 and box[1]>=0 and box[2]<=w and box[3]<=h and not any(overlap(box,o) for o in data['occluders']),
      'ball_at_least_6_css_px':data['minimum_ball_css_px']>=6,
      'controls_inside_hit_and_44_css_px':all(c['inside'] and c['hit'] and c['min_44'] for c in data['controls']),
      'no_horizontal_overflow':data['scroll'][0]<=w+.1,
      'minimum_positive_projection_depth':all(c[2]>.05 and math.isfinite(c[2]) for c in corners),
    }
    return data

def main():
    if not __debug__: raise RuntimeError('No Python optimization')
    a=argparse.ArgumentParser(description=__doc__)
    for n in ('dist','runtime','output','qa-dir'):a.add_argument('--'+n,required=True,type=Path)
    for n in ('manifest-version','manifest-sha256','worker-sha256'): a.add_argument('--'+n,required=True)
    a.add_argument('--only',choices=['640x360','422x195','390x422','568x320','844x390'])
    arg=a.parse_args();sys.path.insert(0,str(arg.qa_dir.resolve()))
    from recover_browser import PIN, verify_runtime
    from smoke_browser import digest,verify_dist
    pin=json.loads(PIN.read_text()); verify_runtime(arg.runtime,pin['runtime'])
    assert importlib.metadata.version('playwright')==pin['playwright_version']
    files=verify_dist(arg.dist,arg.manifest_version,arg.manifest_sha256,arg.worker_sha256)
    arg.output.mkdir(parents=True,exist_ok=False)
    report={'status':'IN_PROGRESS','test':'2x logical viewport + DPR reflow, not native browser zoom nor Android accessibility certification',
            'manifest_version':arg.manifest_version,'manifest_sha256':arg.manifest_sha256,'worker_sha256':arg.worker_sha256,
            'browser':pin['browser_version'],'binary_sha256':pin['runtime']['chromium-headless-shell']['sha256'],'cases':[],'errors':[]}
    def save(): (arg.output/'results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    # Browser zoom-equivalent layout: physical screenshot same 1280x720 or 844x390,
    # logical viewport halved, DPR=2. Does not claim native browser zoom/pinch behavior.
    groups=[('landscape-normal',1,[(568,320),(844,390)]),
            ('zoom-equivalent-2x',2,[(640,360),(422,195),(390,422)])]
    if arg.only:
        groups=[(name,dpr,[size for size in sizes if f'{size[0]}x{size[1]}'==arg.only]) for name,dpr,sizes in groups]
        groups=[(name,dpr,sizes) for name,dpr,sizes in groups if sizes]
    expected=2*sum(len(sizes) for _,_,sizes in groups)
    origin='http://127.0.0.1:4173'
    try:
        with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/'chromium-headless-shell'),headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as b:
            assert b.version==pin['browser_version']
            for name,dpr,sizes in groups:
                with b.new_context(viewport=dict(width=sizes[0][0],height=sizes[0][1]),device_scale_factor=dpr,service_workers='block',has_touch=True,reduced_motion='reduce') as ctx:
                    def route(r):
                        if not r.request.url.startswith(origin+'/'): report['errors'].append('external page request blocked');r.abort();return
                        item=files.get(r.request.url[len(origin):]);assert item,'Unverified local asset'
                        r.fulfill(body=item[0],content_type=item[1])
                    ctx.route('**/*',route);ctx.add_init_script(CAPTURE)
                    p=ctx.new_page();p.set_default_timeout(60000)
                    p.on('pageerror',lambda e: report['errors'].append(str(e)[:250]))
                    p.on('console',lambda m: report['errors'].append(m.text[:250]) if m.type=='error' or 'WebGL: INVALID_' in m.text or 'GL_INVALID_' in m.text else None)
                    p.goto(origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>2')
                    for w,h in sizes:
                        p.set_viewport_size(dict(width=w,height=h));p.get_by_role('button',name='Тренировка',exact=True).tap()
                        p.wait_for_function("window.__dalveter.phase==='aim'");rendered(p)
                        for expanded in [False,True]:
                            if expanded:
                                # If Info cannot be toggled with trusted input, that is a failure, not a bypass.
                                info=p.get_by_role('button',name='Информация о ходе и шарах')
                                if not info.is_visible():
                                    report['cases'].append({'mode':name,'width':w,'height':h,'expanded':True,'status':'FAIL','reason':'Info control not visible'});save();continue
                                try:
                                    info.tap(timeout=30000);rendered(p)
                                except Exception as e:
                                    report['cases'].append({'mode':name,'width':w,'height':h,'expanded':True,'status':'FAIL','reason':'Info trusted tap failed'});save();continue
                            row=sample(p);row.update({'mode':name,'width':w,'height':h,'expanded':expanded})
                            row['checks']['expected_info_state']=row['camera_info_open']==str(expanded).lower()
                            row['status']='PASS' if all(row['checks'].values()) else 'FAIL'
                            png=p.screenshot(timeout=60000);path=arg.output/f'{name}-{w}x{h}-{"expanded" if expanded else "closed"}.png'
                            path.write_bytes(png);row['screenshot_sha256']=digest(png)
                            report['cases'].append(row);save();print(row['status'],name,w,h,'expanded',expanded,'ball px',round(row['minimum_ball_css_px'],3),'failed checks',[k for k,v in row['checks'].items() if not v],flush=True)
                        # Avoid forcibly clicking inaccessible Menu; create a fresh synthetic page.
                        p.close();p=ctx.new_page();p.set_default_timeout(60000);p.on('pageerror',lambda e: report['errors'].append(str(e)[:250]))
                        p.goto(origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>2')
        report['status']='PASS' if not report['errors'] and len(report['cases'])==expected and all(c['status']=='PASS' for c in report['cases']) else 'FAIL'
    except Exception as e:
        report['status']='FAIL';report['failure_type']=type(e).__name__;report['failure_line']=traceback.extract_tb(e.__traceback__)[-1].lineno;report['failure']=str(e)[:350];save();raise
    save();return report['status']=='PASS'
if __name__=='__main__': raise SystemExit(0 if main() else 1)
