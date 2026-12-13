package uz.marosimgo.toyxona;

import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.JavascriptInterface;

import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.BridgeActivity;

/**
 * Ilova ikonkasi bosilganda darhol MG loading ekrani (www/index.html, tools/mg-loader) ko'rinadi.
 * Android 12+ tizim ekranini butunlay o'chirib bo'lmaydi, shuning uchun u logosiz, faqat loader fonida
 * chiqadi va loader birinchi kadrini chizguncha turadi: ko'zga bitta uzluksiz loading bo'lib ko'rinadi.
 */
public class MainActivity extends BridgeActivity {

    private static final String PREFS = "mg_native";
    private static final long MAX_HOLD_MS = 2500;
    private volatile boolean loaderShown = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        boolean dark = isDark();
        // Android 11 va undan past: tizim ekranini shu activity chizadi, mavzuni shu yerda tanlaymiz.
        setTheme(dark ? R.style.AppTheme_NoActionBarLaunch_Dark : R.style.AppTheme_NoActionBarLaunch);
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !loaderShown);

        super.onCreate(savedInstanceState);

        bridge.getWebView().setBackgroundColor(Color.parseColor(dark ? "#141513" : "#FBF9F6"));
        bridge.getWebView().addJavascriptInterface(new NativeBridge(), "MGNative");
        // Android 12+ "stretch" overscroll butun WebView'ni (pastki menyu bilan birga) cho'zadi.
        bridge.getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
        // Skroll paytida o'ng chetda chiqadigan tizim skroll chizig'i kerak emas.
        bridge.getWebView().setVerticalScrollBarEnabled(false);
        bridge.getWebView().setHorizontalScrollBarEnabled(false);
        new Handler(Looper.getMainLooper()).postDelayed(() -> loaderShown = true, MAX_HOLD_MS);
    }

    private boolean isDark() {
        return "dark".equals(getSharedPreferences(PREFS, MODE_PRIVATE).getString("theme", "light"));
    }

    private void saveTheme(String theme) {
        boolean dark = "dark".equals(theme);
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (dark == isDark()) return;
        prefs.edit().putString("theme", dark ? "dark" : "light").apply();
        // Android 13+: keyingi ishga tushirishda tizim ekrani shu mavzu fonida chiqadi.
        if (Build.VERSION.SDK_INT >= 33) {
            int style = dark ? R.style.AppTheme_NoActionBarLaunch_Dark : R.style.AppTheme_NoActionBarLaunch;
            runOnUiThread(() -> getSplashScreen().setSplashScreenTheme(style));
        }
    }

    /** window.MGNative — loader va ilova JS'i chaqiradi. */
    private class NativeBridge {
        @JavascriptInterface
        public void shown(String theme) {
            if (theme != null) saveTheme(theme);
            loaderShown = true;
        }

        @JavascriptInterface
        public void setTheme(String theme) {
            if (theme != null) saveTheme(theme);
        }

        /** Butun ekran markazi va WebView'ning ekrandagi yuqori cheti (CSS px): loader nuqtalari tizim
         *  ekranidagi nuqtalar turgan joydan boshlanishi uchun. */
        @JavascriptInterface
        public String geometry() {
            float density = getResources().getDisplayMetrics().density;
            int[] loc = new int[2];
            bridge.getWebView().getLocationOnScreen(loc);
            float screenH = getWindow().getDecorView().getHeight();
            if (screenH <= 0) screenH = getResources().getDisplayMetrics().heightPixels;
            return "{\"cy\":" + (screenH / 2f / density) + ",\"top\":" + (loc[1] / density) + "}";
        }
    }
}
