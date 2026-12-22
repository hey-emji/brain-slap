#!/usr/bin/env python3
"""
Patches the freshly generated Capacitor Android project during CI (or local cap sync) to enable:
1. True sticky immersive fullscreen (hides notification/status bar & nav bar across Android 10-15)
2. Cutout shortEdges support (no black bar around camera notch)
3. Edge-to-edge IME bottom-inset padding so opening the soft keyboard cleanly resizes the WebView
   instead of panning the trivia question off-screen
4. Portrait lock + adjustResize in AndroidManifest.xml
5. Auto-incrementing versionCode/versionName + HD launcher icons
"""

import os
import re
from PIL import Image

BUILD_NUM = int(os.environ.get("BUILD_NUM", "1"))

# 1. Bump versionCode & versionName AND explicitly lock debug signing to committed keystore
gradle_path = "android/app/build.gradle"
with open(gradle_path, "r", encoding="utf-8") as f:
    txt = f.read()
txt = re.sub(r"versionCode\s+\d+", f"versionCode {BUILD_NUM}", txt)
txt = re.sub(r'versionName\s+"[^"]+"', f'versionName "0.1.{BUILD_NUM}"', txt)

signing_block = """    signingConfigs {
        debug {
            storeFile file("../../android-signing/debug.keystore")
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }"""

if "signingConfigs" not in txt:
    txt = txt.replace("    buildTypes {", signing_block, 1)

with open(gradle_path, "w", encoding="utf-8") as f:
    f.write(txt)
print(f"[patch-android] versionCode={BUILD_NUM}, versionName=0.1.{BUILD_NUM}, locked debug signingConfig")

# 2. Patch MainActivity.java for sticky immersive fullscreen + keyboard IME-safe resize
main_activity_path = "android/app/src/main/java/com/brainslap/app/MainActivity.java"
main_activity_java = """package com.brainslap.app;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        applyImmersiveFullscreen();

        // Keep top/bottom system bars hidden while cleanly resizing WebView above the soft keyboard
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                v.setPadding(0, 0, 0, imeInsets.bottom);
                if (imeInsets.bottom == 0) {
                    applyImmersiveFullscreen();
                }
                return WindowInsetsCompat.CONSUMED;
            });
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersiveFullscreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveFullscreen();
        }
    }

    private void applyImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
"""
os.makedirs(os.path.dirname(main_activity_path), exist_ok=True)
with open(main_activity_path, "w", encoding="utf-8") as f:
    f.write(main_activity_java)
print(f"[patch-android] Patched {main_activity_path} with sticky immersive fullscreen + IME insets")

# 3. Patch AndroidManifest.xml: adjustResize + portrait lock on MainActivity
manifest_path = "android/app/src/main/AndroidManifest.xml"
with open(manifest_path, "r", encoding="utf-8") as f:
    manifest = f.read()

if 'android:windowSoftInputMode=' in manifest:
    manifest = re.sub(
        r'android:windowSoftInputMode="[^"]+"',
        'android:windowSoftInputMode="adjustResize"',
        manifest,
    )
else:
    manifest = manifest.replace(
        'android:name=".MainActivity"',
        'android:name=".MainActivity"\n            android:windowSoftInputMode="adjustResize"',
    )

if 'android:screenOrientation=' not in manifest:
    manifest = manifest.replace(
        'android:name=".MainActivity"',
        'android:name=".MainActivity"\n            android:screenOrientation="portrait"',
    )

with open(manifest_path, "w", encoding="utf-8") as f:
    f.write(manifest)
print(f"[patch-android] Patched {manifest_path} with adjustResize + portrait lock")

# 4. Patch styles.xml so cold launch & active theme are fullscreen without notification bar
styles_path = "android/app/src/main/res/values/styles.xml"
if os.path.exists(styles_path):
    with open(styles_path, "r", encoding="utf-8") as f:
        styles = f.read()
    if "android:windowFullscreen" not in styles:
        fullscreen_items = """        <item name="android:windowFullscreen">true</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
"""
        styles = styles.replace(
            '<item name="windowNoTitle">true</item>',
            '<item name="windowNoTitle">true</item>\n' + fullscreen_items,
        )
        with open(styles_path, "w", encoding="utf-8") as f:
            f.write(styles)
        print(f"[patch-android] Patched {styles_path} for fullscreen launch theme")

# 5. Apply HD launcher icon across all Android densities
src = Image.open("public/assets/icon-512.png").convert("RGBA")
densities = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
for folder, px in densities.items():
    d = os.path.join("android/app/src/main/res", folder)
    if os.path.isdir(d):
        resized = src.resize((px, px), Image.Resampling.LANCZOS)
        resized.save(os.path.join(d, "ic_launcher.png"))
        resized.save(os.path.join(d, "ic_launcher_round.png"))
        resized.save(os.path.join(d, "ic_launcher_foreground.png"))
print("[patch-android] Applied HD launcher icons across all densities")
