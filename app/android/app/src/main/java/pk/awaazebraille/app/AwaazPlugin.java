package pk.awaazebraille.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** What the web part of the app cannot do alone: speech, sharing, TalkBack check. */
@CapacitorPlugin(name = "Awaaz")
public class AwaazPlugin extends Plugin {

    private final ExecutorService worker = Executors.newCachedThreadPool();
    private final CountDownLatch phoneReady = new CountDownLatch(1);
    private final Map<String, PluginCall> speaking = new ConcurrentHashMap<>();
    private volatile TextToSpeech phone;
    private volatile boolean phoneWorks = false;
    private volatile int seq = 0;
    private BuiltinVoice builtin;

    @Override
    public void load() {
        builtin = new BuiltinVoice(getContext());
        phone = new TextToSpeech(getContext(), (status) -> {
            phoneWorks = status == TextToSpeech.SUCCESS;
            phoneReady.countDown();
        });
        phone.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String id) {}

            @Override
            public void onDone(String id) {
                finish(id, null);
            }

            @Override
            public void onStop(String id, boolean interrupted) {
                finish(id, null);
            }

            @Override
            public void onError(String id) {
                finish(id, "speech failed");
            }

            @Override
            public void onError(String id, int code) {
                finish(id, "speech failed " + code);
            }
        });
        // Read the voice once in the background so the first page speaks without a wait.
        worker.execute(() -> {
            try {
                if (builtin.available() && voice("ur") == null) builtin.load();
            } catch (Throwable e) {
                android.util.Log.e("Awaaz", "voice", e);
            }
        });
    }

    private void finish(String id, String error) {
        PluginCall call = id == null ? null : speaking.remove(id);
        if (call == null) return;
        if (error == null) call.resolve(); else call.reject(error);
    }

    /** A voice for the language that is on the phone and works without internet. */
    private Voice voice(String lang) {
        try {
            phoneReady.await(4, TimeUnit.SECONDS);
            Set<Voice> all = phoneWorks ? phone.getVoices() : null;
            if (all == null) return null;
            Voice best = null;
            for (Voice v : all) {
                if (!sameLanguage(v.getLocale(), lang) || v.isNetworkConnectionRequired()) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                if (best == null || v.getQuality() > best.getQuality()) best = v;
            }
            return best;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } catch (RuntimeException e) {
            return null; // some phone voices crash here; the built-in one is used
        }
    }

    private static boolean sameLanguage(Locale l, String lang) {
        return l != null && (l.getLanguage().equals(lang) || l.getLanguage().equals(new Locale(lang).getISO3Language()));
    }

    @PluginMethod
    public void info(PluginCall call) {
        worker.execute(() -> {
            AccessibilityManager am = (AccessibilityManager) getContext().getSystemService(Context.ACCESSIBILITY_SERVICE);
            JSObject r = new JSObject();
            r.put("screenReader", am != null && am.isEnabled() && am.isTouchExplorationEnabled());
            r.put("urduVoice", voice("ur") != null);
            r.put("builtin", builtin.available());
            call.resolve(r);
        });
    }

    /** {text, lang: ur|en, rate, engine: auto|builtin|phone}; resolves when finished or stopped. */
    @PluginMethod
    public void speak(PluginCall call) {
        final String text = call.getString("text", ""), lang = call.getString("lang", "ur"), engine = call.getString("engine", "auto");
        final float rate = call.getFloat("rate", 1f);
        stopAll();
        final int mine = seq;
        worker.execute(() -> {
            try {
                boolean urdu = "ur".equals(lang);
                Voice v = urdu && "builtin".equals(engine) ? null : voice(lang);
                if (mine != seq) {
                    call.resolve();
                    return;
                }
                if (v == null && urdu && builtin.available()) {
                    builtin.speak(text, rate);
                    call.resolve();
                    return;
                }
                if (!phoneWorks) {
                    call.reject("no voice");
                    return;
                }
                if (v != null) phone.setVoice(v); else phone.setLanguage(new Locale(lang));
                phone.setSpeechRate(rate);
                String id = "u" + System.nanoTime();
                speaking.put(id, call);
                String cut = text.length() > TextToSpeech.getMaxSpeechInputLength() ? text.substring(0, TextToSpeech.getMaxSpeechInputLength()) : text;
                if (phone.speak(cut, TextToSpeech.QUEUE_FLUSH, new Bundle(), id) != TextToSpeech.SUCCESS) finish(id, "speech failed");
                else if (mine != seq) phone.stop();
            } catch (Throwable e) {
                android.util.Log.e("Awaaz", "speak", e);
                call.reject("speech failed");
            }
        });
    }

    private void stopAll() {
        seq++;
        builtin.stop();
        if (phoneWorks) phone.stop();
        for (String id : speaking.keySet()) finish(id, null);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopAll();
        call.resolve();
    }

    @PluginMethod
    public void share(PluginCall call) {
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        open(call, Intent.createChooser(send, call.getString("title", "")));
    }

    /** Shares the text as a sound file, for example to WhatsApp. */
    @PluginMethod
    public void shareAudio(PluginCall call) {
        worker.execute(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "share");
                if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("cache");
                File file = new File(dir, "awaaz-e-braille.wav");
                builtin.save(call.getString("text", ""), call.getFloat("rate", 1f), file);
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                Intent send = new Intent(Intent.ACTION_SEND).setType("audio/wav").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri("", uri));
                open(call, Intent.createChooser(send, null));
            } catch (Throwable e) {
                android.util.Log.e("Awaaz", "shareAudio", e);
                call.reject("could not make the sound file");
            }
        });
    }

    /** Opens this app's page in the phone settings (to allow the camera). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        open(call, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
    }

    /** Keeps the screen on, and the same way up, while the camera is looking for a page. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            // A phone held flat over a page keeps changing its mind about which way is up.
            getActivity().setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_LOCKED : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** Colours the edges of the screen to match the chosen theme: {color: "#rrggbb", light}. */
    @PluginMethod
    public void bars(PluginCall call) {
        boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
        String color = call.getString("color", "#0b1020");
        getActivity().runOnUiThread(() -> {
            try {
                int c = Color.parseColor(color);
                getActivity().getWindow().getDecorView().setBackgroundColor(c);
                bridge.getWebView().setBackgroundColor(c);
                WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getActivity().getWindow(), getActivity().getWindow().getDecorView());
                bars.setAppearanceLightStatusBars(light);
                bars.setAppearanceLightNavigationBars(light);
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("colour");
            }
        });
    }

    /** {name, mime, data: base64} -> {saved, place}. Goes to the Downloads folder. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            // Older phones: the system asks where to put it, so no storage permission is needed.
            Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(call.getString("mime", "text/plain")).putExtra(Intent.EXTRA_TITLE, call.getString("name", "awaaz"));
            try {
                startActivityForResult(call, pick, "picked");
            } catch (RuntimeException e) {
                call.reject("could not save");
            }
            return;
        }
        worker.execute(() -> {
            ContentResolver files = getContext().getContentResolver();
            Uri uri = null;
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, call.getString("name", "awaaz"));
                v.put(MediaStore.MediaColumns.MIME_TYPE, call.getString("mime", "text/plain"));
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                uri = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                write(call, uri);
            } catch (Exception e) {
                android.util.Log.e("Awaaz", "saveFile", e);
                if (uri != null) files.delete(uri, null, null);
                call.reject("could not save");
            }
        });
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (uri == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        worker.execute(() -> {
            try {
                write(call, uri);
            } catch (Exception e) {
                call.reject("could not save");
            }
        });
    }

    private void write(PluginCall call, Uri uri) throws IOException {
        try (OutputStream out = uri == null ? null : getContext().getContentResolver().openOutputStream(uri)) {
            if (out == null) throw new IOException("no file");
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
        }
        call.resolve(new JSObject().put("saved", true));
    }

    /** Opens the phone's page for adding voices (Google's Urdu voice is free). */
    @PluginMethod
    public void getVoice(PluginCall call) {
        Intent add = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
        if (add.resolveActivity(getContext().getPackageManager()) == null) add = new Intent("com.android.settings.TTS_SETTINGS");
        open(call, add);
    }

    private void open(PluginCall call, Intent intent) {
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(intent);
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("could not open");
            }
        });
    }

    @Override
    protected void handleOnPause() {
        stopAll();
    }

    @Override
    protected void handleOnDestroy() {
        stopAll();
        phone.shutdown();
        worker.shutdown();
    }
}
