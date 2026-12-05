// MangaFlow Android - the one Java file of the app.
// WHY: (1) the phone's Share menu must be able to send a chapter link to MangaFlow, (2) the screen must stay on while auto-scroll runs
//      (the web "wake lock" is not reliable in every browser, the phone's own FLAG_KEEP_SCREEN_ON always is).
// HOW: (1) AndroidManifest has an intent-filter for shared text; the shared link is read here and the site is opened with ?text=<link> (the site finds the link and starts reading).
//      (2) a tiny JavaScript bridge called MFNative lets autoscroll.js switch the flag on and off.
// IMPROVE: also keep the screen on while a long download runs.
package io.github.dharmadr.mangaflow;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    // the bridge the web page can call: window.MFNative.keepAwake(true/false)
    getBridge().getWebView().addJavascriptInterface(new Object() {
      @JavascriptInterface public void keepAwake(final boolean on) {
        runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
      }
    }, "MFNative");
    // tell the page it runs inside the app (shows "Check for updates")
    getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript("window.MF_APP={version:'" + BuildConfig.VERSION_NAME + "',platform:'android'}", null));
    handleShare(getIntent());
  }

  @Override
  protected void onNewIntent(Intent intent) { super.onNewIntent(intent); handleShare(intent); }

  // a shared link (or text that contains one) opens in reading mode
  private void handleShare(Intent intent) {
    if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
    String text = intent.getStringExtra(Intent.EXTRA_TEXT);
    if (text == null) return;
    final String target = "https://localhost/index.html?text=" + Uri.encode(text);
    getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(target));
  }
}
