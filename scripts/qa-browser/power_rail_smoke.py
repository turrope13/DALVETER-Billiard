#!/usr/bin/env python3
"""Compact gameplay power-rail geometry + trusted drag/cancel on native Chromium."""
import argparse
import importlib.metadata
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from smoke_browser import digest, verify_dist
from recover_browser import PIN, verify_runtime

CASES = [(320,568,1),(390,844,1),(568,320,1),(844,390,1),
         (320,568,2),(390,844,2),(568,320,2),(844,390,2)]
GEOM = """() => {
 const power=document.querySelector('[aria-label="Сила удара"]');
 const track=document.getElementById('dv-power').parentElement;
 const label=power.lastElementChild;
 const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,r:r.right,b:r.bottom}};
 const hit=(e,p)=>e.contains(document.elementFromPoint(p.x+p.w/2,p.y+p.h/2));
 const controls=[...document.querySelectorAll('.club-camera-controls button,.club-info-toggle,.club-menu,.club-footer [aria-label^="Прицел"],.club-spin-pad')]
  .filter(e=>e.getClientRects().length).map(e=>({label:e.getAttribute('aria-label')||e.innerText,box:box(e),hit:hit(e,box(e))}));
 return {power:box(power),track:box(track),label:box(label),controls,
         hit:hit(power,box(power)), phase:window.__dalveter.phase, movement:window.__dalveter.moving,
         value:document.getElementById('dv-power').style.transform,
         points:document.querySelector('.club-compact-coins')?.textContent?.trim()};
}"""
def checks(snapshot,w,h):
    power, track, label = (snapshot[k] for k in ('power','track','label'))
    inside = lambda a,b: a['x']>=b['x']-.5 and a['y']>=b['y']-.5 and a['r']<=b['r']+.5 and a['b']<=b['b']+.5
    overlaps = lambda a,b: min(a['r'],b['r'])-max(a['x'],b['x'])>.5 and min(a['b'],b['b'])-max(a['y'],b['y'])>.5
    viewport={'x':0,'y':0,'r':w,'b':h}
    return {'power_min44':power['w']>=44 and power['h']>=44 and snapshot['hit'],
            'track_min44':track['h']>=44 and inside(track,power),
            'label_contained':inside(label,power),
            'all_primary_reachable':all(c['box']['w']>=44 and c['box']['h']>=44 and inside(c['box'],viewport) and c['hit'] for c in snapshot['controls']),
            'no_primary_overlap':all(not overlaps(a['box'],b['box']) for i,a in enumerate(snapshot['controls']) for b in snapshot['controls'][i+1:]),
            'no_power_primary_overlap':all(not overlaps(power,c['box']) and not overlaps(label,c['box']) for c in snapshot['controls']),
            'power_inside_viewport':inside(power,viewport)}
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('dist','runtime','output'): parser.add_argument('--'+key,type=Path,required=True)
    for key in ('manifest-version','manifest-sha256','worker-sha256'): parser.add_argument('--'+key,required=True)
    parser.add_argument('--only',choices=[f'{w}x{h}-{s*100}' for w,h,s in CASES])
    args=parser.parse_args(); assert __debug__
    pin=json.loads(PIN.read_text()); verify_runtime(args.runtime,pin['runtime'])
    assert importlib.metadata.version('playwright')==pin['playwright_version']
    files=verify_dist(args.dist,args.manifest_version,args.manifest_sha256,args.worker_sha256)
    args.output.mkdir(parents=True,exist_ok=False)
    report={'browser':pin['browser_version'],'binary_sha256':pin['runtime']['chromium-headless-shell']['sha256'],
            'asset_manifest':args.manifest_version,'manifest_sha256':args.manifest_sha256,'worker_sha256':args.worker_sha256,
            'scope':'mobile logical viewport and simulated root font scale; native Chromium+SwiftShader, not Android device qualification',
            'cases':[],'errors':[],'external_requests':[]}
    def save(): (args.output/'results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    def image(p,row,tag):
        name=row['id']+'-'+tag+'.png'; png=p.screenshot(timeout=60000);(args.output/name).write_bytes(png)
        row.setdefault('screenshots',{})[name]=digest(png);save()
    def frames(p):
        p.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    origin='http://127.0.0.1:4197'
    with sync_playwright() as pw,pw.chromium.launch(executable_path=str(args.runtime/'chromium-headless-shell'),headless=True,
        args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as browser:
        assert browser.version==pin['browser_version']
        for w,h,scale in CASES:
            tag=f'{w}x{h}-{scale*100}'
            if args.only and args.only!=tag: continue
            row={'id':tag};report['cases'].append(row)
            with browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=True,is_mobile=True,
                    service_workers='block',reduced_motion='reduce') as ctx:
                def route(r):
                    if not r.request.url.startswith(origin+'/'):report['external_requests'].append('external blocked');r.abort();return
                    item=files.get(r.request.url[len(origin):]);assert item,r.request.url
                    r.fulfill(body=item[0],content_type=item[1])
                ctx.route('**/*',route);page=ctx.new_page();page.set_default_timeout(60000)
                page.on('pageerror',lambda e:report['errors'].append(str(e)[:250]))
                page.on('console',lambda m:report['errors'].append(m.text[:250]) if m.type=='error' or 'GL_INVALID_' in m.text or 'WebGL: INVALID_' in m.text else None)
                page.goto(origin+'/',wait_until='domcontentloaded');page.wait_for_function('window.__frames>2')
                page.add_style_tag(content=f'html {{font-size:{16*scale}px !important;}}')
                train=page.get_by_role('button',name='Тренировка',exact=True);train.focus();page.keyboard.press('Enter')
                page.wait_for_function("window.__dalveter.phase==='aim'");frames(page)
                row['initial']=page.evaluate(GEOM);row['checks']=checks(row['initial'],w,h);image(page,row,'initial')
                if all(row['checks'].values()):
                    # Open/close Info before shooting. Large-text compact
                    # portrait must use a native modal rather than obscure
                    # the power rail and other controls with inline pips.
                    info=page.get_by_role('button',name='Информация о ходе и шарах',exact=True)
                    info.tap();frames(page);image(page,row,'info')
                    dlg=page.locator('dialog:modal')
                    if scale==2 or w>h:
                        dlg.wait_for()
                        row['checks']['native_info_modal']=dlg.is_visible() and page.evaluate("document.querySelector('dialog:modal').contains(document.activeElement)")
                        dlg.focus();page.keyboard.press('Space');frames(page)
                        row['checks']['modal_space_no_shot']=page.evaluate("window.__dalveter.phase==='aim' && !window.__dalveter.moving && document.querySelector('#dv-power').style.transform==='scaleY(0)'")
                        close=dlg.get_by_role('button',name='К столу',exact=True)
                        row['close_geometry']=close.evaluate("""e=>{const r=e.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
                         return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,hit:e.contains(at),
                          glyphs:[...(()=>{const t=document.createRange();t.selectNodeContents(e);return t.getClientRects()})()].every(g=>g.left>=r.left-.5&&g.right<=r.right+.5&&g.top>=r.top-.5&&g.bottom<=r.bottom+.5)};}""")
                        g=row['close_geometry'];row['checks']['modal_close_fully_visible']=g['w']>=44 and g['h']>=44 and g['hit'] and g['glyphs'] and g['x']>=0 and g['y']>=0 and g['right']<=w+.5 and g['bottom']<=h+.5
                        save()
                        if not row['checks']['modal_close_fully_visible']:
                            row['status']='FAIL';save();print(tag,row['status'],row['checks'],flush=True);continue
                        close.tap();dlg.wait_for(state='detached')
                        row['checks']['modal_returns_focus']=info.evaluate("e=>document.activeElement===e")
                    else:
                        row['expanded']=page.evaluate(GEOM);row['checks']['expanded_primary_clear']=all(checks(row['expanded'],w,h).values())
                        info.tap()
                    frames(page)
                    row['after_info']=page.evaluate(GEOM)
                    row['checks']['info_closed_primary_clear']=all(checks(row['after_info'],w,h).values())
                    cdp=ctx.new_cdp_session(page)
                    page.evaluate("""()=>{window.qaPullEvents=[];const p=document.querySelector('[aria-label="Сила удара"]');
                     for(const t of ['pointerdown','pointermove','pointercancel','pointerup'])p.addEventListener(t,e=>qaPullEvents.push({type:e.type,trusted:e.isTrusted,pointerType:e.pointerType}));}""")
                    def touch(kind,xy=None):
                        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if xy is None else [{'x':xy[0],'y':xy[1],'id':1}]})
                    def charge():
                        p=page.evaluate(GEOM)['power'];xy=(p['x']+p['w']/2,p['y']+8)
                        touch('touchStart',xy);touch('touchMove',(xy[0],xy[1]+.35*p['h']))
                        page.wait_for_function("parseFloat(document.querySelector('#dv-power').style.transform.slice(7))>.3")
                    charge();image(page,row,'charged');touch('touchCancel');frames(page)
                    page.wait_for_function("document.querySelector('#dv-power').style.transform==='scaleY(0)'")
                    canceled=page.evaluate(GEOM);events=page.evaluate('qaPullEvents')
                    row['checks']['native_cancel_no_shot']=canceled['phase']=='aim' and not canceled['movement'] and all(e['trusted'] and e['pointerType']=='touch' for e in events) and any(e['type']=='pointercancel' for e in events)
                    if scale==2:
                        charge();touch('touchEnd')
                        page.wait_for_function("window.__dalveter.phase==='shot'&&window.__dalveter.moving")
                        row['checks']['native_release_moves_balls']=True
                        image(page,row,'shot')
                    else:
                        row['checks']['normal_cancel_does_not_spend_points']=canceled['points']==row['initial']['points']
                    row['events']=page.evaluate('qaPullEvents')
                row['status']='PASS' if all(row['checks'].values()) else 'FAIL'
                save();print(tag,row['status'],row['checks'],flush=True)
    report['status']='PASS' if all(r['status']=='PASS' for r in report['cases']) and not report['errors'] and not report['external_requests'] else 'FAIL'
    save();return 0 if report['status']=='PASS' else 1
if __name__=='__main__':raise SystemExit(main())
