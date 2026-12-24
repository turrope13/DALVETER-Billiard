package ru.dalveter.billiard.qa.runtime;

import android.Manifest;
import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewRenderProcess;
import android.widget.Button;
import android.widget.TextView;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Test APK ONLY. No app build/source changes, debugging or runtime page bridge.
 * Requires a fresh authorized disposable API35/36 emulator. Fixed synthetic
 * probes via Android instrumentation evaluateJavascript, never command input. */
public final class QaRuntimeInstrumentation extends Instrumentation {
    private static final String PKG="ru.dalveter.billiard.qa";
    private static final String TEST_PKG="ru.dalveter.billiard.qa.runtime";
    private static final String ENTRY="https://appassets.androidplatform.net/billiard/index.html";
    private static final long WAIT=15000;
    private Activity activity;
    private volatile int pauses,resumes;
    private String mode;
    private String probe;
    private int passed,failed;
    private final StringBuilder receipt=new StringBuilder();

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        String requested=args==null?"":args.getString("qa_mode","");
        mode="fresh".equals(requested)||"retained".equals(requested)?requested:"invalid";
        start();
    }
    @Override public void callActivityOnPause(Activity a) {
        super.callActivityOnPause(a);
        if(PKG.equals(a.getPackageName()))pauses++;
    }
    @Override public void callActivityOnResume(Activity a) {
        super.callActivityOnResume(a);
        if(PKG.equals(a.getPackageName()))resumes++;
    }
    private void note(String label, boolean ok) {
        if(ok)passed++;else failed++;
        receipt.append(ok?"PASS ":"FAIL ").append(label).append('\n');
        Bundle b=new Bundle();b.putString("stream",(ok?"PASS ":"FAIL ")+label+"\n");sendStatus(0,b);
    }
    private void require(boolean value,String label) {note(label,value);if(!value)throw new IllegalStateException(label);}
    private <T> T ui(Callable<T> action) throws Exception {
        AtomicReference<T> result=new AtomicReference<>();AtomicReference<Exception> err=new AtomicReference<>();
        runOnMainSync(()->{try{result.set(action.call());}catch(Exception e){err.set(e);}});
        if(err.get()!=null)throw err.get();return result.get();
    }
    private void waitUntil(Callable<Boolean> action,String label) throws Exception {
        long end=SystemClock.elapsedRealtime()+WAIT;
        while(SystemClock.elapsedRealtime()<end){if(Boolean.TRUE.equals(action.call()))return;SystemClock.sleep(80);}
        require(false,label+"_timeout");
    }
    private View find(View v,Class<?> type,String text) {
        if(type.isInstance(v)&&(text==null||v instanceof TextView&&text.contentEquals(((TextView)v).getText())))return v;
        if(v instanceof ViewGroup){ViewGroup group=(ViewGroup)v;for(int i=0;i<group.getChildCount();i++){View a=find(group.getChildAt(i),type,text);if(a!=null)return a;}}
        return null;
    }
    private WebView web() throws Exception {return ui(()->(WebView)find(activity.getWindow().getDecorView(),WebView.class,null));}
    private Object js(WebView w,String code) throws Exception {
        if(w==null)throw new IllegalStateException("No WebView");
        AtomicReference<String> result=new AtomicReference<>();CountDownLatch latch=new CountDownLatch(1);
        ui(()->{if(!ENTRY.equals(w.getUrl()))throw new IllegalStateException("Wrong local origin");w.evaluateJavascript(code,v->{result.set(v);latch.countDown();});return null;});
        if(!latch.await(8,TimeUnit.SECONDS))throw new IllegalStateException("Fixed test script timed out");
        String raw=result.get();if(raw==null)throw new IllegalStateException("Missing fixed script reply");
        // Never print raw evaluation data. Only controlled booleans/bounded
        // numeric coordinates and exact probe state are consumed here.
        return new JSONTokener(raw).nextValue();
    }
    private JSONObject json(WebView w,String expr) throws Exception {Object v=js(w,expr);if(!(v instanceof JSONObject))throw new IllegalStateException("Expected probe object");return (JSONObject)v;}
    private boolean bool(WebView w,String expr) throws Exception {return Boolean.TRUE.equals(js(w,expr));}
    private JSONObject page(WebView w) throws Exception {return json(w,"window.__dalveterQaRuntime.ui()");}
    private JSONObject profile(WebView w) throws Exception {return json(w,"window.__dalveterQaRuntime.profile()");}
    private String script() throws Exception {
        try(InputStream in=getContext().getAssets().open("runtime-probe.js")){
            ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[4096];int total=0,n;
            while((n=in.read(b))!=-1){total+=n;if(total>32768)throw new IllegalStateException("Unexpected test asset size");out.write(b,0,n);}
            return new String(out.toByteArray(),StandardCharsets.UTF_8);
        }
    }
    private WebView ready(String stage) throws Exception {
        waitUntil(()->{WebView w=web();return w!=null&&ui(()->ENTRY.equals(w.getUrl()));},stage+"_local_url");
        WebView w=web();require(w!=null,stage+"_webview");
        waitUntil(()->bool(w,"document.readyState==='complete' && typeof window.__frames==='number' && window.__frames>0 && document.body.textContent.includes('Частный стол')"),stage+"_first_frame");
        require(bool(w,probe),stage+"_test_probe_installed");
        JSONObject s=page(w);require(s.getBoolean("secure")&&s.getBoolean("rendered")&&s.getBoolean("menu"),stage+"_secure_rendered_menu");
        note(stage+"_native_profile_notice",s.getBoolean("notice"));
        note(stage+"_local_initial_resources",s.getBoolean("localOnly"));
        note(stage+"_network_file_content_settings",ui(()->{
            WebSettings x=w.getSettings();return x.getBlockNetworkLoads()&&!x.getAllowFileAccess()&&!x.getAllowContentAccess()
                &&!x.getAllowFileAccessFromFileURLs()&&!x.getAllowUniversalAccessFromFileURLs()
                &&x.getMixedContentMode()==WebSettings.MIXED_CONTENT_NEVER_ALLOW&&x.getJavaScriptEnabled()&&x.getDomStorageEnabled();
        }));
        return w;
    }
    private void checkInsets(WebView w,String label) throws Exception {
        note(label+"_insets",ui(()->{
            WindowInsets in=w.getRootWindowInsets();if(in==null)return false;
            Insets bars=in.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            Rect bounds=activity.getWindowManager().getCurrentWindowMetrics().getBounds();int[] xy=new int[2];w.getLocationOnScreen(xy);
            int l=xy[0],t=xy[1],r=l+w.getWidth(),b=t+w.getHeight();
            return w.getWidth()>0&&w.getHeight()>0&&l>=bounds.left+bars.left-1&&t>=bounds.top+bars.top-1&&r<=bounds.right-bars.right+1&&b<=bounds.bottom-bars.bottom+1;
        }));
    }
    private void tap(WebView w,String fixedButton) throws Exception {
        // Button names are only literals from this test; the probe itself has a
        // closed set. Query visible hit target, then send native touch input.
        String expr="window.__dalveterQaRuntime.buttonTarget("+JSONObject.quote(fixedButton)+")";
        AtomicReference<JSONObject> loc=new AtomicReference<>();
        waitUntil(()->{Object v=js(w,expr);if(v instanceof JSONObject){loc.set((JSONObject)v);return true;}return false;},"hit_"+fixedButton);
        JSONObject css=loc.get();float[] screen=ui(()->{int[] at=new int[2];w.getLocationOnScreen(at);return new float[]{at[0],at[1],w.getWidth(),w.getHeight()};});
        double sx=screen[2]/css.getDouble("w"),sy=screen[3]/css.getDouble("h");
        require(sx>0&&sy>0&&Math.abs(sx-sy)<.08,"coordinate_scale_"+fixedButton);
        float x=(float)(screen[0]+css.getDouble("x")*sx),y=(float)(screen[1]+css.getDouble("y")*sy);
        long t=SystemClock.uptimeMillis();MotionEvent down=MotionEvent.obtain(t,t,MotionEvent.ACTION_DOWN,x,y,0);down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try{sendPointerSync(down);}finally{down.recycle();}
        MotionEvent up=MotionEvent.obtain(t,SystemClock.uptimeMillis(),MotionEvent.ACTION_UP,x,y,0);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try{sendPointerSync(up);}finally{up.recycle();}
    }
    private void workerAndPolicy(WebView w) throws Exception {
        require(bool(w,"window.__dalveterQaRuntime.run()"),"start_fixed_worker_and_CSP_probe");
        waitUntil(()->{JSONObject s=json(w,"window.__dalveterQaRuntime.state");for(String k:new String[]{"worker","cspFetch","cspInline","specialAssetFetch","foreignWorker","noSw","fonts"})if("pending".equals(s.getString(k)))return false;return true;},"worker_policy");
        SystemClock.sleep(250); // CSP violation dispatch is asynchronous.
        JSONObject s=json(w,"window.__dalveterQaRuntime.state");
        note("actual_module_worker_post_reply_known_plan", "pass".equals(s.getString("worker"))&&s.getBoolean("workerMatched")&&s.getBoolean("directMatched")&&s.getBoolean("invalidReply"));
        if(s.opt("workerMs") instanceof Number){long ms=s.getLong("workerMs");Bundle b=new Bundle();b.putString("stream","OBS module_worker_reply_ms="+ms+" (diagnostic, not physical phone)\n");sendStatus(0,b);}
        note("CSP_blocks_same_origin_fetch", "pass".equals(s.getString("cspFetch"))&&s.getJSONObject("violations").getBoolean("connect"));
        note("CSP_blocks_injected_inline_script", "pass".equals(s.getString("cspInline"))&&s.getJSONObject("violations").getBoolean("script"));
        note("special_file_asset_fetch_denied", "pass".equals(s.getString("specialAssetFetch")));
        note("foreign_worker_denied", "pass".equals(s.getString("foreignWorker")));
        note("no_service_worker_registration_or_cache", "pass".equals(s.getString("noSw")));
        note("both_local_fonts_loaded", "pass".equals(s.getString("fonts")));
    }
    private void createSyntheticProgress(WebView w) throws Exception {
        require(profile(w).getBoolean("fresh")&&page(w).getBoolean("freshProgress"),"fresh_QA_profile_only");
        tap(w,"chalk");waitUntil(()->profile(w).getBoolean("coinsAfter"),"real_chalk_award");
        tap(w,"soft");tap(w,"call");waitUntil(()->profile(w).getBoolean("after"),"synthetic_profile_persisted");
        require(page(w).getBoolean("expectedProgress"),"actual_UI_300_points");
        note("synthetic_profile_only_boolean_verified",true);
    }
    private void glRecovery(WebView w) throws Exception {
        tap(w,"practice");waitUntil(()->"aim".equals(page(w).optString("phase")),"practice_aim");
        require(bool(w,"window.__dalveterQaRuntime.loseGL()"),"WEBGL_lose_context_available");
        waitUntil(()->bool(w,"document.body.textContent.includes('Потерян 3D-контекст')"),"explicit_GL_lost_overlay");
        long stop=page(w).getLong("frames");SystemClock.sleep(250);note("GL_frames_paused",page(w).getLong("frames")==stop);
        require(bool(w,"window.__dalveterQaRuntime.restoreGL()"),"synthetic_GL_restore_requested");
        waitUntil(()->bool(w,"document.body.textContent.includes('3D-контекст восстановлен')"),"explicit_GL_restore_ready");
        note("GL_no_implicit_resume",page(w).getLong("frames")==stop);
        tap(w,"resume");waitUntil(()->page(w).getLong("frames")>stop&&"aim".equals(page(w).optString("phase")),"GL_explicit_resume");
        note("GL_profile_unchanged",profile(w).getBoolean("after"));
        tap(w,"menu");waitUntil(()->page(w).getBoolean("menu"),"practice_menu_return");
    }
    private WebView rendererRecovery(WebView old) throws Exception {
        require(ui(()->{WebViewRenderProcess process=old.getWebViewRenderProcess();return process!=null&&process.terminate();}),"actual_renderer_terminate_API");
        waitUntil(()->ui(()->find(activity.getWindow().getDecorView(),WebView.class,null)==null&&find(activity.getWindow().getDecorView(),Button.class,"Повторить")!=null),"native_renderer_retry_panel");
        note("old_webview_removed",web()==null);
        ui(()->((Button)find(activity.getWindow().getDecorView(),Button.class,"Повторить")).performClick());
        WebView w=ready("renderer_recovered");require(w!=old,"new_webview_instance");require(profile(w).getBoolean("after")&&page(w).getBoolean("expectedProgress"),"renderer_recovery_profile_retained");return w;
    }
    private boolean accessibilityText(UiAutomation auto,String text,boolean click) {
        AccessibilityNodeInfo r=auto.getRootInActiveWindow();if(r==null||!PKG.contentEquals(r.getPackageName()))return false;
        for(AccessibilityNodeInfo n:r.findAccessibilityNodeInfosByText(text)){if(n.getText()==null||!text.contentEquals(n.getText()))continue;if(click)return n.performAction(AccessibilityNodeInfo.ACTION_CLICK);return true;}return false;
    }
    private static void runFixedShell(UiAutomation auto,String command) throws Exception {
        // Only fixed lifecycle input commands; no raw output/profile collected.
        try(InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(auto.executeShellCommand(command))){
            byte[] buf=new byte[256];while(in.read(buf)!=-1){}
        }
    }
    private void backgroundResume(WebView w) throws Exception {
        UiAutomation auto=getUiAutomation();
        int paused=pauses,resumed=resumes;
        runFixedShell(auto,"input keyevent 3"); // HOME, disposable emulator only
        waitUntil(()->pauses>paused&&ui(()->!activity.hasWindowFocus()),"native_background_pause");
        note("actual_activity_pause_dispatched",true);
        SystemClock.sleep(900);
        // Reorder the exact QA activity to front, not a new task/storage.
        runFixedShell(auto,"am start -n ru.dalveter.billiard.qa/.MainActivity --activity-reorder-to-front");
        waitUntil(()->resumes>resumed&&ui(()->activity.hasWindowFocus()),"native_foreground_resume");
        note("actual_activity_resume_dispatched",true);
        require(web()==w&&profile(w).getBoolean("after")&&page(w).getBoolean("menu"),"background_resume_keeps_webview_and_profile");
        waitUntil(()->bool(w,"document.visibilityState==='visible'"),"foreground_page_visible");
        long count=page(w).getLong("frames");
        waitUntil(()->page(w).getLong("frames")>count,"animation_resumed");
        note("foreground_page_visible_and_frames_resume",true);
    }
    private void backCancel(WebView w) throws Exception {
        UiAutomation auto=getUiAutomation();
        // Fixed BACK key injection to the disposable emulator's focused window.
        // Test API35/36 actual system dispatch; gesture Back remains a separate gate.
        runFixedShell(auto,"input keyevent 4");
        waitUntil(()->accessibilityText(auto,"Закрыть игру?",false),"android_back_confirm");
        require(accessibilityText(auto,"Остаться",true),"android_back_cancel_click");
        waitUntil(()->!accessibilityText(auto,"Закрыть игру?",false),"android_back_dialog_closed");
        note("back_cancel_keeps_profile_and_webview",web()==w&&profile(w).getBoolean("after")&&page(w).getBoolean("menu"));
    }
    private void landscape(WebView w) throws Exception {
        ui(()->{activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);return null;});
        waitUntil(()->ui(()->w.getWidth()>w.getHeight())&&page(w).getInt("width")>page(w).getInt("height"),"actual_landscape");
        checkInsets(w,"landscape");note("rotation_same_webview_profile",web()==w&&profile(w).getBoolean("after"));
        ui(()->{activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);return null;});
        waitUntil(()->ui(()->w.getHeight()>w.getWidth())&&page(w).getInt("height")>page(w).getInt("width"),"actual_portrait_return");
        checkInsets(w,"portrait_return");
    }
    @Override public void onStart() {
        try {
            require("fresh".equals(mode)||"retained".equals(mode),"explicit_fixed_mode");
            require(PKG.equals(getTargetContext().getPackageName())&&TEST_PKG.equals(getContext().getPackageName()),"exact_QA_test_and_target");
            require(Build.VERSION.SDK_INT==35||Build.VERSION.SDK_INT==36,"API35_or_36_only");
            require(getTargetContext().checkSelfPermission(Manifest.permission.INTERNET)==PackageManager.PERMISSION_DENIED,"target_has_no_INTERNET");
            probe=script();
            activity=startActivitySync(new Intent(Intent.ACTION_MAIN).setComponent(new ComponentName(PKG,PKG+".MainActivity")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            WebView w=ready("boot");checkInsets(w,"initial");
            if("fresh".equals(mode)){
                workerAndPolicy(w);
                createSyntheticProgress(w);
                glRecovery(w);
                w=rendererRecovery(w);
                backCancel(w);
                landscape(w);
                backgroundResume(w);
            }else require(profile(w).getBoolean("after")&&page(w).getBoolean("expectedProgress"),"force_stop_relaunch_profile_retained");
        }catch(Exception e){note("runtime_gate_stopped_"+e.getClass().getSimpleName(),false);}
        finally{
            if(activity!=null)try{ui(()->{activity.finish();return null;});}catch(Exception e){note("activity_teardown",false);}
            Bundle b=new Bundle();b.putString("stream","QA_RESULT mode="+mode+" passed="+passed+" failed="+failed+"\n");finish(failed==0?Activity.RESULT_OK:Activity.RESULT_CANCELED,b);
        }
    }
}
