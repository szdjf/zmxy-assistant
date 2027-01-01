package com.zmxy.xiaomengbao;

import android.animation.ArgbEvaluator;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.AlphaAnimation;
import android.view.animation.Animation;
import android.view.animation.RotateAnimation;
import android.view.animation.ScaleAnimation;
import android.view.animation.TranslateAnimation;
import android.view.animation.OvershootInterpolator;
import android.view.animation.Transformation;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.webkit.JavascriptInterface;
import android.webkit.CookieManager;
import android.webkit.JsPromptResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * 小梦宝 v2：纯手机单机版。
 * 1) 登录 WebView：用户点「开始游戏」登录 4399，自动取出带票据的 client URL
 * 2) 游戏 WebView：直接加载 client URL，本地注入 0.5.11 引擎 + 事件桥
 * 3) 控制台 WebView：可爱风界面，经 window.__ZM_APP__ 与引擎通信
 * 全程不依赖电脑、不依赖服务器。
 */
public class MainActivity extends Activity {
  private static final String TAG = "XMB";
  private static final String GAME_PAGE = "https://www.4399.com/flash/210650.htm";
  private static final String CONSOLE_URL = "file:///android_asset/index.html";
  private static final int MAX_LOGS = 600;
  private static final int MAX_RAW_LOGS = 4000;

  private FrameLayout root;
  private WebView loginWv, gameWv, consoleWv;
  private View fab, tipBar;
  private FrameLayout splash;
  private long splashShownAt;
  private TextView tvSplashStatus;
  private TextView tvSplashPct;
  private LinearLayout loginColumn, guideBody;
  private TextView tvGuideTitle, tvGuideStatus, tvGuideToggle, fabBubble;
  private TextView[] guideSteps;
  private boolean guideCollapsed = false;
  private final Handler handler = new Handler(Looper.getMainLooper());

  private String engineJs = "";
  private boolean engineInjected = false;
  private int injectTries = 0;
  private String clientUrl = "";

  private final List<JSONObject> logs = new ArrayList<JSONObject>();
  private final List<JSONObject> rawLogs = new ArrayList<JSONObject>();
  private long rawLogSeq = 0;
  private final java.util.LinkedHashMap<String, JSONObject> rewardAgg = new java.util.LinkedHashMap<>();
  private String lastSummary = "";
  private int logSeq = 0;
  private String state = "idle";
  private String moduleId = "";
  private long startedAt = 0;
  private boolean paused = false;
  private JSONObject last = null;
  private volatile JSONObject progressObj = null;
  private volatile long endedAt = 0;
  private volatile double lastCostSec = 0;
  private volatile boolean lastOk = true;
  private volatile String lastModuleId = "";
  private boolean bootAutoStarted = false;
  private volatile String bootAutoState = "pending";
  private final List<String> bootFailedIds = new ArrayList<String>();
  private volatile JSONObject bootFailReasons = new JSONObject();
  private AlertDialog bootDialog = null;
  private long lastIssueDialogAt = 0;

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    WebView.setWebContentsDebuggingEnabled(true);
    getWindow().setStatusBarColor(Color.parseColor("#FFF4F0"));
    getWindow().setNavigationBarColor(Color.parseColor("#FFF4F0"));
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

    root = new FrameLayout(this);
    root.setBackgroundColor(Color.parseColor("#FFF4F0"));
    setContentView(root);

    engineJs = readAsset("bot_bundle.js");
    if (engineJs == null || engineJs.length() < 1000) toast("引擎资源缺失，请重装 APK");

    // --- 启动画面（独立 APP 体感：品牌启动页盖住一切，游戏在后台静默加载） ---
    buildSplash();

    // --- 登录 WebView（后台静默加载，登录页不出现在用户面前；需要人工登录时才亮出） ---
    loginWv = mkWebView(false);
    // 使用桌面 UA 避免 4399 跳转移动详情页，桌面页登录后自动加载游戏 iframe（自签最新票据）
    loginWv.getSettings().setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
    loginColumn = new LinearLayout(this);
    loginColumn.setOrientation(LinearLayout.VERTICAL);
    buildLoginGuideCard();
    LinearLayout.LayoutParams lwLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
    loginColumn.addView(loginWv, lwLp);
    root.addView(loginColumn, lp(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    loginColumn.setVisibility(View.GONE);
    loginWv.addJavascriptInterface(new Object() {
      @JavascriptInterface
      public void onClientUrl(String url) {
        if (url == null || !url.contains("client-zmxyol")) return;
        handler.post(new Runnable() { public void run() { startGame(url); } });
      }
    }, "ZMFrame");

    // --- 游戏 WebView（先隐藏） ---
    gameWv = mkWebView(true);
    gameWv.setVisibility(View.GONE);
    root.addView(gameWv, lp(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    gameWv.addJavascriptInterface(new Object() {
      @JavascriptInterface
      public void onEvent(String evt, String data) {
        handleEngineEvent(evt, data);
      }
    }, "ZMGame");

    // --- 控制台 WebView（覆盖层，先隐藏） ---
    consoleWv = mkWebView(false);
    consoleWv.getSettings().setTextZoom(88);
    consoleWv.setVisibility(View.INVISIBLE);
    root.addView(consoleWv, lp(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    consoleWv.addJavascriptInterface(new HostBridge(), "ZMHost");
    consoleWv.loadUrl(CONSOLE_URL);

    // --- 登录引导由顶部步骤悬浮卡承担；tipBar 指向整个登录列，进入游戏时统一隐藏 ---
    tipBar = loginColumn;

    // --- 悬浮球（带「助」字标识，可拖动，点击开关控制台） ---
    TextView fabTv = new TextView(this);
    fab = fabTv;
    int dp = (int) getResources().getDisplayMetrics().density;
    int size = 54 * dp;
    GradientDrawable gd = new GradientDrawable();
    gd.setShape(GradientDrawable.OVAL);
    gd.setColor(Color.parseColor("#FF8FB1"));
    gd.setStroke(2 * dp, Color.WHITE);
    fabTv.setBackground(gd);
    fabTv.setText("助");
    fabTv.setTextColor(Color.WHITE);
    fabTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 21);
    fabTv.setTypeface(Typeface.DEFAULT_BOLD);
    fabTv.setGravity(Gravity.CENTER);
    fab.setElevation(6 * dp);
    root.addView(fab, new FrameLayout.LayoutParams(size, size, Gravity.BOTTOM | Gravity.RIGHT) {{
      rightMargin = 16 * dp; bottomMargin = 100 * dp;
    }});

    // 悬浮球旁首次提示气泡（打开一次控制台后自动消失）
    fabBubble = new TextView(this);
    fabBubble.setText("点我打开控制台");
    fabBubble.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
    fabBubble.setTextColor(Color.parseColor("#E05580"));
    fabBubble.setPadding(12 * dp, 6 * dp, 12 * dp, 6 * dp);
    GradientDrawable bbd = new GradientDrawable();
    bbd.setColor(Color.WHITE);
    bbd.setCornerRadius(16 * dp);
    bbd.setStroke(dp, Color.parseColor("#FFB8CE"));
    fabBubble.setBackground(bbd);
    FrameLayout.LayoutParams bbLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.RIGHT);
    bbLp.rightMargin = 76 * dp;
    bbLp.bottomMargin = 116 * dp;
    root.addView(fabBubble, bbLp);
    fabBubble.setVisibility(View.GONE);
    setupFab();
    fab.setVisibility(View.GONE);
    // 启动画面置顶：FrameLayout 后加的子视图会盖住它，必须手动提到最上层
    root.bringChildToFront(splash);

    CookieManager cm = CookieManager.getInstance();
    cm.setAcceptCookie(true);
    cm.setAcceptThirdPartyCookies(loginWv, true);
    cm.setAcceptThirdPartyCookies(gameWv, true);

    // 从外部私有目录读取 cookie JSON（一次性导入后删除文件）
    try {
      java.io.File ckFile = new java.io.File(getExternalFilesDir(null), "ckjs.json");
      Log.i(TAG, "ckjs file exists=" + ckFile.exists() + " path=" + ckFile.getAbsolutePath());
      if (ckFile.exists()) {
        int len = (int) ckFile.length();
        byte[] b = new byte[len];
        java.io.FileInputStream fis = new java.io.FileInputStream(ckFile);
        int off = 0, r;
        while (off < len && (r = fis.read(b, off, len - off)) > 0) off += r;
        fis.close();
        pendingCkJs = new String(b, StandardCharsets.UTF_8);
        ckApplied = false;
        ckFile.delete();
        Log.i(TAG, "loaded ckjs len=" + pendingCkJs.length());
      }
    } catch (Exception e) { Log.w(TAG, "ckjs read err: " + e); }

    // 首次调试支持通过 -e cookiesB64 导入 4399 登录 Cookie（系统 CookieManager 自动持久化）
    String ckB64 = getIntent() == null ? null : getIntent().getStringExtra("cookiesB64");
    if (ckB64 != null && ckB64.length() > 10) {
      try {
        String raw = new String(android.util.Base64.decode(ckB64, android.util.Base64.DEFAULT), StandardCharsets.UTF_8);
        int cnt = 0;
        for (String line : raw.split("\n")) {
          int tab = line.indexOf('\t');
          if (tab > 0) {
            String dom = line.substring(0, tab).trim().replaceFirst("^\\.", "");
            String val = line.substring(tab + 1).trim();
            cm.setCookie("https://" + dom + "/", val, new ValueCallback<Boolean>() {
              @Override public void onReceiveValue(Boolean ok) { if (!ok) Log.w(TAG, "setCookie returned false"); }
            });
            cnt++;
          }
        }
        cm.flush();
        String back = cm.getCookie("https://www.4399.com/");
        Log.i(TAG, "imported cookies count=" + cnt + " readbackLen=" + (back == null ? -1 : back.length()) + " hasPauth=" + (back != null && back.contains("Pauth=")));
      } catch (Exception e) { Log.w(TAG, "cookie import: " + e.getMessage()); }
    }

    // 支持通过 -e clientUrl 传入客户端地址（调试备用；票据有时效，正常走 loginWv 自签）
    String preClient = getIntent() == null ? null : getIntent().getStringExtra("clientUrl");
    if (preClient != null && preClient.contains("client-zmxyol")) startGame(preClient);
    else loginWv.loadUrl(GAME_PAGE);
  }

  private String pendingCkJs = null;
  private boolean ckApplied = false;

  private FrameLayout.LayoutParams lp(int w, int h) { return new FrameLayout.LayoutParams(w, h); }
  private FrameLayout.LayoutParams lp(int w, int h, int g) { return new FrameLayout.LayoutParams(w, h, g); }

  @SuppressLint("SetJavaScriptEnabled")
  private WebView mkWebView(boolean game) {
    WebView wv = new WebView(this);
    WebSettings s = wv.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(true);
    s.setAllowContentAccess(true);
    s.setAllowFileAccessFromFileURLs(true);
    s.setAllowUniversalAccessFromFileURLs(true);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    s.setUseWideViewPort(true);
    s.setLoadWithOverviewMode(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setCacheMode(WebSettings.LOAD_DEFAULT);
    s.setTextZoom(100);
    s.setUserAgentString("Mozilla/5.0 (Linux; Android 9; MI 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36");
    if (game) s.setJavaScriptCanOpenWindowsAutomatically(true);
    wv.setWebChromeClient(new WebChromeClient());
    wv.setWebViewClient(new WebViewClient() {
      @Override
      public void onPageFinished(WebView view, String url) {
        if (view == loginWv) {
          Log.i(TAG, "loginWv pageFinished: " + url);
          view.evaluateJavascript(watchFrameJs(), null);
          view.evaluateJavascript("(function(){var ok=false;try{ok=document.cookie.indexOf('Pauth=')>=0||document.cookie.indexOf('Pauth')>=0;}catch(e){}return ok?'1':'0';})()",
            new ValueCallback<String>() { @Override public void onReceiveValue(String v) {
              if ("\"1\"".equals(v)) {
                setSplashStatus("登录状态有效，正在自动进入游戏…");
              } else if (loginColumn.getVisibility() == View.GONE) {
                // 无有效登录态：亮出登录引导（唯一需要用户看见浏览器页的场景）
                showLoginUi();
              }
            }});
          if (!ckApplied && pendingCkJs != null) {
            ckApplied = true;
            final String js = "(function(){var arr=" + pendingCkJs + ";for(var i=0;i<arr.length;i++){try{document.cookie=arr[i];}catch(e){}}"
              + "var ok=document.cookie.indexOf('Pauth')>=0;return JSON.stringify({set:arr.length,hasPauth:ok,ckLen:document.cookie.length});})()";
            view.evaluateJavascript(js, new ValueCallback<String>() {
              @Override public void onReceiveValue(String v) {
                Log.i(TAG, "ck applied result: " + v);
                if (loginWv != null) loginWv.loadUrl(GAME_PAGE);
              }
            });
            return;
          }
          if (url != null && url.contains("h.4399.com")) {
            handler.postDelayed(new Runnable() { public void run() {
              if (loginWv != null && loginWv.getVisibility() == View.VISIBLE) {
                loginWv.evaluateJavascript("(function(){var a=document.querySelector('a.wyc_start_game');if(a){a.click();return 'clicked';}return 'no_btn';})()",
                  new ValueCallback<String>() { @Override public void onReceiveValue(String s) { Log.i(TAG, "auto start click: " + s); } });
              }
            } }, 2500);
          }
        } else if (view == gameWv) {
          injectTries = 0;
          handler.postDelayed(new Runnable() { public void run() { tryInjectEngine(); } }, 1200);
        } else if (view == consoleWv) {
          // 真桥已在 HTML 顶部定义，无需再注入
        }
      }
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, String url) {
        return false;
      }
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        // 登录 WebView：拦截嵌套游戏 iframe 的客户端主文档请求，拿到完整带签名票据 URL（不受跨域限制）
        if (view == loginWv && "GET".equals(request.getMethod())) {
          final String full = request.getUrl().toString();
          if (full.contains("client-zmxyol") && full.contains("userId=") && full.contains("sign=")) {
            final android.net.Uri u = request.getUrl();
            if ("/client/".equals(u.getPath()) || "/client".equals(u.getPath())) {
              Log.i(TAG, "captured fresh clientUrl from loginWv");
              handler.post(new Runnable() { public void run() { startGame(full); } });
              return new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream("<html><body>正在进入小梦宝...</body></html>".getBytes(StandardCharsets.UTF_8)));
            }
          }
        }
        if (view == gameWv && "GET".equals(request.getMethod())) {
          String path = request.getUrl().getPath();
          String host = request.getUrl().getHost();
          if (host != null && host.contains("client-zmxyol") && "/client/".equals(path)) {
            try {
              HttpURLConnection c = (HttpURLConnection) new URL(request.getUrl().toString()).openConnection();
              c.setConnectTimeout(10000);
              c.setReadTimeout(15000);
              if (c.getResponseCode() == 200) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                InputStream is = c.getInputStream();
                byte[] buf = new byte[8192]; int n;
                while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
                is.close(); c.disconnect();
                String html = new String(bo.toByteArray(), "utf-8");
                if (html.contains("<head>") || html.contains("<HEAD>")) {
                  String uid = request.getUrl().getQueryParameter("userId");
                  if (uid == null) uid = "";
                  String stub = "<script>(function(){try{var uid='" + uid.replaceAll("[^0-9]", "") + "';"
                    + "if(uid){localStorage.setItem('zmonline_'+uid,JSON.stringify({agreement:true}));}"
                    + "localStorage.setItem('NOTICE_AUTOVER','278');}catch(e){}})();"
                    + "window.H5API=window.H5API||{postMessage:function(){},verifyState:function(c){c&&c({data:{needVerify:false}});},openVerify:function(){},"
                    + "roleLogin:function(){},logout:function(){},openPay:function(){},reloadGame:function(){},"
                    + "isBindingPhone:function(c){c&&c({isBinding:true});},bindingPhone:function(){},checkWord:function(){}};</script>";
                  html = html.replaceFirst("(?i)<head>", "<head>" + stub);
                  Log.i(TAG, "injected preseed into client html uid=" + uid);
                  return new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(html.getBytes("utf-8")));
                }
              }
            } catch (Exception e) { Log.w(TAG, "intercept: " + e.getMessage()); }
          }
        }
        return null;
      }
    });
    return wv;
  }

  /** 轮询外层页 iframe 的 src，拿到 4399 登录后下发的带票据客户端地址 */
  private String watchFrameJs() {
    return "(function(){if(window.__ZM_FRAME_WATCH__)return;window.__ZM_FRAME_WATCH__=1;var last='';" +
      "function find(){var u='';try{var es=performance.getEntriesByType('resource');for(var i=es.length-1;i>=0;i--){" +
      "var n=es[i].name||'';if(n.indexOf('client-zmxyol')>=0&&n.indexOf('userId=')>=0&&n.indexOf('sign=')>=0&&/\\/client\\/?/.test(n)){u=n;break;}}" +
      "if(!u){var fs=document.querySelectorAll('iframe');for(var j=0;j<fs.length;j++){var s=fs[j].src||'';if(s.indexOf('client-zmxyol')>=0&&s.indexOf('userId=')>=0){u=s;break;}}}}catch(e){}return u;}" +
      "function check(){var u=find();if(u&&u!==last){last=u;window.ZMFrame.onClientUrl(u);}setTimeout(check,800);}check();})();";
  }

  /** 注入引擎 + 事件桥 */
  private void tryInjectEngine() {
    if (engineInjected || gameWv == null) return;
    if (++injectTries > 60) { toast("游戏加载超时，请重启 APP"); return; }
    gameWv.evaluateJavascript(
      "(function(){return (typeof cc==='object'&&typeof netHandler==='object'&&typeof ModelManager==='object')?1:0;})()",
      new ValueCallback<String>() {
        @Override public void onReceiveValue(String v) {
          if (engineInjected) return;
          if (!"1".equals(v)) {
            handler.postDelayed(new Runnable() { public void run() { tryInjectEngine(); } }, 1000);
            return;
          }
          gameWv.evaluateJavascript(engineJs + "\n" + engineBridgeJs(), new ValueCallback<String>() {
            @Override public void onReceiveValue(String r) {
              Log.i(TAG, "engine inject: " + r);
              engineInjected = true;
              handler.post(new Runnable() { public void run() {
                // 启动画面保持盖住游戏加载页，直到主城进入（避免 4399 加载页闪现）
                tipBar.setVisibility(View.GONE);
                loginWv.setVisibility(View.GONE);
                loginWv.destroy();
                setSplashStatus("正在进入主城…");
                // 兜底：90 秒仍未进主城则撤下启动画面（防止卡死看不到游戏）
                handler.postDelayed(new Runnable() { public void run() { hideSplash(); } }, 90000);
                gameWv.evaluateJavascript(autoCityPollJs(), null);
                startStatusRefresh();
              }});
            }
          });
        }
      });
  }

  /** 把引擎的 postMessage 事件转发到原生 */
  private String engineBridgeJs() {
    return "(function(){if(window.__ZM_NATIVE_BRIDGE__)return;window.__ZM_NATIVE_BRIDGE__=1;" +
      "window.addEventListener('message',function(e){var d=e.data;if(d&&d.__zmExtEvt){" +
      "try{window.ZMGame.onEvent(d.__zmExtEvt,JSON.stringify(d.data));}catch(err){}}},false);})();";
  }

  /** 定时刷新状态快照，供控制台同步读取 */
  private String statusCache = "{\"ok\":false}";
  private long lastReloginAt = 0;
  private void startStatusRefresh() {
    handler.postDelayed(new Runnable() {
      @Override public void run() {
        if (gameWv != null && engineInjected) {
          gameWv.evaluateJavascript(statusExpr(), new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
              try {
                JSONObject o = new JSONObject(unwrapJs(v));
                o.put("running", ("running".equals(state) || "paused".equals(state)) ? moduleId : "");
                o.put("paused", paused);
                o.put("startedAt", startedAt);
                if (progressObj != null) o.put("progress", new JSONObject(progressObj.toString()));
                o.put("endedAt", endedAt);
                o.put("costSec", lastCostSec);
                o.put("lastOk", lastOk);
                o.put("lastModuleId", lastModuleId);
                o.put("bootAutoState", bootAutoState);
                synchronized (bootFailedIds) { o.put("bootFailedIds", new JSONArray(bootFailedIds)); }
                o.put("bootFailReasons", bootFailReasons);
                statusCache = o.toString();
              } catch (Exception e) { Log.w(TAG, "status parse: " + e.getMessage()); }
              try {
                if (engineInjected && !bootAutoStarted && new JSONObject(statusCache).optBoolean("inCity", false) && "idle".equals(state)) {
                  bootAutoStarted = true;
                  bootAutoState = "running";
                  runBootAutoDaily();
                }
              } catch (Exception ignoreB) {}
            }
          });
        }
        startStatusRefresh();
      }
    }, 1800);
  }

  /** 自动同意协议并点击「开始游戏」进入主城（JS 自轮询，直到主城可见） */
  private String autoCityPollJs() {
    return "(function(){if(window.__ZM_AUTOCITY__)return;window.__ZM_AUTOCITY__=1;var tries=0,lastClick=0;" +
      "var lg=function(m){window.ZMGame.onEvent('log',JSON.stringify({line:m}));};" +
      "var t=setInterval(function(){if(++tries>120){clearInterval(t);return;}try{" +
      "var s=cc.director.getRunningScene();if(!s){if(tries%8===1)lg('等待游戏场景加载...');return;}" +
      "var b=false;var f=function(n){if(n.name==='btn_stageChallenge')b=true;for(var i=0;i<(n.children||[]).length;i++)f(n.children[i]);};f(s);" +
      "var sockOk=true;try{if(window.socketManager)sockOk=!socketManager.bTick&&socketManager.bConnect;}catch(e){}" +
      "if(b&&sockOk){clearInterval(t);lg('已进入主城，小梦宝准备就绪');return;}" +
      "try{var uid=ModelManager.get_uid();if(uid&&(!ModelManager._localData||!ModelManager._localData.agreement)){ModelManager._localData=ModelManager._localData||{};ModelManager.setAgreement(true);}}catch(e){}" +
      "var m=null;var g=function(n){if(!m&&n.name==='Menu'&&n.active)m=n;for(var i=0;i<(n.children||[]).length;i++)g(n.children[i]);};g(s);" +
      "if(!m){if(tries%8===1){var ns=[];var h=function(n,d){if(d<3)ns.push(n.name+(n.active===false?'[off]':''));for(var i=0;i<(n.children||[]).length;i++)h(n.children[i],d+1);};h(s,0);" +
      "lg('等待菜单 scene='+s.name+' uid='+(ModelManager.get_uid?ModelManager.get_uid():'?')+' agree='+ModelManager.getAgreement()+' nodes='+ns.slice(0,18).join(','));}return;}" +
      "var c=m.getComponent('Start');if(!c)return;" +
      "var now=Date.now();if(now-lastClick<10000)return;lastClick=now;" +
      "if(c.btn_start){var bt=c.btn_start.getComponent(cc.Button);if(bt)bt.interactable=true;}" +
      "lg('点击开始游戏 uid='+(ModelManager.get_uid?ModelManager.get_uid():'?')+' agree='+ModelManager.getAgreement());" +
      "c.click_btn_start();" +
      "}catch(e){if(tries%8===1)lg('autoCity err:'+e);}},1500);})();";
  }

  private long lastStartAt = 0;
  private void startGame(String url) {
    long now = System.currentTimeMillis();
    if (now - lastStartAt < 15000 && url.equals(clientUrl) && gameWv.getVisibility() == View.VISIBLE) return;
    lastStartAt = now;
    clientUrl = url;
    Log.i(TAG, "startGame time=" + (new java.util.Date(now)) + " urlTime=" + (url.contains("time=") ? url.split("time=")[1].split("&")[0] : "?"));
    engineInjected = false;
    updateGuideStep(3, "入场凭证已就绪，正在加载游戏并自动进入主城…");
    setSplashStatus("正在进入主城…");
    gameWv.setVisibility(View.VISIBLE);
    loginWv.setVisibility(View.GONE);
    gameWv.loadUrl(url);
  }

  private void handleEngineEvent(String evt, String data) {
    if (evt == null) return;
    try {
      if ("log".equals(evt)) {
        String ln = String.valueOf(new JSONObject(data).optString("line", ""));
        boolean noise = ln.indexOf("等待菜单 scene=") >= 0 || ln.indexOf("点击开始游戏 uid=") >= 0
          || ln.indexOf("等待游戏场景加载") >= 0 || ln.indexOf("已进入主城，小梦宝准备就绪") >= 0
          || ln.indexOf("[战斗] 本层怪") >= 0 || ln.indexOf("[战斗] 进入关卡") >= 0
          || ln.indexOf("📊 当前活跃度") >= 0 || ln.indexOf("[幻境] 进入成功 第1关") >= 0
          || ln.indexOf("▶ 启动「") >= 0
          || (ln.indexOf("[幻境] 第") >= 0 && ln.indexOf("拾取 ") >= 0);
        if (noise) addRawLog(ln);
        else addLog(ln);
        if (ln.indexOf("已进入主城，小梦宝准备就绪") >= 0) {
          // 主城进入：撤下启动画面，藏起游戏页直接进控制台，自动关掉游戏自带的开屏福利弹窗
          handler.post(new Runnable() { public void run() {
            hideSplash();
            fab.setVisibility(View.VISIBLE);
            fabBubble.setVisibility(View.VISIBLE);
            AlphaAnimation fabIn = new AlphaAnimation(0f, 1f);
            fabIn.setDuration(500);
            fab.startAnimation(fabIn);
            AlphaAnimation bubbleIn = new AlphaAnimation(0f, 1f);
            bubbleIn.setDuration(500);
            bubbleIn.setStartOffset(200);
            fabBubble.startAnimation(bubbleIn);
            gameWv.setVisibility(View.GONE);
            consoleWv.setVisibility(View.VISIBLE);
            AlphaAnimation consoleIn = new AlphaAnimation(0f, 1f);
            consoleIn.setDuration(450);
            consoleWv.startAnimation(consoleIn);
            // 游戏自带「开屏福利已自动检查」弹窗自动点掉（延迟等弹窗渲染）
            handler.postDelayed(new Runnable() { public void run() {
              gameWv.evaluateJavascript(
                "(function(){var els=document.querySelectorAll('a,button,div,span');for(var i=0;i<els.length;i++){var t=(els[i].textContent||'').trim();if(t==='好的，知道了'||t.indexOf('知道了')>=0&&t.length<8){els[i].click();return 'clicked:'+t;}}return 'no-btn';})()", null);
            }}, 600);
          }});
        }
      } else if ("rawlog".equals(evt)) {
        addRawLog(String.valueOf(new JSONObject(data).optString("line", "")));
      } else if ("reward".equals(evt)) {
        addRewards(new JSONObject(data).optJSONArray("items"));
      } else if ("progress".equals(evt)) {
        try { progressObj = new JSONObject(data); } catch (Exception ignore) {}
      } else if ("state".equals(evt)) {
        JSONObject d = new JSONObject(data);
        state = d.optString("state", state);
        String mid = d.optString("moduleId", "");
        if (mid.length() > 0) moduleId = mid;
        if ("running".equals(state) && moduleId.length() > 0) lastModuleId = moduleId;
        startedAt = d.optLong("startedAt", startedAt);
        paused = d.optBoolean("paused", paused);
      } else if ("ended".equals(evt)) {
        last = new JSONObject(data);
        lastSummary = last.optString("summaryText", "");
        lastCostSec = last.optDouble("costSec", startedAt > 0 ? (System.currentTimeMillis() - startedAt) / 1000.0 : 0);
        lastOk = last.optBoolean("ok", true);
        endedAt = System.currentTimeMillis();
        state = "idle";
        paused = false;
        try {
          JSONObject p = progressObj != null ? new JSONObject(progressObj.toString()) : new JSONObject();
          p.put("done", true);
          if (lastOk) p.put("pct", 100);
          p.put("label", lastSummary);
          progressObj = p;
        } catch (Exception ignore) {}
        addRawLog("[运行结束原始回传] " + data);
        handleBootFallbackEnded();
      } else if ("boot_auto_done".equals(evt)) {
        try { handleBootAutoResult(new JSONObject(data)); } catch (Exception eb) { Log.w(TAG, "boot_auto_done: " + eb.getMessage()); }
      } else if ("need_relogin".equals(evt)) {
        long now = System.currentTimeMillis();
        if (now - lastReloginAt < 25000) return;
        lastReloginAt = now;
        handler.post(new Runnable() { public void run() {
          addLog("检测到游戏网络连接已断开，自动刷新登录票据并重新进入主城…");
          engineInjected = false;
          state = "reloading";
          paused = false;
          if (loginWv != null) {
            if (loginColumn != null) loginColumn.setVisibility(View.VISIBLE);
            updateGuideStep(2, "游戏连接中断，正在自动刷新登录凭证重新进入…");
            loginWv.setVisibility(View.VISIBLE);
            if (gameWv != null) gameWv.setVisibility(View.INVISIBLE);
            loginWv.loadUrl(GAME_PAGE);
          }
        }});
      }
    } catch (Exception e) { Log.w(TAG, "event " + evt + " " + e.getMessage()); }
  }

  /** 进主城后自动执行一次零消耗福利领取（邮件/签到/免费礼包/任务奖励），不占卡片页面 */
  private void runBootAutoDaily() {
    if (gameWv == null) return;
    toast("开屏福利正在自动领取：邮件、签到、免费礼包、任务奖励…");
    String js = "(function(){try{" +
      "if(!window.__ZM_ENGINE__||!window.__ZM_ENGINE__.bootAutoDaily){window.ZMGame.onEvent('boot_auto_done',JSON.stringify({fatal:'引擎缺少开屏自动领取接口'}));return 'no_fn';}" +
      "window.__ZM_ENGINE__.bootAutoDaily().then(function(r){window.ZMGame.onEvent('boot_auto_done',JSON.stringify(r||{}));},function(e){window.ZMGame.onEvent('boot_auto_done',JSON.stringify({fatal:String(e&&e.message||e)}));});" +
      "return 'started';}catch(e){return 'err:'+e;}})()";
    gameWv.evaluateJavascript(js, null);
  }

  private void handleBootAutoResult(final JSONObject r) {
    bootAutoState = "done";
    final List<String> ids = new ArrayList<String>();
    final List<String> failLines = new ArrayList<String>();
    JSONObject mapObj = new JSONObject();
    JSONArray fails = r.optJSONArray("failures");
    String fatal = r.optString("fatal", "");
    if (fatal.length() > 0) {
      String[] allIds = { "quest_claim", "mail_claim", "sign_calendar", "sign_week", "active_box", "indulgence_free", "god_free" };
      for (String fid : allIds) {
        ids.add(fid);
        try { mapObj.put(fid, fatal); } catch (Exception ignore) {}
        failLines.add("• " + moduleCnName(fid) + "：" + fatal);
      }
    } else if (fails != null) {
      for (int i = 0; i < fails.length(); i++) {
        JSONObject f = fails.optJSONObject(i);
        if (f == null) continue;
        String fid = f.optString("id", "");
        String why = f.optString("reason", "未成功");
        if (fid.length() == 0) continue;
        ids.add(fid);
        try { mapObj.put(fid, why); } catch (Exception ignore) {}
        if (failLines.size() < 4) failLines.add("• " + (f.optString("name", moduleCnName(fid))) + "：" + why);
      }
    }
    bootFailReasons = mapObj;
    synchronized (bootFailedIds) { bootFailedIds.clear(); bootFailedIds.addAll(ids); }

    final boolean hasFail = ids.size() > 0;
    final int gotN = r.optInt("gotCount", 0);
    final String rewardsText = r.optString("rewardsText", "");
    final double costSec = r.optDouble("costSec", 0);

    StringBuilder okSb = new StringBuilder();
    if (gotN > 0) {
      okSb.append("本次已经自动帮你领好（0 消耗）：\n");
      JSONArray items = r.optJSONArray("items");
      if (items != null) {
        for (int i = 0; i < items.length(); i++) {
          JSONObject it = items.optJSONObject(i);
          if (it != null && "got".equals(it.optString("status"))) {
            okSb.append("• ").append(it.optString("name")).append("：").append(it.optString("text")).append("\n");
          }
        }
      }
      if (rewardsText.length() > 0) okSb.append("\n到手的物品：\n").append(rewardsText).append("\n");
      okSb.append("\n其余福利今日已领过或暂无可领，已自动跳过（未花点券、元宝、悬赏令或速通券）。");
    } else {
      okSb.append("邮件附件、日历/周签到、活跃度宝箱、每日免费礼包、诸神免费礼和已完成任务奖励都检查过了。\n\n今日均已领取过或暂无可领奖励（0 消耗）。以后每次打开 APP 进主城都会自动帮你领好，不再占用卡片页面。");
    }

    StringBuilder failSb = new StringBuilder();
    failSb.append("以下几项没有自动领成功：\n");
    for (String ln : failLines) failSb.append(ln).append("\n");
    failSb.append("\n已为你打开控制台并亮出对应的「手动补救卡片」（平时它们不占页面）。点卡片上的「▶ 运行」即可手动再试。");
    if (failSb.indexOf("背包") >= 0 || failSb.indexOf("空间不足") >= 0) {
      failSb.append("\n\n【背包提示】看到「背包空间不足」说明游戏背包格子满了——奖励会一直保留在任务里不会消失，先上号出售/分解些装备腾格子，再点补救卡「运行」就能领到。");
    }
    failSb.append("\n\n若手动运行仍失败，会提示你只能上号手动领，并支持一键复制 issue 信息发给我（作者）。");

    addLog("开屏自动领取：" + (hasFail ? ("部分未成功 " + ids.size() + " 项，已亮出手动补救卡片") : ("完成，本次新领 " + gotN + " 项福利，用时 " + costSec + "s")));

    final String okTitle = gotN > 0 ? "🎉 开屏福利自动领取完成" : "✅ 开屏福利已自动检查";
    final String okMsg = okSb.toString();
    final String failMsg = failSb.toString();
    handler.post(new Runnable() {
      @Override public void run() {
        if (hasFail) {
          try {
            if (consoleWv != null) {
              consoleWv.setVisibility(View.VISIBLE);
              consoleWv.bringToFront();
              fab.bringToFront();
            }
            if (fabBubble != null) fabBubble.setVisibility(View.GONE);
            syncBootFailsToConsole();
          } catch (Exception e) { Log.w(TAG, "open console on fail: " + e.getMessage()); }
          showBootDialogSafe("⚠️ 部分福利自动领取未成功", failMsg, "去手动处理", null, null);
        } else {
          showBootDialogSafe(okTitle, okMsg, "好的，知道了", null, null);
        }
      }
    });
  }

  private void handleBootFallbackEnded() {
    final String mid = lastModuleId;
    if (mid == null || mid.length() == 0) return;
    boolean inFallback = false;
    synchronized (bootFailedIds) { inFallback = bootFailedIds.contains(mid); }
    if (!inFallback) return;

    if (lastOk) {
      synchronized (bootFailedIds) { bootFailedIds.remove(mid); }
      try {
        JSONObject nm = new JSONObject(bootFailReasons.toString());
        nm.remove(mid);
        bootFailReasons = nm;
      } catch (Exception e) { bootFailReasons = new JSONObject(); }
      handler.post(new Runnable() {
        @Override public void run() {
          syncBootFailsToConsole();
          toast("「" + moduleCnName(mid) + "」手动领取成功，补救卡片已收回");
        }
      });
      return;
    }

    final long now = System.currentTimeMillis();
    if (now - lastIssueDialogAt < 8000) return;
    lastIssueDialogAt = now;
    final String cnName = moduleCnName(mid);
    final String summary = lastSummary;
    StringBuilder recent = new StringBuilder();
    synchronized (logs) {
      int start = Math.max(0, logs.size() - 6);
      for (int i = start; i < logs.size(); i++) recent.append(logs.get(i).optString("line")).append("\n");
    }
    final StringBuilder issueTxt = new StringBuilder();
    issueTxt.append("【小梦宝 issue 反馈】\n版本：v1.2.2\n模块：").append(cnName).append(" (").append(mid).append(")")
      .append("\n现象：开屏自动领取与手动卡片运行均失败\n失败原因：").append(summary)
      .append("\n最近日志：\n").append(recent.toString());

    final boolean bagFull = summary.contains("背包") || summary.contains("空间不足") || summary.contains("包裹已满");
    handler.post(new Runnable() {
      @Override public void run() {
        if (bagFull) {
          if (consoleWv != null) consoleWv.setVisibility(View.INVISIBLE);
          showBootDialogSafe(
            "背包已满，奖励已为你保留",
            "「" + cnName + "」没能装进背包（提示：" + summary + "）。\n\n这不是程序故障，是游戏内背包格子满了。奖励会一直保留在任务里不会丢，请先上号出售或分解一些装备/材料腾出格子，然后再点补救卡的「运行」即可领到。",
            "上号清理背包",
            null,
            "知道了"
          );
          return;
        }
        showBootDialogSafe(
          "手动领取仍未成功",
          "「" + cnName + "」开屏自动领取和手动卡片运行都没成功。\n\n失败原因：" + summary + "\n\n这种情况目前只能麻烦你登录游戏手动领取。如果游戏内明明可以正常领取、而助手连续失败，请点「复制 issue 信息」把诊断内容发给我（作者）提 issue，我会尽快排查。",
          "复制 issue 信息",
          issueTxt.toString(),
          "知道了，上号领"
        );
      }
    });
  }

  private void syncBootFailsToConsole() {
    handler.post(new Runnable() {
      @Override public void run() {
        try {
          if (consoleWv == null) return;
          JSONObject m = new JSONObject();
          synchronized (bootFailedIds) {
            for (String id : bootFailedIds) m.put(id, bootFailReasons.optString(id, "自动领取未完成"));
          }
          consoleWv.evaluateJavascript("(function(){try{if(typeof window.applyBootFails==='function')window.applyBootFails(" + m.toString() + ");}catch(e){}})();", null);
        } catch (Exception ignore) {}
      }
    });
  }

  private void showBootDialogSafe(final String title, final String msg, final String posText, final String copyOnPos, final String negText) {
    handler.post(new Runnable() {
      @Override public void run() {
        try {
          if (isFinishing()) return;
          if (bootDialog != null && bootDialog.isShowing()) bootDialog.dismiss();
          AlertDialog.Builder b = new AlertDialog.Builder(MainActivity.this);
          b.setTitle(title);
          b.setMessage(msg);
          b.setPositiveButton(posText, new DialogInterface.OnClickListener() {
            @Override public void onClick(DialogInterface d, int which) {
              if (copyOnPos != null && copyOnPos.length() > 0) {
                try {
                  android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                  cm.setPrimaryClip(android.content.ClipData.newPlainText("小梦宝issue反馈", copyOnPos));
                  toast("已复制 issue 信息，去粘贴发给作者即可");
                } catch (Exception e) { toast("复制失败，请截图本提示"); }
              }
            }
          });
          if (negText != null) b.setNegativeButton(negText, null);
          bootDialog = b.show();
        } catch (Exception e) { Log.w(TAG, "dialog show: " + e.getMessage()); }
      }
    });
  }

  private void addLog(String line) {
    logSeq++;
    JSONObject o = new JSONObject();
    try { o.put("i", logSeq); o.put("t", System.currentTimeMillis()); o.put("line", line); }
    catch (Exception ignore) {}
    synchronized (logs) {
      logs.add(o);
      while (logs.size() > MAX_LOGS) logs.remove(0);
    }
    addRawLog(line);
  }

  private void addRawLog(String line) {
    rawLogSeq++;
    JSONObject o = new JSONObject();
    try { o.put("i", rawLogSeq); o.put("t", System.currentTimeMillis()); o.put("line", line); }
    catch (Exception ignore) {}
    synchronized (rawLogs) {
      rawLogs.add(o);
      while (rawLogs.size() > MAX_RAW_LOGS) rawLogs.remove(0);
    }
  }

  private void addRewards(JSONArray items) {
    if (items == null) return;
    synchronized (rewardAgg) {
      for (int i = 0; i < items.length(); i++) {
        JSONObject it = items.optJSONObject(i);
        if (it == null) continue;
        String key = String.valueOf(it.optInt("id", 0));
        if ("0".equals(key)) continue;
        JSONObject cur = rewardAgg.get(key);
        try {
          if (cur == null) { rewardAgg.put(key, new JSONObject(it.toString())); }
          else { cur.put("count", cur.optInt("count", 0) + it.optInt("count", 0)); }
        } catch (Exception ignore) {}
      }
    }
  }

  private JSONArray snapshotRewards() {
    JSONArray arr = new JSONArray();
    synchronized (rewardAgg) {
      for (JSONObject v : rewardAgg.values()) arr.put(v);
    }
    return arr;
  }

  private String moduleCnName(String id) {
    String[][] m = {
      {"copy_fight", "副本协议通关"}, {"mainline", "主线推图"}, {"mainline_sweep", "主线扫荡"},
      {"auto_fight_fast", "快速战斗"}, {"league_boss", "联盟BOSS"}, {"rogue_clear", "西行幻境"},
      {"pet_arena", "斗宠竞技"}, {"arena", "仙位竞技"}, {"wanted", "悬赏任务"},
      {"league_donate", "联盟灵魂捐献"}, {"lucky_draw", "幸运抽奖"}, {"ride_transport", "神骑速运"}, {"pet_tower", "万灵塔"}, {"mail_claim", "邮件领取"}, {"kunlun_guard", "守护昆仑"},
      {"sign_calendar", "日历签到"}, {"sign_week", "周签到"}, {"active_box", "活跃度宝箱"}, {"indulgence_free", "每日免费礼包"},
      {"god_free", "诸神免费礼"}, {"quest_claim", "任务奖励领取"}
    };
    for (String[] row : m) if (row[0].equals(id)) return row[1];
    try {
      JSONArray mods = new JSONObject(statusCache).optJSONArray("modules");
      if (mods != null) for (int i = 0; i < mods.length(); i++) {
        JSONObject o = mods.optJSONObject(i);
        if (o != null && id.equals(o.optString("id")) && o.optString("name", "").length() > 0) return o.optString("name");
      }
    } catch (Exception ignore) {}
    return id;
  }

  /** 与 console_server.mjs 一致的状态快照表达式 */
  private String statusExpr() {
    return "(function(){try{" +
      "var sc=cc&&cc.director?cc.director.getRunningScene():null;" +
      "var names={btn_town:1,btn_chapt:1,btn_stageChallenge:1},found=false;" +
      "function walk(n,d){if(!n||found||d>25)return;var nm=n.name||'';" +
      "if(names[nm]&&n.active!==false&&n.visible!==false){var v=n;while(v&&v!==sc){if(v.active===false||v.visible===false)break;v=v.parent;}if(v===sc){var okSock=true;try{okSock=!socketManager.bTick&&socketManager.bConnect;}catch(e0){}if(okSock)found=true;}}" +
      "var ch=n.children||[];for(var i=0;i<ch.length;i++)walk(ch[i],d+1);}" +
      "if(sc)walk(sc,0);" +
      "var acc=null;try{var r=dataMgr&&dataMgr.curRecord;if(r){var b1=0,b2=0,b3=0;try{b2=(ModelManager.getItemInBagByItemId(2)||{}).count||0;b3=(ModelManager.getItemInBagByItemId(3)||{}).count||0;}catch(e0){}var dq=r.danqiBag||{},dy=r.danyuanBag||{};acc={name:r.name||r.userName||'',lv:r.lv||r.level||0,spirit:b3||r.spirit||0,yuanbao:b2||r.bindMoney||0,money:r.money||0,leagueContribute:r.leagueContribute||0,danqi:(dq.itemCount||0)+'/'+(dq.limitCount||0),danyuan:(dy.itemCount||0)+'/'+(dy.limitCount||0)};}}catch(e){}" +
      "var s=dataMgr&&dataMgr.curRecord&&dataMgr.curRecord.sundries;" +
      "var sd=[];if(s){var pairs=[['幻境','rogueLikeLimit',3],['万灵塔','wanLingTaLimit',null],['联盟BOSS','leagueBossLimit',4],['押镖','rideTransportLimit',null],['星宿','starHavocLimit',null],['噩梦','nightmareLimit',null],['玲珑塔','sacredTowerLimit',null],['守护昆仑','klTowerLimit',1],['悬赏','wantedRewardLimit',null],['自动战斗VIP免费','sweepVipNum',null]];" +
      "for(var i=0;i<pairs.length;i++){var v=s[pairs[i][1]];if(v!=null)sd.push({k:pairs[i][0],v:String(v),total:(pairs[i][2]==null?null:pairs[i][2])});}}" +
      "var mods=(window.__ZM_ENGINE__&&window.__ZM_ENGINE__.modules)?window.__ZM_ENGINE__.modules:[];" +
      "var arr=[];for(var i=0;i<mods.length;i++){var m=mods[i];if(m&&m.ready!==false)arr.push({id:m.id,name:m.name||m.id,group:m.group||'',ready:true});}" +
      "var rt=null;try{rt={limit:ModelManager.getStageFightCout(StageTypeRide()),max:RidePetManager.getRideTransportLimitMax(),rideNum:(RidePetManager.getRideTransportFight()||[]).length};}catch(e){}" +
      "var stw=null;try{var sdata=SacredTowerManager.getSacredTowerData()||{};var rc=dataApi.sacredTowerRewardLevel.findById(sdata.rewardId||1);stw={limit:Number(SacredTowerManager.getSacredTowerNum())||0,rewardId:sdata.rewardId||1,level:rc?rc.level:100,hasCopy:!!sdata.copyInfo};}catch(estw){}" +
      "function StageTypeRide(){return (typeof StageType!=='undefined'&&StageType.rideTransport)?StageType.rideTransport:46;}" +
      "var ul=[];try{var uc=window.__ZM_UL_CACHE__;if(uc&&Date.now()-uc.t<5000){ul=uc.list;}else{" +
      "var dmap=(dataApi.stage&&dataApi.stage.data)||{};var tm={1:1,2:1,4:1,5:1,6:1,7:1,9:1,201:1};" +
      "for(var k in dmap){if(!dmap.hasOwnProperty(k))continue;var c=dmap[k];if(!c||!c.name||!tm[c.type])continue;" +
      "if(c.name.indexOf('测试')>=0||c.name.indexOf('预留')>=0||c.name.indexOf('未知地')>=0)continue;" +
      "try{if(ModelManager.getCanEnterCopy(c.id,false))ul.push(Number(c.id));}catch(eu){}}" +
      "window.__ZM_UL_CACHE__={t:Date.now(),list:ul};}}catch(eu0){}" +
      "return JSON.stringify({ok:true,engine:(window.__ZM_ENGINE__||{}).version||'',inCity:found,account:acc,sundries:sd,rideTransport:rt,sacredTower:stw,modules:arr,unlockedStages:ul});" +
      "}catch(e){return JSON.stringify({ok:false,error:String(e)});}})()";
  }

  /** evaluateJavascript 的返回值是 JSON 编码后的字符串，需要解一层 */
  private static String unwrapJs(String v) {
    if (v == null) return "{}";
    try {
      if (v.startsWith("\"")) return String.valueOf(new org.json.JSONTokener(v).nextValue());
      return v;
    } catch (Exception e) { return "{}"; }
  }

  /** 控制台同步调用的原生桥（返回 JSON 字符串） */
  private class HostBridge {
    @JavascriptInterface
    public String call(String cmd, String argsJson) {
      try {
        final JSONObject args = argsJson == null ? new JSONObject() : new JSONObject(argsJson);
        if ("status".equals(cmd)) return statusCache;
        if ("run".equals(cmd)) {
          if (!engineInjected) return "{\"ok\":false,\"error\":\"引擎尚未就绪\"}";
          if ("running".equals(state) || "paused".equals(state)) return "{\"ok\":false,\"error\":\"已有任务正在运行，请先停止\"}";
          final String id = args.optString("id", "");
          final String optsJson = args.optString("opts", "{}");
          lastSummary = "";
          lastCostSec = 0;
          lastOk = true;
          endedAt = 0;
          lastModuleId = id;
          try { progressObj = new JSONObject().put("cur", 0).put("total", 0).put("pct", 0).put("label", "正在启动…"); } catch (Exception ignore) {}
          synchronized (rewardAgg) { rewardAgg.clear(); }
          handler.post(new Runnable() { public void run() {
            addRawLog("用户点击运行: moduleId=" + id + " 参数原文=" + optsJson);
            String js = "(function(){try{return JSON.stringify(window.__ZM_ENGINE__.start(" + jsQuote(id) + "," + optsJson + "));}catch(e){return JSON.stringify({ok:false,msg:String(e)})}})()";
            gameWv.evaluateJavascript(js, new ValueCallback<String>() {
              @Override public void onReceiveValue(String rv) {
                try {
                  JSONObject r = new JSONObject(unwrapJs(rv));
                  if (!r.optBoolean("ok", true)) {
                    state = "idle";
                    lastOk = false;
                    lastSummary = "⚠️ 未能启动：" + r.optString("msg", "启动失败");
                    endedAt = System.currentTimeMillis();
                    addLog("⚠️ 未能启动：" + r.optString("msg", "启动失败"));
                  }
                } catch (Exception ignore) {}
              }
            });
          }});
          return "{\"ok\":true}";
        }
        if ("stop".equals(cmd)) {
          handler.post(new Runnable() { public void run() {
            gameWv.evaluateJavascript("window.__ZM_STOP_REQ__=true;window.__ZM_ENGINE__.stop&&window.__ZM_ENGINE__.stop();'OK'", null);
            addLog("已发出停止请求");
          }});
          return "{\"ok\":true}";
        }
        if ("pause".equals(cmd)) {
          handler.post(new Runnable() { public void run() {
            gameWv.evaluateJavascript("window.__ZM_PAUSED__=true;'OK'", null);
          }});
          paused = true;
          return "{\"ok\":true}";
        }
        if ("resume".equals(cmd)) {
          handler.post(new Runnable() { public void run() {
            gameWv.evaluateJavascript("window.__ZM_PAUSED__=false;'OK'", null);
          }});
          paused = false;
          return "{\"ok\":true}";
        }
        if ("logs".equals(cmd)) {
          int since = args.optInt("since", 0);
          JSONArray arr = new JSONArray();
          synchronized (logs) {
            for (JSONObject o : logs) if (o.optInt("i", 0) > since) arr.put(o);
          }
          JSONObject o = new JSONObject();
          o.put("seq", logSeq);
          o.put("state", state);
          o.put("moduleId", moduleId);
          o.put("running", ("running".equals(state) || "paused".equals(state)) ? moduleId : "");
          o.put("paused", paused);
          o.put("startedAt", startedAt);
          o.put("logs", arr);
          o.put("summaryText", lastSummary);
          o.put("rewards", snapshotRewards());
          if (progressObj != null) o.put("progress", new JSONObject(progressObj.toString()));
          o.put("endedAt", endedAt);
          o.put("costSec", lastCostSec);
          o.put("lastOk", lastOk);
          o.put("lastModuleId", lastModuleId);
          if (last != null) o.put("last", last);
          return o.toString();
        }
        if ("clearlogs".equals(cmd)) {
          synchronized (logs) { logs.clear(); }
          synchronized (rawLogs) { rawLogs.clear(); }
          synchronized (rewardAgg) { rewardAgg.clear(); }
          lastSummary = "";
          last = null;
          if (!"running".equals(state) && !"paused".equals(state)) {
            progressObj = null;
            endedAt = 0;
            lastCostSec = 0;
          }
          JSONObject o = new JSONObject();
          o.put("ok", true);
          o.put("seq", logSeq);
          o.put("rawSeq", rawLogSeq);
          return o.toString();
        }
        if ("rawlogs".equals(cmd)) {
          int since = args.optInt("since", 0);
          JSONArray arr = new JSONArray();
          synchronized (rawLogs) {
            for (JSONObject o : rawLogs) if (o.optInt("i", 0) > since) arr.put(o);
          }
          JSONObject o = new JSONObject();
          o.put("seq", rawLogSeq);
          o.put("logs", arr);
          return o.toString();
        }
        return "{\"ok\":false}";
      } catch (Exception e) { return "{\"ok\":false,\"error\":\"bad request\"}"; }
    }
  }

  private String jsQuote(String s) {
    if (s == null) return "''";
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'";
  }

  private void setupFab() {
    final float[] d = new float[2];
    fab.setOnTouchListener(new View.OnTouchListener() {
      int sx = 0, sy = 0; boolean moved = false;
      @Override public boolean onTouch(View v, MotionEvent e) {
        FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) v.getLayoutParams();
        if (e.getAction() == MotionEvent.ACTION_DOWN) {
          sx = (int) e.getRawX(); sy = (int) e.getRawY(); d[0] = sx; d[1] = sy; moved = false;
        } else if (e.getAction() == MotionEvent.ACTION_MOVE) {
          int dx = (int) (e.getRawX() - d[0]), dy = (int) (e.getRawY() - d[1]);
          if (Math.abs(e.getRawX() - sx) > 8 || Math.abs(e.getRawY() - sy) > 8) moved = true;
          int maxX = root.getWidth() - v.getWidth(), maxY = root.getHeight() - v.getHeight();
          int curL = (p.leftMargin == 0 && p.rightMargin > 0) ? root.getWidth() - v.getWidth() - p.rightMargin : p.leftMargin;
          int curT = (p.topMargin == 0 && p.bottomMargin > 0) ? root.getHeight() - v.getHeight() - p.bottomMargin : p.topMargin;
          p.leftMargin = Math.max(0, Math.min(maxX, curL + dx));
          p.rightMargin = 0;
          p.topMargin = Math.max(0, Math.min(maxY, curT + dy));
          p.bottomMargin = 0;
          p.gravity = Gravity.TOP | Gravity.LEFT;
          v.setLayoutParams(p);
          d[0] = (int) e.getRawX(); d[1] = (int) e.getRawY();
        } else if (e.getAction() == MotionEvent.ACTION_UP) {
          if (!moved) toggleConsole();
        }
        return true;
      }
    });
  }

  private void toggleConsole() {
    if (consoleWv.getVisibility() == View.VISIBLE) {
      // 关控制台 → 显示游戏页（想手动操作游戏时）
      consoleWv.setVisibility(View.INVISIBLE);
      gameWv.setVisibility(View.VISIBLE);
    } else {
      // 开控制台 → 藏起游戏页（默认体感：独立 APP 控制台为主界面）
      if (fabBubble != null) fabBubble.setVisibility(View.GONE);
      gameWv.setVisibility(View.GONE);
      consoleWv.setVisibility(View.VISIBLE);
      consoleWv.bringToFront(); fab.bringToFront();
    }
  }

  private int dpI(int v) { return (int) (v * getResources().getDisplayMetrics().density + 0.5f); }

  private GradientDrawable roundBg(int color, float radiusDp, Integer strokeColor, int strokeDp) {
    GradientDrawable g = new GradientDrawable();
    g.setColor(color);
    g.setCornerRadius(radiusDp * getResources().getDisplayMetrics().density);
    if (strokeColor != null) g.setStroke(dpI(strokeDp), strokeColor);
    return g;
  }

  private TextView makeTv(String text, float sp, int color) {
    TextView t = new TextView(this);
    t.setText(text);
    t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
    t.setTextColor(color);
    return t;
  }

  private void buildLoginGuideCard() {
    LinearLayout card = new LinearLayout(this);
    card.setOrientation(LinearLayout.VERTICAL);
    card.setPadding(dpI(14), dpI(10), dpI(14), dpI(10));
    card.setBackground(roundBg(Color.WHITE, 18, Color.parseColor("#FFD9E4"), 1));
    card.setElevation(dpI(4));
    LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    cLp.leftMargin = dpI(10); cLp.rightMargin = dpI(10); cLp.topMargin = dpI(8); cLp.bottomMargin = dpI(4);

    LinearLayout head = new LinearLayout(this);
    head.setOrientation(LinearLayout.HORIZONTAL);
    head.setGravity(Gravity.CENTER_VERTICAL);

    tvGuideTitle = makeTv("只需登录一次 4399", 15.5f, Color.parseColor("#E0457B"));
    tvGuideTitle.setTypeface(Typeface.DEFAULT_BOLD);
    head.addView(tvGuideTitle, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

    tvGuideToggle = makeTv("收起", 12, Color.parseColor("#A87B8C"));
    tvGuideToggle.setPadding(dpI(8), dpI(4), dpI(8), dpI(4));
    tvGuideToggle.setOnClickListener(new View.OnClickListener() {
      @Override public void onClick(View v) {
        guideCollapsed = !guideCollapsed;
        guideBody.setVisibility(guideCollapsed ? View.GONE : View.VISIBLE);
        tvGuideToggle.setText(guideCollapsed ? "展开" : "收起");
      }
    });
    head.addView(tvGuideToggle);

    TextView tvSwitch = makeTv("换号", 12, Color.parseColor("#A87B8C"));
    tvSwitch.setPadding(dpI(8), dpI(4), dpI(2), dpI(4));
    tvSwitch.setOnClickListener(new View.OnClickListener() {
      @Override public void onClick(View v) {
        new AlertDialog.Builder(MainActivity.this)
          .setTitle("换号重新登录")
          .setMessage("将退出当前 4399 登录状态并返回登录页，确认换号吗？")
          .setPositiveButton("确认换号", new DialogInterface.OnClickListener() {
            @Override public void onClick(DialogInterface d, int which) {
              CookieManager cm = CookieManager.getInstance();
              cm.removeAllCookies(null);
              cm.flush();
              updateGuideStep(1, "已退出登录，请在下方重新登录 4399 账号");
              if (loginWv != null) loginWv.loadUrl(GAME_PAGE);
            }
          })
          .setNegativeButton("取消", null)
          .show();
      }
    });
    head.addView(tvSwitch);
    card.addView(head);

    guideBody = new LinearLayout(this);
    guideBody.setOrientation(LinearLayout.VERTICAL);

    TextView sub = makeTv("登录状态会自动记住，下次打开直接进游戏", 12, Color.parseColor("#8A6D79"));
    LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    subLp.topMargin = dpI(2);
    guideBody.addView(sub, subLp);

    LinearLayout stepsRow = new LinearLayout(this);
    stepsRow.setOrientation(LinearLayout.HORIZONTAL);
    LinearLayout.LayoutParams sRowLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    sRowLp.topMargin = dpI(9);
    String[] labels = { "① 登录 4399", "② 自动进主城", "③ 点粉球开跑" };
    guideSteps = new TextView[3];
    for (int i = 0; i < 3; i++) {
      TextView st = makeTv(labels[i], 11.5f, Color.parseColor("#C49AA9"));
      st.setGravity(Gravity.CENTER);
      st.setPadding(0, dpI(5), 0, dpI(5));
      st.setBackground(roundBg(Color.parseColor("#FFF1F5"), 12, null, 0));
      LinearLayout.LayoutParams stLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
      if (i > 0) stLp.leftMargin = dpI(6);
      stepsRow.addView(st, stLp);
      guideSteps[i] = st;
    }
    guideBody.addView(stepsRow, sRowLp);

    tvGuideStatus = makeTv("请在下方页面登录 4399 账号（已登录过的会自动进入下一步）", 12, Color.parseColor("#4A3A45"));
    LinearLayout.LayoutParams gsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    gsLp.topMargin = dpI(8);
    guideBody.addView(tvGuideStatus, gsLp);

    TextView foot = makeTv("登录在 4399 官方页面完成，小梦宝不读取账号密码，仅复用登录状态", 10.5f, Color.parseColor("#B08A99"));
    LinearLayout.LayoutParams fLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    fLp.topMargin = dpI(5);
    guideBody.addView(foot, fLp);

    card.addView(guideBody);
    loginColumn.addView(card, cLp);
    updateGuideStep(1, "请在下方页面登录 4399 账号（已登录过的会自动进入下一步）");
  }

  private void updateGuideStep(final int step, final String text) {
    handler.post(new Runnable() { @Override public void run() {
      if (guideSteps == null || tvGuideStatus == null) return;
      String[] labels = { "① 登录 4399", "② 自动进主城", "③ 点粉球开跑" };
      for (int i = 0; i < 3; i++) {
        TextView st = guideSteps[i];
        int idx = i + 1;
        if (idx < step) {
          st.setText("✓ " + labels[i].substring(2).trim());
          st.setTextColor(Color.parseColor("#2E9E7A"));
          st.setBackground(roundBg(Color.parseColor("#E4F7EF"), 12, null, 0));
        } else if (idx == step) {
          st.setText(labels[i]);
          st.setTextColor(Color.WHITE);
          st.setBackground(roundBg(Color.parseColor("#FF8FB1"), 12, null, 0));
        } else {
          st.setText(labels[i]);
          st.setTextColor(Color.parseColor("#C49AA9"));
          st.setBackground(roundBg(Color.parseColor("#FFF1F5"), 12, null, 0));
        }
      }
      tvGuideStatus.setText(text);
    }});
  }

  /** 品牌启动画面：可爱风——樱花飘落 + 光环呼吸 + 弹性入场 + 进度条 */
  private void buildSplash() {
    splashShownAt = System.currentTimeMillis();
    final int dp = (int) getResources().getDisplayMetrics().density;
    final int screenH = getResources().getDisplayMetrics().heightPixels;
    splash = new FrameLayout(this);
    splash.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
      new int[]{Color.parseColor("#FFE0EE"), Color.parseColor("#FFB0D2"), Color.parseColor("#F790C2")}));
    splash.setClickable(true);

    // --- 背景：粉色渐变果冻流动（ArgbEvaluator 循环换色） ---
    final GradientDrawable bgFlow = (GradientDrawable) splash.getBackground();
    final int[] palA = { Color.parseColor("#FFE0EE"), Color.parseColor("#FFB0D2"), Color.parseColor("#F790C2") };
    final int[] palB = { Color.parseColor("#FFD4E8"), Color.parseColor("#FF9CC4"), Color.parseColor("#F57FB2") };
    final ValueAnimator flow = ValueAnimator.ofFloat(0f, 1f);
    flow.setDuration(1600);
    flow.setRepeatCount(ValueAnimator.INFINITE);
    flow.setRepeatMode(ValueAnimator.REVERSE);
    flow.setInterpolator(new AccelerateDecelerateInterpolator());
    flow.addUpdateListener(a -> {
      float t = (Float) a.getAnimatedValue();
      int[] cur = new int[3];
      for (int i = 0; i < 3; i++) {
        cur[i] = (Integer) new ArgbEvaluator().evaluate(t, palA[i], palB[i]);
      }
      bgFlow.setColors(cur);
    });
    flow.start();

    // --- 樱花花瓣飘落（错落、缓缓飘落、透明度呼吸） ---
    final String[] petals = { "✿", "❀", "✾", "✿", "❁", "✿" };
    final int[] percents = { 10, 24, 38, 52, 68, 84 };
    for (int i = 0; i < petals.length; i++) {
      final TextView petal = makeTv(petals[i], 15 + (i % 3) * 5, Color.parseColor("#FFC3DE"));
      petal.setGravity(Gravity.CENTER);
      FrameLayout.LayoutParams plp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.LEFT);
      plp.leftMargin = (int) (screenH * percents[i] / 100f * 1.9f);
      splash.addView(petal, plp);
      TranslateAnimation fall = new TranslateAnimation(Animation.ABSOLUTE, 0f, Animation.ABSOLUTE, 0f,
        Animation.ABSOLUTE, -80 * dp, Animation.ABSOLUTE, screenH + 80 * dp);
      fall.setDuration(4600 + i * 500);
      fall.setStartOffset(i * 420);
      fall.setRepeatCount(Animation.INFINITE);
      fall.setInterpolator(new android.view.animation.LinearInterpolator());
      petal.startAnimation(fall);
      AlphaAnimation pa = new AlphaAnimation(0.35f, 1f);
      pa.setDuration(1000);
      pa.setStartOffset(i * 420);
      pa.setRepeatMode(Animation.REVERSE);
      pa.setRepeatCount(Animation.INFINITE);
      petal.startAnimation(pa);
    }

    // --- 纵向堆叠列：小梦宝 logo → 标题 → 副标题 ---
    final LinearLayout column = new LinearLayout(this);
    column.setOrientation(LinearLayout.VERTICAL);
    column.setGravity(Gravity.CENTER_HORIZONTAL);
    splash.addView(column, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));

    // --- 小梦宝专属 logo：双层渐变圆 + 奶油内衬 + 果冻「梦」字 + 金色闪星 ---
    final int logoOuter = 132 * dp;
    FrameLayout logoOuterV = new FrameLayout(this);
    GradientDrawable lod = new GradientDrawable();
    lod.setShape(GradientDrawable.OVAL);
    lod.setColors(new int[]{Color.parseColor("#FFC3DE"), Color.parseColor("#FF7FA8")});
    lod.setStroke(3 * dp, Color.parseColor("#FFFFFF"));
    logoOuterV.setBackground(lod);
    LinearLayout.LayoutParams logoLp = new LinearLayout.LayoutParams(logoOuter, logoOuter);
    logoLp.topMargin = dp * 40;
    column.addView(logoOuterV, logoLp);
    ScaleAnimation logoIn = new ScaleAnimation(0.2f, 1.12f, 0.2f, 1.0f,
      Animation.RELATIVE_TO_SELF, 0.5f, Animation.RELATIVE_TO_SELF, 0.5f);
    logoIn.setDuration(750);
    logoIn.setInterpolator(new OvershootInterpolator(1.6f));
    logoOuterV.startAnimation(logoIn);

    final int logoInner = 100 * dp;
    View logoInnerV = new View(this);
    GradientDrawable lid = new GradientDrawable();
    lid.setShape(GradientDrawable.OVAL);
    lid.setColors(new int[]{Color.parseColor("#FFF9F2"), Color.parseColor("#FFE3EE")});
    logoInnerV.setBackground(lid);
    FrameLayout.LayoutParams innerLp = new FrameLayout.LayoutParams(logoInner, logoInner, Gravity.CENTER);
    logoOuterV.addView(logoInnerV, innerLp);

    TextView logoChar = makeTv("梦", 50, Color.parseColor("#E0447E"));
    logoChar.setTypeface(Typeface.DEFAULT_BOLD);
    logoChar.setGravity(Gravity.CENTER);
    logoOuterV.addView(logoChar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
    AlphaAnimation charIn = new AlphaAnimation(0f, 1f);
    charIn.setStartOffset(300);
    charIn.setDuration(500);
    logoChar.startAnimation(charIn);

    // logo 四角金色闪星（呼吸闪烁）
    final String[] starPos = { "↖", "↗", "↙", "↘" };
    final int[] starOff = { -1, 1, -1, 1 };
    for (int i = 0; i < 4; i++) {
      final TextView st = makeTv("✦", 16, Color.parseColor("#FFD700"));
      st.setGravity(Gravity.CENTER);
      FrameLayout.LayoutParams stLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
      stLp.leftMargin = (i % 2 == 0 ? -1 : 1) * (logoOuter / 2 + 10 * dp);
      stLp.topMargin = (i < 2 ? -1 : 1) * (logoOuter / 2 + 6 * dp);
      if (i % 2 == 1) stLp.leftMargin = -stLp.leftMargin;
      if (i >= 2) stLp.topMargin = -stLp.topMargin;
      splash.addView(st, stLp);
      AlphaAnimation stTw = new AlphaAnimation(0.3f, 1f);
      stTw.setDuration(900);
      stTw.setStartOffset(i * 200);
      stTw.setRepeatMode(Animation.REVERSE);
      stTw.setRepeatCount(Animation.INFINITE);
      st.startAnimation(stTw);
    }

    // --- 标题：弹性入场 + 轻微脉动 ---
    TextView title = makeTv("小梦宝", 34, Color.WHITE);
    title.setTypeface(Typeface.DEFAULT_BOLD);
    title.setGravity(Gravity.CENTER);
    LinearLayout.LayoutParams tLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    tLp.topMargin = dp * 22;
    column.addView(title, tLp);
    ScaleAnimation titleIn = new ScaleAnimation(0.4f, 1.18f, 0.4f, 1.0f,
      Animation.RELATIVE_TO_SELF, 0.5f, Animation.RELATIVE_TO_SELF, 0.5f);
    titleIn.setDuration(700);
    titleIn.setStartOffset(900);
    titleIn.setInterpolator(new OvershootInterpolator(2.2f));
    title.startAnimation(titleIn);
    AlphaAnimation titleAlpha = new AlphaAnimation(0f, 1f);
    titleAlpha.setStartOffset(900);
    titleAlpha.setDuration(400);
    title.startAnimation(titleAlpha);
    ScaleAnimation titlePulse = new ScaleAnimation(1f, 1.035f, 1f, 1.035f,
      Animation.RELATIVE_TO_SELF, 0.5f, Animation.RELATIVE_TO_SELF, 0.5f);
    titlePulse.setDuration(1000);
    titlePulse.setRepeatMode(Animation.REVERSE);
    titlePulse.setRepeatCount(Animation.INFINITE);
    titlePulse.setStartOffset(1300);
    titlePulse.setInterpolator(new AccelerateDecelerateInterpolator());
    title.startAnimation(titlePulse);

    // --- 副标题淡入 ---
    TextView sub = makeTv("造梦无双 · 单机日常助手", 14, Color.parseColor("#FFF3D6"));
    sub.setGravity(Gravity.CENTER);
    LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    sLp.topMargin = dp * 8;
    column.addView(sub, sLp);
    AlphaAnimation subIn = new AlphaAnimation(0f, 1f);
    subIn.setStartOffset(1100);
    subIn.setDuration(500);
    sub.startAnimation(subIn);

    // --- 星光迸射（logo 弹出的瞬间从 logo 中心炸开，只留星星） ---
    final FrameLayout burstHost = new FrameLayout(this);
    final int burstH = 240 * dp;
    splash.addView(burstHost, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, burstH, Gravity.TOP));
    ((FrameLayout.LayoutParams) burstHost.getLayoutParams()).topMargin = (screenH - burstH) / 2 - 22 * dp;
    burstHost.setClipChildren(false);
    final String[] sparks = { "✦", "✨", "✦", "✨", "✦", "✨", "✦", "✨", "✦", "✨", "✦", "✨" };
    final double[] angs = { 20, 60, 100, 140, 180, 220, 260, 300, 340, 40, 130, 300 };
    for (int i = 0; i < sparks.length; i++) {
      final TextView sp = makeTv(sparks[i], 13 + (i % 3) * 4, i % 3 == 0 ? Color.parseColor("#FFD700") : Color.parseColor("#FFFFFF"));
      sp.setGravity(Gravity.CENTER);
      burstHost.addView(sp, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
      double rad = Math.toRadians(angs[i]);
      float tx = (float) (Math.cos(rad) * 45 * dp);
      float ty = (float) (Math.sin(rad) * 45 * dp);
      TranslateAnimation burst = new TranslateAnimation(Animation.ABSOLUTE, 0f, Animation.ABSOLUTE, tx,
        Animation.ABSOLUTE, 0f, Animation.ABSOLUTE, ty);
      burst.setDuration(650);
      burst.setStartOffset(350 + i * 18);
      burst.setInterpolator(new AccelerateDecelerateInterpolator());
      sp.startAnimation(burst);
      AlphaAnimation spFade = new AlphaAnimation(0f, 1f);
      spFade.setStartOffset(350 + i * 18);
      spFade.setDuration(200);
      sp.startAnimation(spFade);
      AlphaAnimation spOut = new AlphaAnimation(1f, 0f);
      spOut.setStartOffset(350 + i * 18 + 380);
      spOut.setDuration(350);
      sp.startAnimation(spOut);
    }

    // --- 底部加载区：进度条（填充实时变色流动）+ 百分比 + 加载文案（固定屏幕底部） ---
    final LinearLayout bottomBar = new LinearLayout(this);
    bottomBar.setOrientation(LinearLayout.VERTICAL);
    bottomBar.setGravity(Gravity.CENTER_HORIZONTAL);
    FrameLayout.LayoutParams bottomLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
    bottomLp.bottomMargin = dp * 60;
    splash.addView(bottomBar, bottomLp);

    int barW = 170 * dp, barH = 9 * dp;
    LinearLayout barRow = new LinearLayout(this);
    barRow.setOrientation(LinearLayout.HORIZONTAL);
    barRow.setGravity(Gravity.CENTER_VERTICAL);
    bottomBar.addView(barRow, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

    FrameLayout barBg = new FrameLayout(this);
    GradientDrawable bgd = new GradientDrawable();
    bgd.setShape(GradientDrawable.RECTANGLE);
    bgd.setColor(Color.parseColor("#33FFFFFF"));
    bgd.setCornerRadius(barH / 2f);
    barBg.setBackground(bgd);
    barRow.addView(barBg, new LinearLayout.LayoutParams(barW, barH));

    View barFill = new View(this);
    final GradientDrawable fd = new GradientDrawable();
    fd.setShape(GradientDrawable.RECTANGLE);
    fd.setColors(new int[]{Color.parseColor("#FF8FB1"), Color.parseColor("#FFD166")});
    fd.setCornerRadius(barH / 2f);
    barFill.setBackground(fd);
    FrameLayout.LayoutParams fillLp = new FrameLayout.LayoutParams(0, barH, Gravity.LEFT | Gravity.TOP);
    barBg.addView(barFill, fillLp);

    // 填充实时变色流动：粉↔金渐变循环，跟着加载进度一直变
    final int[] fillA = { Color.parseColor("#FF8FB1"), Color.parseColor("#FFD166") };
    final int[] fillB = { Color.parseColor("#FF6B95"), Color.parseColor("#FFB84D") };
    final ValueAnimator fillFlow = ValueAnimator.ofFloat(0f, 1f);
    fillFlow.setDuration(900);
    fillFlow.setRepeatCount(ValueAnimator.INFINITE);
    fillFlow.setRepeatMode(ValueAnimator.REVERSE);
    fillFlow.setInterpolator(new AccelerateDecelerateInterpolator());
    fillFlow.addUpdateListener(a -> {
      float t = (Float) a.getAnimatedValue();
      int[] cur = new int[2];
      for (int i = 0; i < 2; i++) {
        cur[i] = (Integer) new ArgbEvaluator().evaluate(t, fillA[i], fillB[i]);
      }
      fd.setColors(cur);
    });
    fillFlow.start();

    ScaleAnimation barFillAnim = new ScaleAnimation(0f, 1f, 1f, 1f,
      Animation.RELATIVE_TO_SELF, 0f, Animation.RELATIVE_TO_SELF, 0.5f);
    barFillAnim.setDuration(2400);
    barFillAnim.setStartOffset(300);
    barFillAnim.setInterpolator(new OvershootInterpolator(0.6f));
    barFill.startAnimation(barFillAnim);

    tvSplashPct = makeTv("0%", 14, Color.WHITE);
    LinearLayout.LayoutParams pctLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    pctLp.leftMargin = dp * 10;
    barRow.addView(tvSplashPct, pctLp);
    final android.view.animation.Animation pctSync = new android.view.animation.Animation() {
      @Override protected void applyTransformation(float interpolatedTime, Transformation t) {
        if (tvSplashPct != null) {
          int pct = Math.min(100, (int) (interpolatedTime * 100));
          tvSplashPct.setText(pct + "%");
        }
      }
    };
    pctSync.setDuration(2400);
    pctSync.setStartOffset(300);
    tvSplashPct.startAnimation(pctSync);

    // --- 加载文案（三点滚动） ---
    tvSplashStatus = makeTv("正在唤醒游戏引擎", 14, Color.WHITE);
    tvSplashStatus.setGravity(Gravity.CENTER);
    LinearLayout.LayoutParams stLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    stLp.topMargin = dp * 8;
    bottomBar.addView(tvSplashStatus, stLp);
    AlphaAnimation stIn = new AlphaAnimation(0f, 1f);
    stIn.setStartOffset(1300);
    stIn.setDuration(400);
    tvSplashStatus.startAnimation(stIn);
    final String[] dots = { "", ".", "..", "..." };
    final int[] di = { 0 };
    handler.postDelayed(new Runnable() { @Override public void run() {
      if (splash != null && splash.getVisibility() == View.VISIBLE && tvSplashStatus != null) {
        String cur = String.valueOf(tvSplashStatus.getText());
        tvSplashStatus.setText(cur.substring(0, Math.max(0, cur.length() - 3)) + dots[di[0]]);
        di[0] = (di[0] + 1) % 4;
        handler.postDelayed(this, 400);
      }
    }}, 1800);

    root.addView(splash, lp(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
  }

  private void setSplashStatus(final String text) {
    handler.post(new Runnable() { @Override public void run() {
      if (tvSplashStatus != null) tvSplashStatus.setText(text);
    }});
  }

  private void hideSplash() {
    // 保底最短展示 2.5 秒：避免引擎注入过快导致启动画面一闪而过
    final long elapsed = System.currentTimeMillis() - splashShownAt;
    final long remain = 2500 - elapsed;
    handler.post(new Runnable() { @Override public void run() {
      if (remain > 0 && tvSplashStatus != null) {
        tvSplashStatus.setText("马上就好");
        handler.postDelayed(new Runnable() { @Override public void run() { doHideSplash(); } }, remain);
      } else {
        doHideSplash();
      }
    }});
  }

  private void doHideSplash() {
    handler.post(new Runnable() { @Override public void run() {
      if (splash == null || splash.getVisibility() != View.VISIBLE) return;
      AlphaAnimation fadeOut = new AlphaAnimation(1f, 0f);
      fadeOut.setDuration(450);
      fadeOut.setAnimationListener(new Animation.AnimationListener() {
        public void onAnimationStart(Animation a) {}
        public void onAnimationRepeat(Animation a) {}
        public void onAnimationEnd(Animation a) {
          if (splash != null) splash.setVisibility(View.GONE);
        }
      });
      splash.startAnimation(fadeOut);
    }});
  }

  /** 登录态失效时亮出登录引导（唯一可见浏览器页的场景），并撤掉启动画面 */
  private void showLoginUi() {
    handler.post(new Runnable() { @Override public void run() {
      if (splash != null) splash.setVisibility(View.GONE);
      if (loginColumn != null) {
        loginColumn.setVisibility(View.VISIBLE);
        updateGuideStep(1, "登录状态已过期，请在下方页面重新登录 4399 账号");
      }
    }});
  }

  @Override public void onBackPressed() {
    if (consoleWv != null && consoleWv.getVisibility() == View.VISIBLE) { consoleWv.setVisibility(View.INVISIBLE); return; }
    super.onBackPressed();
  }

  private String readAsset(String name) {
    try {
      InputStream is = getAssets().open(name);
      BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
      StringBuilder sb = new StringBuilder(); String line;
      while ((line = br.readLine()) != null) sb.append(line).append('\n');
      br.close(); is.close();
      return sb.toString();
    } catch (Exception e) { Log.e(TAG, "readAsset " + name, e); return null; }
  }

  private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }
}
