package com.oldysy.daily;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * 今日打卡 · 安卓外壳
 *
 * 只做一件事：把打包进 assets 的网页铺满整个窗口。
 * 网页本身是完整的应用（数据全在 localStorage），这里不掺任何业务逻辑。
 */
public class MainActivity extends Activity {

    /** 页面在包内的位置。file:// 协议有个副作用是好事：
     *  页面里 USE_CLOUD = (protocol === 'https:') 会判定为 false，
     *  于是走纯本地分支，不发任何网络请求——离线可用，也没有跨域问题。 */
    private static final String START_URL = "file:///android_asset/www/index.html";

    private static final String BG = "#F7F8FA";

    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        applySystemBars();

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor(BG));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        // 打卡记录全在 localStorage，不打开这个等于白装
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        // 系统把字体调到最大时，不要让页面布局散架
        s.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 29) {
            // 系统深色模式下别把浅色页面强行反色
            s.setForceDark(WebSettings.FORCE_DARK_OFF);
        }

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());

        // 页面里点「导出数据」时调这个。网页版走浏览器下载，
        // App 里 WebView 没有下载器，开了分享面板反而能真把文件弄出去。
        web.addJavascriptInterface(new JsBridge(this), "DailyApp");

        // 出问题时能连电脑用 chrome://inspect 调，平时无感
        WebView.setWebContentsDebuggingEnabled(true);

        setContentView(web);
        web.loadUrl(START_URL);
    }


    /** 状态栏 / 导航栏跟页面同色，看起来是 App 而不是浏览器 */
    private void applySystemBars() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 21) {
            w.setStatusBarColor(Color.parseColor(BG));
            w.setNavigationBarColor(Color.parseColor(BG));
        }
        if (Build.VERSION.SDK_INT >= 23) {
            int flags = w.getDecorView().getSystemUiVisibility()
                    | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;   // 浅色底 → 图标用深色
            if (Build.VERSION.SDK_INT >= 26) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            w.getDecorView().setSystemUiVisibility(flags);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            // 刘海屏：内容铺到边缘，具体避让交给页面里的 env(safe-area-inset-*)
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // 物理返回键先退页面内的历史（切换视图也走 ?view=），退无可退才退出
        if (keyCode == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) {
            web.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
