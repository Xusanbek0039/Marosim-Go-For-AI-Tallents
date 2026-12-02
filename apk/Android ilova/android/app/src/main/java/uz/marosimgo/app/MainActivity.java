package uz.marosimgo.app;

import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** Ilova ikonkasi bosilgan zahoti tizim splash'i chiqadi va www/index.html dagi loading ekran
     *  chizilmaguncha ekranda turadi: oradagi bo'sh oq ekran yo'qoladi. */
    private static final long MAX_SPLASH_MS = 3000;
    private volatile boolean webReady = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !webReady);

        super.onCreate(savedInstanceState);

        WebView webView = bridge.getWebView();
        webView.setBackgroundColor(Color.parseColor("#FBF9F6"));
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView view) {
                webReady = true;
            }
        });
        // Sahifa biror sabab bilan kechiksa ham splash abadiy qolib ketmasin.
        new Handler(Looper.getMainLooper()).postDelayed(() -> webReady = true, MAX_SPLASH_MS);
    }
}
