#!/usr/bin/env python3
"""Actual Chromium touch/keyboard reachability of the Rules screen. No engine state injection."""
import argparse, importlib.metadata, json, sys, traceback
from pathlib import Path
from playwright.sync_api import sync_playwright

def main():
 if not __debug__: raise RuntimeError('No Python optimization')
 a=argparse.ArgumentParser(description=__doc__)
 for n in ('dist','runtime','output','qa-dir'):a.add_argument('--'+n,required=True,type=Path)
 for n in ('manifest-version','manifest-sha256','worker-sha256'):a.add_argument('--'+n,required=True)
 a.add_argument('--expect-fixed',action='store_true')
 a.add_argument('--pinch-only',action='store_true')
 a.add_argument('--origin',default='http://127.0.0.1:4173')
 a.add_argument('--pinch-dispatch',action='store_true',help='Use two explicit CDP contacts instead of native synth helper')
 a.add_argument('--font-scale',type=float,default=1,help='Synthetic root font factor after opening Rules; not OS/browser zoom')
 a.add_argument('--reference-rules-json',type=Path)
 a.add_argument('--only',choices=['320x568','390x844','568x320','1280x720','422x195'])
 a.add_argument('--skip-viewport',action='append',default=[],choices=['320x568','390x844','568x320','1280x720','422x195'],help='Resume matrix omitting explicitly completed viewports; receipts stay separate')
 arg=a.parse_args();reference=None
 if arg.reference_rules_json:
  ref=json.loads(arg.reference_rules_json.read_text());reference=sorted(x['text'] for x in ref['cases'][0]['initial']['list'])
  assert len(reference)==11
 sys.path.insert(0,str(arg.qa_dir.resolve()))
 from recover_browser import PIN, verify_runtime
 from smoke_browser import digest,verify_dist
 pin=json.loads(PIN.read_text());verify_runtime(arg.runtime,pin['runtime']);assert importlib.metadata.version('playwright')==pin['playwright_version']
 files=verify_dist(arg.dist,arg.manifest_version,arg.manifest_sha256,arg.worker_sha256)
 arg.output.mkdir(parents=True,exist_ok=False)
 report={'status':'IN_PROGRESS','expected_fixed':arg.expect_fixed,'manifest_version':arg.manifest_version,'manifest_sha256':arg.manifest_sha256,'worker_sha256':arg.worker_sha256,
         'browser':pin['browser_version'],'binary_sha256':pin['runtime']['chromium-headless-shell']['sha256'],'cases':[],'errors':[]}
 def save():(arg.output/'results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
 origin=arg.origin.rstrip('/')
 report['origin']=origin
 def measure(p):
  return p.evaluate(r"""() => {
    const heading=[...document.querySelectorAll('h2')].find(e=>e.textContent.trim()==='Как играют');
    const panel=heading?.closest('.club-rules-panel')||heading?.parentElement;
    const back=panel&&[...panel.querySelectorAll('button')].find(e=>e.textContent.trim()==='К столу');
    if(!panel||!back)throw Error('Missing rules panel and return');
    const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
    const b=box(back),q=box(panel),h=box(heading);
    const inside=z=>z.x>=0&&z.y>=0&&z.right<=innerWidth+.01&&z.bottom<=innerHeight+.01;
    const hit=z=>{const e=document.elementFromPoint(z.x+z.width/2,z.y+z.height/2);return !!e&&back.contains(e)};
    const list=[...panel.querySelectorAll('li')].map(e=>({text:e.textContent.trim(),...box(e)}));
    const scroll=panel.querySelector('.club-rules-scroll')||panel,scrollBox=box(scroll);
    const ancestors=[];for(let e=panel;e&&ancestors.length<6;e=e.parentElement){const css=getComputedStyle(e);ancestors.push({tag:e.tagName,overflowY:css.overflowY,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,scrollTop:e.scrollTop});}
    return {viewport:[innerWidth,innerHeight],heading:h,panel:q,back:b,back_inside:inside(b),back_hit:hit(b),back_min44:b.width>=44&&b.height>=44,
      list,fully_visible_rules:list.filter(z=>inside(z)&&z.y>=scrollBox.y-.1&&z.bottom<=scrollBox.bottom+.1).length,
      scroll:{...scrollBox,clientHeight:scroll.clientHeight,scrollHeight:scroll.scrollHeight,scrollTop:scroll.scrollTop,overflowY:getComputedStyle(scroll).overflowY,tabIndex:scroll.tabIndex},ancestors,
      heading_focused:document.activeElement===heading,return_focused:document.activeElement===back,scroll_focused:document.activeElement===scroll,
      last_rule_visible:list.length>0&&inside(list.at(-1))&&list.at(-1).y>=scrollBox.y-.1&&list.at(-1).bottom<=scrollBox.bottom+.1,
      document_scroll:[window.scrollY,document.documentElement.scrollTop,document.body.scrollTop]};
  }""")
 def measure_visual(p):
  return p.evaluate(r"""() => {
    const brand=document.querySelector('.club-brand'),masthead=brand?.parentElement,coins=brand?.nextElementSibling;
    const heading=document.getElementById('club-rules-title'),rulesHeader=heading?.parentElement,back=rulesHeader?.querySelector('button');
    if(!brand||!masthead||!coins||!heading||!rulesHeader||!back)throw Error('Missing Rules visual elements');
    const box=r=>({x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height});
    const bounds=e=>box(e.getBoundingClientRect());
    const rangeRects=(node,start=0,end=node.length)=>{const r=document.createRange();r.setStart(node,start);r.setEnd(node,end);return [...r.getClientRects()].filter(r=>r.width>0&&r.height>0).map(box)};
    const textRects=e=>{const walk=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let node,out=[];while(node=walk.nextNode())if(node.textContent.trim())out.push(...rangeRects(node));return out};
    const inside=(a,b)=>a.x>=b.x-1&&a.y>=b.y-1&&a.right<=b.right+1&&a.bottom<=b.bottom+1;
    const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))>1&&Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y))>1;
    const br=bounds(brand),cr=bounds(coins),mr=bounds(masthead),hr=bounds(rulesHeader),tr=bounds(heading),rr=bounds(back),viewport={x:0,y:0,right:innerWidth,bottom:innerHeight};
    const brandText=textRects(brand),coinText=textRects(coins),headingText=textRects(heading),buttonText=textRects(back);
    const words=[];const walk=document.createTreeWalker(heading,NodeFilter.SHOW_TEXT);let node;
    while(node=walk.nextNode())for(const w of node.textContent.matchAll(/\S+/gu))words.push({word:w[0],fragments:rangeRects(node,w.index,w.index+w[0].length)});
    const flags={
      masthead_children_inside:inside(br,mr)&&inside(cr,mr)&&inside(br,viewport)&&inside(cr,viewport),
      masthead_boxes_disjoint:!overlap(br,cr),
      brand_glyphs_inside_background:brandText.length>0&&brandText.every(z=>inside(z,br)),
      points_glyphs_inside_badge:coinText.length>0&&coinText.every(z=>inside(z,cr)),
      glyphs_do_not_overlap_badges:brandText.every(z=>!overlap(z,cr))&&coinText.every(z=>!overlap(z,br)),
      title_words_not_split:words.length===2&&words.every(w=>w.fragments.length===1),
      heading_and_return_disjoint:!overlap(tr,rr)&&headingText.every(z=>!overlap(z,rr))&&buttonText.every(z=>!overlap(z,tr)),
      title_and_return_glyphs_in_header:headingText.every(z=>inside(z,hr))&&buttonText.every(z=>inside(z,hr)),
      return_min44:rr.width>=44&&rr.height>=44,
    };
    return {brand:br,coins:cr,masthead:mr,rulesHeader:hr,heading:tr,back:rr,brandText,coinText,headingText,buttonText,words,flags,visual_pass:Object.values(flags).every(Boolean)};
  }""")
 def screenshot(p,row,label):
  blob=p.screenshot(timeout=60000);(arg.output/(label+'.png')).write_bytes(blob);row[label+'_sha256']=digest(blob)
 def rendered(p):
  n=p.evaluate('window.__frames');p.wait_for_function('n=>window.__frames>=n',arg=n+2)
 def swipe(cdp,x,y1,y2):
  cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y1,'id':1}]})
  for i in range(1,7):
   y=y1+(y2-y1)*i/6
   cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y,'id':1}]})
  cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
 try:
  with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/'chromium-headless-shell'),headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as b:
   assert b.version==pin['browser_version']
   cases=[(320,568),(390,844),(568,320),(1280,720),(422,195)] if not arg.pinch_only else [(390,844)]
   if arg.only:cases=[c for c in cases if f'{c[0]}x{c[1]}'==arg.only]
   cases=[c for c in cases if f'{c[0]}x{c[1]}' not in arg.skip_viewport]
   assert cases,'No test viewports selected'
   report['selected_viewports']=cases;save()
   for w,h in cases:
    with b.new_context(viewport=dict(width=w,height=h),device_scale_factor=1,service_workers='block',has_touch=True,is_mobile=arg.pinch_only,reduced_motion='reduce') as ctx:
     def route(r):
      if not r.request.url.startswith(origin+'/'):report['errors'].append('external page request blocked');r.abort();return
      asset=files.get(r.request.url[len(origin):]);assert asset,'Unverified local asset';r.fulfill(body=asset[0],content_type=asset[1])
     ctx.route('**/*',route);p=ctx.new_page();p.set_default_timeout(60000)
     p.on('pageerror',lambda e:report['errors'].append(str(e)[:250]))
     p.on('console',lambda m:report['errors'].append(m.text[:250]) if m.type=='error' or 'WebGL: INVALID_' in m.text or 'GL_INVALID_' in m.text else None)
     p.goto(origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>2')
     p.get_by_role('button',name='Правила',exact=True).tap(timeout=60000)
     p.get_by_role('heading',name='Как играют',exact=True).wait_for();rendered(p)
     row={'viewport':[w,h],'status':'IN_PROGRESS'};report['cases'].append(row)
     if arg.font_scale!=1:
      old_root=p.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)")
      old_rule=p.evaluate("parseFloat(getComputedStyle(document.querySelector('.club-rules-scroll li')).fontSize)")
      p.add_style_tag(content=f'html {{font-size:{old_root*arg.font_scale}px !important;}}')
      rendered(p)
      new_root=p.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)")
      new_rule=p.evaluate("parseFloat(getComputedStyle(document.querySelector('.club-rules-scroll li')).fontSize)")
      row['synthetic_root_font_px']=[old_root,new_root]
      row['synthetic_rule_font_px']=[old_rule,new_rule]
      assert new_root>=old_root*arg.font_scale and new_rule>=old_rule*arg.font_scale
     row['initial']=measure(p);row['visual']=measure_visual(p);screenshot(p,row,f'initial-{w}x{h}');save()
     assert row['visual']['visual_pass'],{'visual_failed':[k for k,v in row['visual']['flags'].items() if not v]}
     if reference is not None:
      assert sorted(x['text'] for x in row['initial']['list'])==reference,'original rule text changed'
      row['all_11_rule_texts_match_reference']=True
     i=row['initial'];cdp=ctx.new_cdp_session(p)
     if arg.pinch_only:
      q=i['scroll'];x=int(q['x']+q['width']/2);y=int(q['y']+q['height']/2)
      actions=p.evaluate("""() => {let e=(document.querySelector('.club-rules-scroll')||[...document.querySelectorAll('h2')].find(e=>e.textContent.trim()==='Как играют').parentElement);const r=[];while(e){r.push({tag:e.tagName,touchAction:getComputedStyle(e).touchAction,overflowY:getComputedStyle(e).overflowY,overscrollBehavior:getComputedStyle(e).overscrollBehavior});e=e.parentElement}return r}""")
      row['touch_actions']=actions
      if arg.expect_fixed:assert all(a['touchAction']=='auto' for a in actions),actions
      p.evaluate("""() => {window.__pinchTrace=[];for(let type of ['touchstart','touchmove','touchend','touchcancel','pointercancel'])document.addEventListener(type,e=>window.__pinchTrace.push({type:e.type,trusted:e.isTrusted,touches:e.touches?.length??null,defaultPrevented:e.defaultPrevented}),{passive:true,capture:true});}""")
      before=p.evaluate("visualViewport.scale")
      row['native_pinch_before']=before;save()
      def pinch(a,b):
       def contacts(d):return [{'x':x-d,'y':y,'id':1},{'x':x+d,'y':y,'id':2}]
       cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':contacts(a)})
       p.wait_for_timeout(60)
       for i in range(1,13):
        cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':contacts(a+(b-a)*i/12)})
        p.wait_for_timeout(35)
       cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
      # Actual Chromium native gesture synthesis, not merely setting scale.
      if arg.pinch_dispatch:pinch(35,90)
      else:cdp.send('Input.synthesizePinchGesture',{'x':x,'y':y,'scaleFactor':1.5,'relativeSpeed':700,'gestureSourceType':'touch'})
      p.wait_for_timeout(500)
      after=p.evaluate("visualViewport.scale")
      row['native_pinch_before_after']=[before,after]
      row['actual_touch_event_trace']=p.evaluate("window.__pinchTrace");screenshot(p,row,'pinch-zoomed');save()
      assert after>before*1.2,f'Actual pinch failed scale threshold {before} → {after}'
      if arg.pinch_dispatch:pinch(90,35)
      else:cdp.send('Input.synthesizePinchGesture',{'x':x,'y':y,'scaleFactor':before/after,'relativeSpeed':700,'gestureSourceType':'touch'})
      p.wait_for_timeout(500)
      restored=p.evaluate("visualViewport.scale")
      row['native_pinch_restored']=restored;save()
      assert abs(restored-before)<.05,f'Pinch out successful but return scale {restored}!="initial {before}"'
      rendered(p);j=measure(p);assert j['back_inside'] and j['back_hit']
      back=j['back'];p.touchscreen.tap(back['x']+back['width']/2,back['y']+back['height']/2)
      p.get_by_role('button',name='Правила',exact=True).wait_for()
      row['status']='PASS';row['native_pinch_and_return']=True;save();print('PASS native pinch',before,after,flush=True);continue

     if arg.font_scale!=1:
      # At 200% some instructions legitimately span more lines than the
      # reading viewport. Track every text range fragment (not entire <li> at once).
      q=i['scroll'];assert i['back_inside'] and i['back_hit'] and i['back_min44']
      visible=set();trail=[]
      def fragments():
       return p.evaluate("""() => [...document.querySelectorAll('.club-rules-scroll li')].map(e=>{
        const range=document.createRange();range.selectNodeContents(e);
        return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>({x:r.x,y:r.y,right:r.right,bottom:r.bottom}))
       })""")
      original_fragments=fragments()
      counts=[len(z) for z in original_fragments]
      assert len(counts)==11 and all(counts)
      expected={(a,b) for a,n in enumerate(counts) for b in range(n)}
      def collect(z):
       box=z['scroll'];assert z['back_inside'] and z['back_hit'] and z['back_min44']
       f=fragments();assert [len(z) for z in f]==counts
       for a,items in enumerate(f):
        for b,rect in enumerate(items):
         if rect['x']>=max(0,box['x'])-.1 and rect['right']<=min(w,box['right'])+.1 and rect['y']>=max(0,box['y'])-.1 and rect['bottom']<=min(h,box['bottom'])+.1:visible.add((a,b))
       trail.append({'scrollTop':box['scrollTop'],'text_fragments_cumulative':len(visible),'rules_all_fragments_read':sum(all((a,b) in visible for b in range(n)) for a,n in enumerate(counts))})
      collect(i)
      row['font_scale_reading_trail']=trail
      row['font_scale_text_fragment_counts']=counts
      row['font_scale_text_fragments_total']=len(expected)
      row['font_scale_text_fragments_visible']=len(visible)
      save()
      p.mouse.move(q['x']+q['width']/2,q['y']+q['height']/2)
      while visible!=expected:
       before=trail[-1]['scrollTop']
       if before+q['clientHeight']>=q['scrollHeight']-2:break
       p.mouse.wheel(0,max(20,int(q['clientHeight']*.63)))
       p.wait_for_function("before=>document.querySelector('.club-rules-scroll').scrollTop>before",arg=before,timeout=15000)
       p.wait_for_timeout(120)
       j=measure(p);collect(j)
       row['font_scale_text_fragments_visible']=len(visible);save()
       if before==j['scroll']['scrollTop']:break
       assert len(trail)<=45
      row['all_11_rules_fully_reachable']=visible==expected
      row['font_scale_text_fragments_missing']=sorted(expected-visible)
      j=measure(p);screenshot(p,row,'font-scale-reading-end');save()
      assert visible==expected,{'missing':sorted(expected-visible),'trail':trail}
      back=j['back'];p.touchscreen.tap(back['x']+back['width']/2,back['y']+back['height']/2)
      p.get_by_role('button',name='Правила',exact=True).wait_for()
      row['trusted_return_worked']=True;row['status']='PASS';save()
      print('PASS synthetic font',row['synthetic_root_font_px'],row['synthetic_rule_font_px'],'visible text fragments',len(visible),'of',len(expected),'steps',len(trail),flush=True);continue
     q=i['scroll'] if arg.expect_fixed else i['panel'];x=max(8,min(w-8,q['x']+q['width']/2));y1=min(h-8,q['bottom']-6);y2=max(6,q['y']+6)
     if y2<y1-10:
      swipe(cdp,x,y1,y2);p.wait_for_timeout(300);rendered(p)
     row['after_swipe']=measure(p);screenshot(p,row,f'after-swipe-{w}x{h}');save()
     j=row['after_swipe']
     row['actual_scroll_changed']=i['scroll']['scrollTop']!=j['scroll']['scrollTop'] or i['document_scroll']!=j['document_scroll']
     if arg.expect_fixed:
      # Prove full reading reach using actual browser wheel input (touch swipe above
      # separately proves touch scrolling). A persistent return is never scrolled.
      if i['scroll']['scrollHeight']>i['scroll']['clientHeight']+1:
       p.mouse.move(x,max(q['y']+2,min(h-2,(q['y']+q['bottom'])/2)))
       p.mouse.wheel(0,2000)
       p.wait_for_function("() => {let e=document.querySelector('.club-rules-scroll');return e.scrollTop+e.clientHeight>=e.scrollHeight-2}",timeout=15000)
       rendered(p)
      row['end_of_rules']=measure(p);screenshot(p,row,f'end-{w}x{h}');j=row['end_of_rules'];save()
     row['return_reachable_without_programmatic_scroll']=j['back_inside'] and j['back_hit'] and j['back_min44']
     # Real viewport-coordinate tap only, never locator.scrollIntoView to mask clipped return.
     if row['return_reachable_without_programmatic_scroll']:
      b0=j['back'];p.touchscreen.tap(b0['x']+b0['width']/2,b0['y']+b0['height']/2)
      p.get_by_role('button',name='Правила',exact=True).wait_for()
      row['trusted_return_worked']=True
     else:row['trusted_return_worked']=False
     if arg.expect_fixed:
      assert row['trusted_return_worked']
      p.wait_for_function("document.activeElement?.textContent?.trim()==='Правила'",timeout=15000)
      # Keyboard navigation: open again with focused Rules, verify focus starts in
      # guide, Tab reaches persistent return then the scroll region, ESC returns.
      p.keyboard.press('Enter');p.get_by_role('heading',name='Как играют',exact=True).wait_for()
      p.wait_for_function("document.activeElement?.id==='club-rules-title'",timeout=15000)
      p.keyboard.press('Tab');assert p.evaluate("document.activeElement?.classList.contains('club-rules-return')"),'return not next in keyboard order'
      p.keyboard.press('Tab');assert p.evaluate("document.activeElement?.classList.contains('club-rules-scroll')"),'scroll area is not keyboard reachable'
      reopened=measure(p)
      if reopened['scroll']['scrollHeight']>reopened['scroll']['clientHeight']+1:
       p.keyboard.press('End')
       p.wait_for_function("() => {let e=document.querySelector('.club-rules-scroll');return e.scrollTop+e.clientHeight>=e.scrollHeight-2}",timeout=15000)
       bottom=measure(p);assert bottom['last_rule_visible'] and bottom['back_inside'] and bottom['back_hit']
       p.keyboard.press('Home');p.wait_for_function("document.querySelector('.club-rules-scroll').scrollTop<=1",timeout=15000)
      row['keyboard_scroll_and_top_return']=True
      p.keyboard.press('Escape');p.get_by_role('button',name='Правила',exact=True).wait_for()
      p.wait_for_function("document.activeElement?.textContent?.trim()==='Правила'",timeout=15000)
      row['keyboard_focus_and_escape_return']=True
      row['all_original_rules_count']=len(i['list'])
      row['status']='PASS' if i['back_inside'] and i['back_hit'] and i['back_min44'] and i['heading_focused'] and row['trusted_return_worked'] and len(i['list'])==11 and j['last_rule_visible'] and (i['scroll']['scrollHeight']<=i['scroll']['clientHeight']+1 or row['actual_scroll_changed']) else 'FAIL'
     else:
      row['status']='BASELINE_REACHABLE' if row['trusted_return_worked'] else 'BASELINE_CLIPPED'
      expected_baseline_reachable=(w,h) in ((390,844),(1280,720))
      assert row['trusted_return_worked']==expected_baseline_reachable, 'C8 reachability baseline changed'
      assert expected_baseline_reachable or not row['actual_scroll_changed'], 'C8 clipped baseline unexpectedly scrolls'
     print(w,h,row['status'],'panel',i['panel'],'return',i['back'],'after',j['back'],'scroll',row['actual_scroll_changed'],flush=True);save()
  report['status']='PASS' if not report['errors'] and len(report['cases'])==len(cases) and (not (arg.expect_fixed or arg.pinch_only) or all(r['status']=='PASS' for r in report['cases'])) else 'FAIL';save()
 except Exception as e:
  report['status']='FAIL';report['failure_type']=type(e).__name__;report['failure_line']=traceback.extract_tb(e.__traceback__)[-1].lineno;report['failure']=str(e)[:1000];save();raise
if __name__=='__main__':main()
