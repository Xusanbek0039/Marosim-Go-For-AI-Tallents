package uz.marosimgo.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.JavascriptInterface;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Ilova ikonkasi bosilganda darhol MG loading ekrani (www/index.html, tools/mg-loader/apk-video.mjs) ko'rinadi.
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

        bridge.getWebView().setBackgroundColor(Color.parseColor(dark ? "#141513" : "#F3F7FB"));
        bridge.getWebView().addJavascriptInterface(new NativeBridge(), "MGNative");
        // Android 12+ "stretch" overscroll butun WebView'ni (pastki menyu bilan birga) cho'zadi.
        bridge.getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
        // Skroll paytida o'ng chetda chiqadigan tizim skroll chizig'i kerak emas.
        bridge.getWebView().setVerticalScrollBarEnabled(false);
        bridge.getWebView().setHorizontalScrollBarEnabled(false);
        installKeyboardResize();
        new Handler(Looper.getMainLooper()).postDelayed(() -> loaderShown = true, MAX_HOLD_MS);
    }

    private volatile boolean keyboardResize = false;

    /** Kirish ekranlari: klaviatura balandligicha pastdan joy qoldiramiz, WebView haqiqatan kichrayadi. */
    private void installKeyboardResize() {
        if (Build.VERSION.SDK_INT < 30) return;
        View content = findViewById(android.R.id.content);
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
            int ime = androidx.core.view.WindowInsetsCompat.Type.ime();
            int bars = androidx.core.view.WindowInsetsCompat.Type.systemBars();
            int bottom = keyboardResize ? insets.getInsets(ime).bottom : 0;
            v.setPadding(0, 0, 0, bottom);
            if (bottom == 0) return insets;
            androidx.core.graphics.Insets b = insets.getInsets(bars);
            return new androidx.core.view.WindowInsetsCompat.Builder(insets)
                    .setInsets(ime, androidx.core.graphics.Insets.NONE)
                    .setInsets(bars, androidx.core.graphics.Insets.of(b.left, b.top, b.right, 0))
                    .build();
        });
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
        public void setKeyboardResize(boolean on) {
            if (keyboardResize == on) return;
            keyboardResize = on;
            runOnUiThread(() -> androidx.core.view.ViewCompat.requestApplyInsets(findViewById(android.R.id.content)));
        }

        @JavascriptInterface
        public void setTheme(String theme) {
            if (theme != null) saveTheme(theme);
        }

        /**
         * Rasmni telefon galereyasiga saqlaydi: Pictures/MarosimGo albomi.
         * Qaytaradi: "ok" | "permission" (Android 9 va past: ruxsat so'raldi, qayta bosish kerak) | "error:..."
         */
        @JavascriptInterface
        public String saveImage(String base64, String mime, String name) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String type = mime != null && !mime.isEmpty() ? mime : "image/jpeg";
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    values.put(MediaStore.Images.Media.MIME_TYPE, type);
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/MarosimGo");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                    Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return "error:insert";
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) return "error:stream";
                        out.write(bytes);
                    } catch (Exception e) {
                        resolver.delete(uri, null, null);
                        throw e;
                    }
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return "ok";
                }
                // Android 6–9: umumiy xotiraga yozish uchun runtime ruxsat kerak.
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    runOnUiThread(() -> ActivityCompat.requestPermissions(MainActivity.this,
                            new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 7301));
                    return "permission";
                }
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "MarosimGo");
                if (!dir.exists() && !dir.mkdirs()) return "error:mkdir";
                File file = new File(dir, name);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                MediaScannerConnection.scanFile(MainActivity.this, new String[]{file.getAbsolutePath()}, new String[]{type}, null);
                return "ok";
            } catch (Exception e) {
                return "error:" + e.getClass().getSimpleName();
            }
        }

        /** Rasmni boshqa ilovalarga (Telegram, Instagram...) ulashish oynasini ochadi. */
        @JavascriptInterface
        public String shareImage(String base64, String mime, String name) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                File dir = new File(getCacheDir(), "share");
                if (!dir.exists() && !dir.mkdirs()) return "error:mkdir";
                File file = new File(dir, name);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", file);
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mime != null && !mime.isEmpty() ? mime : "image/jpeg");
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(send, "Ulashish");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(chooser));
                return "ok";
            } catch (Exception e) {
                return "error:" + e.getClass().getSimpleName();
            }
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
