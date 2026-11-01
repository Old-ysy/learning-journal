package com.oldysy.daily;

import android.webkit.JavascriptInterface;

/**
 * 网页和原生之间唯一的通道。
 *
 * 为什么做成独立顶层类而不是 MainActivity 的内部类：
 * javac 会给内部类写 NestMembers 属性，build-tools 34 自带的 d8(R8 8.2)
 * 在 Windows 上解析到它直接抛 NPE，整个 dex 编译失败。
 * 拆成顶层类就没有这个属性，d8 能正常吃进去。
 */
public class JsBridge {

    private final MainActivity host;

    JsBridge(MainActivity host) {
        this.host = host;
    }

    /**
     * 导出一份备份。
     * 网页版这里走的是 <a download>，App 里 WebView 没有下载器，
     * 点了什么都不会发生 —— 所以换成系统分享面板。
     */
    @JavascriptInterface
    public void shareExport(String filename, String content) {
        // JS 线程调进来的，弹界面必须回主线程
        host.runOnUiThread(new ShareTask(host, filename, content));
    }
}
