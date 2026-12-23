package pk.awaazebraille.app;

import android.content.Context;
import android.content.res.AssetManager;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;

/** The Urdu voice inside the app: needs no internet and no voice on the phone. */
class BuiltinVoice {

    private static final String DIR = "voice";
    private static final int CHUNK = 110;
    private static final float PACE = 0.92f; // a little slower than the voice's own pace, as in the clips

    private final Context context;
    private OfflineTts tts;
    private volatile int turn = 0;

    BuiltinVoice(Context context) {
        this.context = context.getApplicationContext();
    }

    boolean available() {
        try (InputStream in = context.getAssets().open(DIR + "/tokens.txt")) {
            return in.read() >= 0;
        } catch (IOException e) {
            return false;
        }
    }

    /** Stops whatever is being spoken. */
    void stop() {
        turn++;
    }

    /** Loads the voice (about a second); safe to call more than once. */
    synchronized OfflineTts load() throws IOException {
        if (tts != null) return tts;
        // The pronunciation data must be ordinary files; the model is read from the package.
        long version = new File(context.getPackageCodePath()).lastModified();
        File data = new File(context.getFilesDir(), "espeak-" + version);
        if (!new File(data, "done").exists()) {
            File[] old = context.getFilesDir().listFiles((d, name) -> name.startsWith("espeak-"));
            if (old != null) for (File f : old) delete(f);
            copy(context.getAssets(), DIR + "/espeak-ng-data", data);
            if (!new File(data, "done").createNewFile()) throw new IOException("voice data");
        }
        OfflineTtsConfig c = new OfflineTtsConfig();
        c.getModel().getVits().setModel(DIR + "/model.onnx");
        c.getModel().getVits().setNoiseScale(0.4f); // steadier, clearer speech
        c.getModel().getVits().setNoiseScaleW(0.5f);
        c.getModel().getVits().setTokens(DIR + "/tokens.txt");
        c.getModel().getVits().setDataDir(data.getAbsolutePath());
        c.getModel().setNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
        tts = new OfflineTts(context.getAssets(), c);
        return tts;
    }

    /** Speaks and returns when finished or stopped. Call from a background thread. */
    void speak(String text, float rate) throws Exception {
        final int mine = ++turn;
        final OfflineTts voice = load();
        final ArrayBlockingQueue<float[]> ready = new ArrayBlockingQueue<>(3);
        final float[] end = new float[0];
        final Throwable[] failed = new Throwable[1];
        // The next sentence is prepared while the current one plays.
        Thread maker = new Thread(() -> {
            try {
                for (String part : split(text)) {
                    if (mine != turn) break;
                    float[] s;
                    synchronized (this) {
                        s = voice.generate(part, 0, rate * PACE).getSamples();
                    }
                    if (s.length > 0) put(ready, s, mine);
                }
            } catch (Throwable e) {
                failed[0] = e;
            }
            put(ready, end, mine);
        });
        maker.start();

        int hz = voice.sampleRate();
        int min = AudioTrack.getMinBufferSize(hz, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack track = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(hz).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .setBufferSizeInBytes(Math.max(min, hz)) // half a second; must be a whole number of 2-byte samples
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build();
        try {
            track.play();
            // The speaker needs a moment to wake up; without this the first sound is lost.
            short[] quiet = new short[hz / 4];
            long written = Math.max(0, track.write(quiet, 0, quiet.length));
            while (mine == turn) {
                float[] s = ready.poll(100, java.util.concurrent.TimeUnit.MILLISECONDS);
                if (s == null) continue;
                if (s == end) break;
                short[] pcm = toPcm(s);
                for (int at = 0; at < pcm.length && mine == turn; ) {
                    int n = track.write(pcm, at, Math.min(hz / 10, pcm.length - at));
                    if (n <= 0) throw new IOException("audio output " + n);
                    at += n;
                    written += n;
                }
            }
            if (mine == turn && failed[0] != null) throw new Exception(failed[0]);
            if (mine == turn && written > 0) {
                track.stop(); // plays what is still waiting
                long limit = System.currentTimeMillis() + 3000;
                while (mine == turn && track.getPlaybackHeadPosition() < written && System.currentTimeMillis() < limit) Thread.sleep(30);
            } else {
                track.pause();
                track.flush();
            }
        } finally {
            track.release();
        }
    }

    /** Writes the text as a WAV file that can be shared. */
    void save(String text, float rate, File file) throws Exception {
        OfflineTts voice = load();
        List<short[]> parts = new ArrayList<>();
        int total = 0;
        for (String part : split(text)) {
            GeneratedAudio a;
            synchronized (this) {
                a = voice.generate(part, 0, rate * PACE);
            }
            short[] pcm = toPcm(a.getSamples());
            parts.add(pcm);
            total += pcm.length;
        }
        if (total == 0) throw new IOException("nothing to say");
        int hz = voice.sampleRate(), bytes = total * 2;
        ByteBuffer b = ByteBuffer.allocate(44 + bytes).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes()).putInt(36 + bytes).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1);
        b.putInt(hz).putInt(hz * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(bytes);
        for (short[] p : parts) for (short v : p) b.putShort(v);
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(b.array());
        }
    }

    private void put(ArrayBlockingQueue<float[]> q, float[] s, int mine) {
        try {
            while (mine == turn && !q.offer(s, 100, java.util.concurrent.TimeUnit.MILLISECONDS)) { /* wait for room */ }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** Even loudness, with the consonants (s, sh, f) lifted for small phone speakers. */
    private static short[] toPcm(float[] s) {
        float[] y = new float[s.length];
        float low = 0, top = 0.05f;
        for (int i = 0; i < s.length; i++) {
            low += 0.57f * (s[i] - low);          // below about 3 kHz
            y[i] = low + 1.6f * (s[i] - low);     // above it: +4 dB
            top = Math.max(top, Math.abs(y[i]));
        }
        short[] out = new short[s.length];
        for (int i = 0; i < s.length; i++) out[i] = (short) Math.round(y[i] * 0.89f / top * 32767f);
        return out;
    }

    /** Sentences, and long ones cut between words, so speech starts quickly. */
    static List<String> split(String text) {
        List<String> out = new ArrayList<>();
        for (String s : text.split("(?<=[۔؟!?.\\n])")) {
            StringBuilder line = new StringBuilder();
            for (String w : s.trim().split("\\s+")) {
                if (line.length() > 0 && line.length() + w.length() > CHUNK) {
                    out.add(line.toString());
                    line.setLength(0);
                }
                if (line.length() > 0) line.append(' ');
                line.append(w);
            }
            if (line.toString().codePoints().anyMatch(Character::isLetterOrDigit)) out.add(line.toString());
        }
        return out;
    }

    private static void copy(AssetManager assets, String from, File to) throws IOException {
        String[] inside = assets.list(from);
        if (inside != null && inside.length > 0) {
            if (!to.isDirectory() && !to.mkdirs()) throw new IOException("cannot create " + to);
            for (String name : inside) copy(assets, from + "/" + name, new File(to, name));
            return;
        }
        try (InputStream in = assets.open(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[1 << 16];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        }
    }

    private static void delete(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File g : inside) delete(g);
        f.delete();
    }
}
