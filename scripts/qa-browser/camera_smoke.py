"""Measure production camera matrices as submitted to WebGL, not an app debug API."""
import argparse, json, math, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from smoke_browser import digest, verify_dist
from recover_browser import PIN, verify_runtime
from playwright.sync_api import sync_playwright

CAPTURE = """(() => {
  const p=WebGL2RenderingContext.prototype, names=new WeakMap(), mats={};
  const get=p.getUniformLocation, write=p.uniformMatrix4fv;
  p.getUniformLocation=function(program,name){const l=get.call(this,program,name); if(l&&(name==='projectionMatrix'||name==='viewMatrix')) names.set(l,name);return l;};
  p.uniformMatrix4fv=function(loc,t,m,...args){if(names.has(loc))mats[names.get(loc)]=Array.from(m).slice(args[0]||0,(args[0]||0)+16);return write.call(this,loc,t,m,...args);};
  window.getQAMatrices=()=>mats;
})()"""
def run(a):
    dist=a.dist; version=json.loads((dist/'offline-assets.json').read_text())['version']
    files=verify_dist(dist,version,digest((dist/'offline-assets.json').read_bytes()),digest((dist/'sw.js').read_bytes()))
    verify_runtime(a.runtime,json.loads(PIN.read_text())['runtime'])
    a.output.mkdir(parents=True,exist_ok=False)
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path not in files: self.send_error(404);return
            b,t=files[self.path]; self.send_response(200);self.send_header('Content-Type',t);self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        def log_message(self,*args):pass
    srv=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    errors=[];rows=[];gesture={}
    try:
        with sync_playwright() as pw, pw.chromium.launch(executable_path=str(a.runtime/'chromium-headless-shell'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']) as b:
            sizes=[(320,568),(390,844),(568,320),(844,390),(1280,720)]
            origin=f'http://127.0.0.1:{srv.server_port}'
            ctx=b.new_context(viewport={"width":320,"height":568}, is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block',reduced_motion='reduce')
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            ctx.add_init_script(CAPTURE);p=ctx.new_page();p.set_default_timeout(90000);p.on('pageerror',lambda e: errors.append(str(e)))
            p.goto(origin);p.wait_for_function('window.__frames>2');print('game ready',flush=True)
            for w,h in sizes:
                print('starting',w,h,flush=True);p.set_viewport_size(dict(width=w,height=h));p.get_by_role('button',name='Тренировка',exact=True).tap()
                p.wait_for_function("window.__dalveter?.phase==='aim'")
                # Exercise a real frame sequence after layout, including old baseline camera easing.
                frame=p.evaluate('window.__frames'); p.wait_for_function(f'window.__frames >= {frame + (8 if a.first_only else 2)}')
                row={'size':[w,h],'overview':sample(p,w,h)}
                p.screenshot(path=str(a.output/f'over-{w}x{h}.png'))
                if a.first_only: rows.append(row);break
                p.get_by_role('button',name='От кия',exact=True).tap()
                frame=p.evaluate('window.__frames');p.wait_for_function(f'window.__frames >= {frame+2}')
                row['eye']=sample(p,w,h,True);p.screenshot(path=str(a.output/f'eye-{w}x{h}.png'))
                p.get_by_role('button',name='Сверху',exact=True).tap()
                p.get_by_role('button',name='Меню',exact=True).tap()
                rows.append(row)
                print(w,h,row['overview']['ok'],row['overview']['min_ball_px'],row['eye']['ok'],flush=True)
            if not a.first_only:
                gesture=check_gestures(p,ctx)
                print("gestures",gesture,flush=True)
    finally:srv.shutdown();srv.server_close()
    passed=not errors and (a.first_only or len(gesture)==4 and all(gesture.values())) and all(row['overview']['ok'] and (a.first_only or row['eye']['ok']) for row in rows) and len(rows)==(1 if a.first_only else 5)
    (a.output/'camera.json').write_text(json.dumps({'status':'PASS' if passed else 'FAIL','version':version,'rows':rows,'gesture':gesture,'errors':errors},indent=2))
    return passed
def check_gestures(p,ctx):
    # All actions use browser keyboard, actual touch or viewport resize; no writes to game state.
    w,h=390,844
    p.set_viewport_size(dict(width=w,height=h));p.get_by_role('button',name='Девятка',exact=True).tap()
    p.wait_for_function("window.__dalveter?.phase==='hand'")
    def frames():
        first=p.evaluate('window.__frames');p.wait_for_function(f'window.__frames>={first+2}')
    def point(x,z):
        m=p.evaluate('window.getQAMatrices()')
        q=[x,0,z,1]
        for mat in [m['viewMatrix'],m['projectionMatrix']]:
            q=[sum(mat[4*i+j]*q[i] for i in range(4)) for j in range(4)]
        u=(1+q[0]/q[3])*w/2;v=(1-q[1]/q[3])*h/2
        if not p.evaluate("([u,v])=>document.elementFromPoint(u,v)?.tagName==='CANVAS'",[u,v]): raise AssertionError('Expected visible canvas target')
        return u,v
    cdp=ctx.new_cdp_session(p)
    def touch(kind,xy=None):
        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if xy is None else [{'x':xy[0],'y':xy[1],'id':1}]})
    phase=lambda:p.evaluate('window.__dalveter.phase')
    info=p.get_by_role('button',name="Информация о ходе и шарах")
    def flip_info():info.focus();p.keyboard.press("Enter");frames()
    # Resize during a captured placement. Releasing must not accept changed coordinates.
    frames();touch('touchStart',point(-.85,.17));p.set_viewport_size({'width':391,'height':844});frames()
    touch('touchEnd');frames();resize_hand=phase()=='hand'
    p.set_viewport_size({'width':w,'height':h});frames()
    # Opening Info (same viewport) creates new occluders, even if power bounds stayed put.
    touch('touchStart',point(-.82,.15));flip_info();touch('touchEnd');frames()
    info_hand=phase()=='hand';flip_info()
    # Out-of-kitchen release uses the last legal position. Original placement must survive.
    p.touchscreen.tap(*point(.4,.1));frames();p.get_by_role('button',name='От кия',exact=True).tap();frames()
    V=p.evaluate("window.getQAMatrices().viewMatrix")
    cam=[-sum(V[4*j+k]*V[12+k] for k in range(3)) for j in range(3)]
    placement_restored=phase()=='aim' and abs(cam[0]+1.02)<.002 and abs(cam[1]-.145)<.002 and abs(cam[2])<.002
    # Eye view/projection must remain unchanged while charging. Expanding Info cancels power before release.
    before=p.evaluate("window.getQAMatrices()");power=p.locator('[aria-label="Сила удара"]').bounding_box()
    xy=(power['x']+power['width']/2,power['y']+12);touch('touchStart',xy);touch('touchMove',(xy[0],xy[1]+.3*power['height']))
    p.wait_for_function("parseFloat(document.querySelector('#dv-power').style.transform.slice(7))>.2")
    during=p.evaluate("window.getQAMatrices()");flip_info()
    p.wait_for_function("document.querySelector('#dv-power').style.transform==='scaleY(0)'");touch('touchEnd');frames()
    return {'resize_cancels_hand':resize_hand,'changed_hud_cancels_hand':info_hand,
      'previous_cue_world_position_restored':placement_restored,'eye_stationary_charging_and_hud_change_cancels_shot':before==during and phase()=='aim'}
def sample(p,w,h,eye=False):
    data=p.evaluate("""() => ({m:window.getQAMatrices(),r:[...document.querySelectorAll('[data-camera-occluder], .foul-banner')].map(e=>e.getBoundingClientRect().toJSON()).filter(r=>r.width>0&&r.height>0)})""")
    V=data['m']['viewMatrix'];P=data['m']['projectionMatrix']
    def mul(m,v):return [sum(m[k*4+j]*v[k] for k in range(4)) for j in range(4)]
    def pr(x,y,z):
        X,Y,Z,W=mul(P,mul(V,[x,y,z,1]));return [(1+X/W)*w/2,(1-Y/W)*h/2,W]
    def safe(x,y,r=0):return r<=x<=w-r and r<=y<=h-r and all(x+r<o['left'] or x-r>o['right'] or y+r<o['top'] or y-r>o['bottom'] for o in data['r'])
    if eye:
        # Training starts with the cue on the head spot (see rackBalls).
        c=pr(-.56,.028575,0);d=max(.001,c[2]);radius=.028575*h*P[5]/(2*(d-.028575))
        return {'ok':abs(math.degrees(2*math.atan(1/P[5]))-52)<.02 and safe(c[0],c[1],radius),'cue':c,'radius':radius}
    corners=[pr(x,y,z) for x in [-1.23,1.23] for z in [-.67,.67] for y in [-.02,.08]]
    box=[min(c[0] for c in corners),min(c[1] for c in corners),max(c[0] for c in corners),max(c[1] for c in corners)]
    x1,y1,x2,y2=box
    clear=(x1>=0 and y1>=0 and x2<=w and y2<=h and all(x2<r['left'] or x1>r['right'] or y2<r['top'] or y1>r['bottom'] for r in data['r']))
    # Radius perpendicular to view at farthest envelope depth gives a conservative diameter.
    ball=.05715*h*P[5]/(2*max(c[2] for c in corners))
    return {'ok':clear and ball>=6,'clear':clear,'min_ball_px':round(ball,3),'envelope':box,'fov':math.degrees(2*math.atan(1/P[5])),'occluders':[[r['left'],r['top'],r['right'],r['bottom']] for r in data['r']]}
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    for arg in ['dist','runtime','output']:ap.add_argument('--'+arg,type=Path,required=True)
    ap.add_argument('--first-only',action='store_true')
    raise SystemExit(0 if run(ap.parse_args()) else 1)
