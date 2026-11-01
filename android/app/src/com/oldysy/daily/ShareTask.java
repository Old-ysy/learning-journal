package com.oldysy.daily;

import android.content.Intent;

/** 把备份文本丢进系统分享面板：文件传输助手、邮箱、备忘录都行 */
public class ShareTask implements Runnable {

    private final MainActivity host;
    private final String filename;
    private final String content;

    ShareTask(MainActivity host, String filename, String content) {
        this.host = host;
        this.filename = filename;
        this.content = content;
    }

    @Override
    public void run() {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_SUBJECT, filename);
        send.putExtra(Intent.EXTRA_TEXT, content);
        host.startActivity(Intent.createChooser(send, "导出备份"));
    }
}
