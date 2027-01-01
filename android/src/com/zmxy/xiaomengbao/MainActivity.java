package com.zmxy.xiaomengbao;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.text.InputType;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletionService;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 小梦宝 Android 壳：
 *  - 启动页 splash.html
 *  - 自动扫描同一 WiFi 下的电脑端执行器（GET /api/ping 命中 app=xiaomengbao）
 *  - 找到后直接加载 http://<电脑IP>:8765/ 的控制台页面
 */
public class MainActivity extends Activity {
  private static final int PORT = 8765;
  private static final String PREFS = "xiaomengbao";
  private static final String KEY_LAST = "last_bases";
  private static final String SPLASH = "file:///android_asset/splash.html";
  private static final String APP_TAG = "\"app\":\"xiaomengbao\"";

  private WebView web;
  private SharedPreferences sp;
  private ExecutorService scanController;
  private volatile boolean scanning = false;
  private String splashMsg = null;

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    sp = getSharedPreferences(PREFS, MODE_PRIVATE);
    scanController = Executors.newSingleThreadExecutor();

    web = new WebView(this);
    web.setBackgroundColor(0xFFFFF4F0);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(true);
    s.setCacheMode(WebSettings.LOAD_DEFAULT);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setTextZoom(100);
    s.setUseWideViewPort(true);
    s.setLoadWithOverviewMode(true);

    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return false;
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request != null && request.isForMainFrame()) {
          showSplash("电脑端走丢了…");
        }
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        if (url != null && url.startsWith("file:")) {
          if (splashMsg != null) {
            evalJs("window.ZMSplashMsg && ZMSplashMsg(" + JSONObject.quote(splashMsg) + ")");
            splashMsg = null;
          }
          startScan();
        }
      }
    });

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, final JsPromptResult result) {
        final EditText et = new EditText(MainActivity.this);
        et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        et.setHint("http://192.168.1.10:8765");
        if (defaultValue != null) et.setText(defaultValue);
        FrameLayout box = new FrameLayout(MainActivity.this);
        int pad = (int) (18 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);
        box.addView(et, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        new AlertDialog.Builder(MainActivity.this)
            .setTitle("小梦宝")
            .setMessage(message)
            .setView(box)
            .setNegativeButton("取消", new DialogInterface.OnClickListener() {
              @Override public void onClick(DialogInterface d, int w) { result.cancel(); }
            })
            .setPositiveButton("好的", new DialogInterface.OnClickListener() {
              @Override public void onClick(DialogInterface d, int w) { result.confirm(et.getText().toString()); }
            })
            .setOnCancelListener(new DialogInterface.OnCancelListener() {
              @Override public void onCancel(DialogInterface d) { result.cancel(); }
            })
            .show();
        return true;
      }
    });

    web.addJavascriptInterface(new Bridge(), "ZMHost");
    setContentView(web);
    web.loadUrl(SPLASH);
  }

  private class Bridge {
    @JavascriptInterface
    public void rescan() {
      startScan();
    }

    @JavascriptInterface
    public void connect(String raw) {
      manualConnect(raw);
    }

    @JavascriptInterface
    public String appVersion() {
      return "1.0.0";
    }
  }

  private void evalJs(final String js) {
    if (web == null) return;
    web.evaluateJavascript(js, null);
  }

  private void showSplash(String reason) {
    splashMsg = reason;
    if (web != null) web.loadUrl(SPLASH);
  }

  private void startScan() {
    runOnUiThread(new Runnable() {
      @Override
      public void run() {
        if (scanning) return;
        scanning = true;
        evalJs("window.ZMScan && ZMScan({state:'scanning'})");
        scanController.submit(new Runnable() {
          @Override
          public void run() {
            final String found = scanNetwork();
            scanning = false;
            runOnUiThread(new Runnable() {
              @Override
              public void run() {
                String cur = web == null ? null : web.getUrl();
                boolean onSplash = cur == null || cur.startsWith("file:");
                if (found != null) {
                  onFound(found);
                } else if (onSplash) {
                  evalJs("window.ZMScan && ZMScan({ok:false,msg:'还没有找到电脑端'})");
                }
              }
            });
          }
        });
      }
    });
  }

  private void manualConnect(final String raw) {
    final String base = normalizeBase(raw);
    if (base == null) {
      runOnUiThread(new Runnable() {
        @Override public void run() {
          evalJs("window.ZMScan && ZMScan({ok:false,msg:'地址格式不对哦'})");
        }
      });
      return;
    }
    runOnUiThread(new Runnable() {
      @Override public void run() {
        evalJs("window.ZMScan && ZMScan({state:'scanning'})");
      }
    });
    scanController.submit(new Runnable() {
      @Override
      public void run() {
        final boolean ok = probe(base);
        runOnUiThread(new Runnable() {
          @Override
          public void run() {
            if (ok) onFound(base);
            else evalJs("window.ZMScan && ZMScan({ok:false,msg:'连不上这个地址，检查一下电脑端是否启动'})");
          }
        });
      }
    });
  }

  private void onFound(final String base) {
    LinkedHashSet<String> set = new LinkedHashSet<String>();
    set.add(base);
    String last = sp.getString(KEY_LAST, "");
    for (String s : last.split(",")) {
      s = s.trim();
      if (s.length() > 0 && set.size() < 3) set.add(s);
    }
    StringBuilder sb = new StringBuilder();
    for (String s : set) {
      if (sb.length() > 0) sb.append(',');
      sb.append(s);
    }
    sp.edit().putString(KEY_LAST, sb.toString()).apply();
    evalJs("window.ZMScan && ZMScan({ok:true,base:" + JSONObject.quote(base) + "})");
    web.postDelayed(new Runnable() {
      @Override
      public void run() {
        if (web != null) web.loadUrl(base + "/");
      }
    }, 420);
  }

  private String scanNetwork() {
    // 1) 上次成功地址 + 本机回环（adb reverse 转发）—— 秒级命中
    LinkedHashSet<String> quick = new LinkedHashSet<String>();
    String last = sp.getString(KEY_LAST, "");
    for (String s : last.split(",")) {
      s = s.trim();
      if (s.length() > 0) quick.add(s);
    }
    quick.add("http://127.0.0.1:" + PORT);
    for (String b : quick) {
      if (probe(b)) return b;
    }

    // 2) UDP 广播发现（跨 /24 的同一 WiFi 也能找到）
    String u = udpDiscover();
    if (u != null) return u;

    // 3) 同网段 TCP 扫描（本机 /24 逐個探测）
    LinkedHashSet<String> set = new LinkedHashSet<String>();
    for (String pfx : localSubnets()) {
      for (int i = 1; i <= 254; i++) set.add("http://" + pfx + i + ":" + PORT);
    }
    if (set.isEmpty()) return null;
    final List<String> cands = new ArrayList<String>(set);

    int threads = Math.min(64, Math.max(16, cands.size() / 2));
    ExecutorService pool = Executors.newFixedThreadPool(threads);
    CompletionService<String> ecs = new ExecutorCompletionService<String>(pool);
    final AtomicBoolean stop = new AtomicBoolean(false);
    for (final String base : cands) {
      ecs.submit(new Callable<String>() {
        @Override public String call() {
          if (stop.get()) return null;
          if (probe(base)) {
            stop.set(true);
            return base;
          }
          return null;
        }
      });
    }
    String found = null;
    try {
      for (int i = 0; i < cands.size(); i++) {
        Future<String> f = ecs.take();
        try {
          String r = f.get();
          if (r != null) { found = r; break; }
        } catch (Exception ignore) { }
      }
    } catch (InterruptedException ignore) {
    } finally {
      pool.shutdownNow();
    }
    return found;
  }

  /** 广播 "ZM_DISCOVER" 到 UDP 8765，等电脑端（executor）回应 */
  private String udpDiscover() {
    DatagramSocket sock = null;
    try {
      sock = new DatagramSocket();
      sock.setBroadcast(true);
      sock.setSoTimeout(350);
      byte[] req = "ZM_DISCOVER".getBytes("utf-8");
      LinkedHashSet<String> targets = new LinkedHashSet<String>();
      targets.add("255.255.255.255");
      for (String bc : localBroadcasts()) targets.add(bc);
      for (String t : targets) {
        try {
          InetAddress addr = InetAddress.getByName(t);
          sock.send(new DatagramPacket(req, req.length, addr, PORT));
        } catch (Exception ignore) { }
      }
      long deadline = System.currentTimeMillis() + 1600;
      byte[] buf = new byte[512];
      while (System.currentTimeMillis() < deadline) {
        try {
          DatagramPacket resp = new DatagramPacket(buf, buf.length);
          sock.receive(resp);
          String body = new String(resp.getData(), 0, resp.getLength(), "utf-8");
          if (body.contains("xiaomengbao")) {
            String base = "http://" + resp.getAddress().getHostAddress() + ":" + PORT;
            if (probe(base)) return base;
          }
        } catch (SocketTimeoutException te) {
          // 继续等到总超时
        } catch (Exception e) {
          break;
        }
      }
    } catch (Exception ignore) {
    } finally {
      if (sock != null) {
        try { sock.close(); } catch (Exception ignore) { }
      }
    }
    return null;
  }

  private List<String> localBroadcasts() {
    LinkedHashSet<String> out = new LinkedHashSet<String>();
    try {
      Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
      while (ifs != null && ifs.hasMoreElements()) {
        NetworkInterface nif = ifs.nextElement();
        if (!nif.isUp() || nif.isLoopback()) continue;
        for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
          if (ia.getAddress() instanceof Inet4Address && ia.getBroadcast() != null) {
            out.add(ia.getBroadcast().getHostAddress());
          }
        }
      }
    } catch (Exception ignore) { }
    return new ArrayList<String>(out);
  }

  private List<String> localSubnets() {
    LinkedHashSet<String> out = new LinkedHashSet<String>();
    try {
      Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
      while (ifs != null && ifs.hasMoreElements()) {
        NetworkInterface nif = ifs.nextElement();
        if (!nif.isUp() || nif.isLoopback()) continue;
        Enumeration<InetAddress> addrs = nif.getInetAddresses();
        while (addrs.hasMoreElements()) {
          InetAddress a = addrs.nextElement();
          if (!(a instanceof Inet4Address)) continue;
          if (a.isLoopbackAddress() || a.isLinkLocalAddress()) continue;
          String ip = a.getHostAddress();
          int dot = ip.lastIndexOf('.');
          if (dot > 0) out.add(ip.substring(0, dot + 1));
        }
      }
    } catch (Exception ignore) { }
    return new ArrayList<String>(out);
  }

  private static String normalizeBase(String raw) {
    if (raw == null) return null;
    String s = raw.trim();
    if (s.length() == 0) return null;
    if (!s.startsWith("http://") && !s.startsWith("https://")) s = "http://" + s;
    while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
    try {
      URL u = new URL(s);
      if (u.getHost() == null || u.getHost().length() == 0) return null;
      if (u.getPort() <= 0) s = u.getProtocol() + "://" + u.getHost() + ":" + PORT;
      return s;
    } catch (Exception e) {
      return null;
    }
  }

  private static boolean probe(String base) {
    HttpURLConnection c = null;
    try {
      URL u = new URL(base + "/api/ping");
      c = (HttpURLConnection) u.openConnection();
      c.setConnectTimeout(450);
      c.setReadTimeout(900);
      c.setUseCaches(false);
      c.setInstanceFollowRedirects(false);
      c.setRequestProperty("Accept", "application/json");
      if (c.getResponseCode() != 200) return false;
      BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), "utf-8"));
      StringBuilder sb = new StringBuilder();
      char[] buf = new char[256];
      int n;
      while ((n = br.read(buf)) > 0 && sb.length() < 512) sb.append(buf, 0, n);
      br.close();
      String body = sb.toString();
      return body.contains(APP_TAG) || body.contains("\"app\": \"xiaomengbao\"");
    } catch (Exception e) {
      return false;
    } finally {
      if (c != null) {
        try { c.disconnect(); } catch (Exception ignore) { }
      }
    }
  }

  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) {
      web.goBack();
    } else {
      super.onBackPressed();
    }
  }

  @Override
  protected void onDestroy() {
    try { if (scanController != null) scanController.shutdownNow(); } catch (Exception ignore) { }
    try { if (web != null) { web.removeJavascriptInterface("ZMHost"); web.destroy(); } } catch (Exception ignore) { }
    super.onDestroy();
  }
}
