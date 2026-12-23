package ru.dalveter.billiard.qa;

import java.util.Map;

/** Pure allowlist gate shared by the client and host source-launcher regression. */
public final class LocalRoute {
    private LocalRoute() {}
    public static final String ORIGIN = "https://appassets.androidplatform.net";
    public static final String MOUNT = "/billiard/";
    public static final String ENTRY = ORIGIN + MOUNT + "index.html";

    static String assetName(String method, String url, Map<String, String> known) {
        if (!"GET".equals(method) || url == null || !url.startsWith(ORIGIN + MOUNT)) return null;
        // Do not decode, normalize, or parse opaque URI aliases. Only the exact
        // known URI bytes may reach the AndroidX loader; reject encoded paths.
        for (int i = 0; i < url.length(); i++) {
            char c = url.charAt(i);
            if (c < 33 || c > 126 || c == '%' || c == '?' || c == '#' || c == '\\') return null;
        }
        String name = url.substring((ORIGIN + MOUNT).length());
        return known.containsKey(name) ? name : null;
    }

    static boolean allowNavigation(String method, String url, boolean mainFrame) {
        return mainFrame && "GET".equals(method) && ENTRY.equals(url);
    }
}
