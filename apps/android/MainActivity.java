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
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    // ROUND 79 - SCREEN FIT. WHY: new Android versions draw apps UNDER the status bar and the navigation bar, so the site header was hidden and the bottom was cut off.
    //   HOW: whatever space the system bars / camera notch / keyboard take is added as padding around the page, so the site sits exactly in the free area.
    //   IMPROVE: let the site draw behind the bars (nicer look) by reading the safe-area values instead of padding.
    final View content = findViewById(android.R.id.content);
    ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
      Insets b = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
      v.setPadding(b.left, b.top, b.right, b.bottom);
      return WindowInsetsCompat.CONSUMED;
    });
    // the bridge the web page can call: window.MFNative.keepAwake(true/false)
    getBridge().getWebView().addJavascriptInterface(new Object() {
      @JavascriptInterface public void keepAwake(final boolean on) {
        runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
      }
    }, "MFNative");
    // tell the page it runs inside the app (shows "Check for updates")
    getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript("window.MF_APP={version:'" + "__VERSION__" + "',platform:'android'}", null));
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
