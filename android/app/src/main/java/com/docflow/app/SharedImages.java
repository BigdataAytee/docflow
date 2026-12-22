package com.docflow.app;

import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Screenshots shared INTO DocFlow from another app (the enquiry inbox).
 *
 * The main way an enquiry arrives: a trader opens the customer's email, takes
 * a screenshot, hits Share, picks DocFlow. Android delivers that as an intent
 * on an activity that may be starting cold or already running, and the web
 * layer may not have booted yet — so the picture is parked here and collected
 * when the inbox asks for it, rather than pushed at a page that might not be
 * listening.
 *
 * READ ONCE, AS BYTES, AND NOTHING ELSE. The URI Android hands over is a
 * borrowed permission that expires; copying the bytes immediately is what
 * makes the picture ours to store. Nothing here touches the network, writes a
 * file, or looks at anything but the stream it was given.
 */
final class SharedImages {

    /** Bigger than any screenshot and small enough to hold in memory. */
    private static final int LIMIT = 12 * 1024 * 1024;

    private static final List<String> pending = new ArrayList<>();

    private SharedImages() {}

    /** Everything shared so far, handed over exactly once. */
    static synchronized List<String> take() {
        List<String> taken = new ArrayList<>(pending);
        pending.clear();
        return taken;
    }

    static synchronized void add(String dataUrl) {
        pending.add(dataUrl);
    }

    /** Pulls any shared images off an intent. Anything else is ignored. */
    static void absorb(ContentResolver resolver, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (action == null) return;
        String type = intent.getType();
        if (type == null || !type.startsWith("image/")) return;

        if (Intent.ACTION_SEND.equals(action)) {
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            String dataUrl = read(resolver, uri, type);
            if (dataUrl != null) add(dataUrl);
            return;
        }

        if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> uris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (uris == null) return;
            // An enquiry often spans screens, and sharing three at once is
            // how somebody sends all of it in one gesture.
            for (Uri uri : uris) {
                String dataUrl = read(resolver, uri, type);
                if (dataUrl != null) add(dataUrl);
            }
        }
    }

    private static String read(ContentResolver resolver, Uri uri, String type) {
        if (uri == null) return null;
        try (InputStream stream = resolver.openInputStream(uri)) {
            if (stream == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] chunk = new byte[16 * 1024];
            int read;
            int total = 0;
            while ((read = stream.read(chunk)) != -1) {
                total += read;
                // A refusal rather than an out-of-memory crash: the inbox
                // behaves as if nothing was shared, which is recoverable.
                if (total > LIMIT) return null;
                out.write(chunk, 0, read);
            }
            if (total == 0) return null;
            String base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            return "data:" + type + ";base64," + base64;
        } catch (Exception failure) {
            return null;
        }
    }
}
