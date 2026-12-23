package com.portfoliomanager.mobile;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.content.Context;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.net.URI;

public class MainActivity extends Activity {
    private static final String PREFERENCES = "portfolio_mobile";
    private static final String SERVER_KEY = "server_url";
    private LinearLayout root;
    private EditText serverInput;
    private WebView webView;
    private String serverOrigin;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CookieManager.getInstance().setAcceptCookie(true);
        showServerForm(getPreferences(MODE_PRIVATE).getString(SERVER_KEY, ""));
    }

    private void showServerForm(String savedUrl) {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(24), dp(28), dp(24), dp(24));
        root.setBackgroundColor(Color.rgb(244, 247, 249));

        TextView title = new TextView(this);
        title.setText("Connect to your Portfolio Manager");
        title.setTextSize(22);
        title.setTextColor(Color.rgb(27, 36, 48));
        root.addView(title);

        TextView help = new TextView(this);
        help.setText("Enter the base URL of the server hosting your web app. Use HTTPS for hosted servers.");
        help.setTextSize(14);
        help.setTextColor(Color.rgb(82, 96, 110));
        LinearLayout.LayoutParams helpParams = new LinearLayout.LayoutParams(-1, -2);
        helpParams.topMargin = dp(10);
        root.addView(help, helpParams);

        serverInput = new EditText(this);
        serverInput.setSingleLine(true);
        serverInput.setInputType(URI_INPUT_TYPE);
        serverInput.setHint("https://your-server.example");
        serverInput.setText(savedUrl);
        LinearLayout.LayoutParams inputParams = new LinearLayout.LayoutParams(-1, -2);
        inputParams.topMargin = dp(18);
        root.addView(serverInput, inputParams);

        Button connect = new Button(this);
        connect.setText("Connect");
        connect.setOnClickListener(view -> connect());
        LinearLayout.LayoutParams buttonParams = new LinearLayout.LayoutParams(-1, -2);
        buttonParams.topMargin = dp(12);
        root.addView(connect, buttonParams);
        setContentView(root);
    }

    private static final int URI_INPUT_TYPE = 17;

    private void connect() {
        String baseUrl = normalizeBaseUrl(serverInput.getText().toString());
        if (baseUrl == null) {
            serverInput.setError("Enter a valid http or https server URL.");
            return;
        }
        getPreferences(MODE_PRIVATE).edit().putString(SERVER_KEY, baseUrl).apply();
        serverOrigin = origin(baseUrl);
        hideKeyboard();
        showWebView(baseUrl + "/mobile");
    }

    private void showWebView(String url) {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setGravity(android.view.Gravity.CENTER_VERTICAL);
        toolbar.setPadding(dp(8), dp(4), dp(8), dp(4));
        toolbar.setBackgroundColor(Color.rgb(244, 247, 249));
        TextView title = new TextView(this);
        title.setText("Portfolio Manager");
        title.setTextSize(16);
        title.setTextColor(Color.rgb(27, 36, 48));
        toolbar.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        Button serverButton = new Button(this);
        serverButton.setText("Server");
        serverButton.setOnClickListener(view -> showServerForm(
                getPreferences(MODE_PRIVATE).getString(SERVER_KEY, "")));
        toolbar.addView(serverButton);
        root.addView(toolbar);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(244, 247, 249));
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String destination = request.getUrl().toString();
                if (serverOrigin.equals(origin(destination))) return false;
                Toast.makeText(MainActivity.this, "Navigation outside the configured server is blocked.", Toast.LENGTH_SHORT).show();
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String loadedUrl) {
                super.onPageFinished(view, loadedUrl);
                view.evaluateJavascript(
                        "document.documentElement.style.setProperty('color-scheme','light')",
                        null);
            }
        });
        root.addView(webView, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        webView.loadUrl(url);
    }

    private String normalizeBaseUrl(String raw) {
        String value = raw == null ? "" : raw.trim();
        while (value.endsWith("/")) value = value.substring(0, value.length() - 1);
        try {
            URI uri = URI.create(value);
            if (!("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))) return null;
            if (uri.getHost() == null || uri.getRawUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null) return null;
            if (uri.getRawPath() != null && !uri.getRawPath().isEmpty()) return null;
            return value;
        } catch (IllegalArgumentException error) {
            return null;
        }
    }

    private String origin(String value) {
        try {
            URI uri = URI.create(value);
            int port = uri.getPort();
            if (port == -1) port = "https".equals(uri.getScheme()) ? 443 : 80;
            return uri.getScheme() + "://" + uri.getHost() + ":" + port;
        } catch (IllegalArgumentException error) {
            return "";
        }
    }

    private void hideKeyboard() {
        View focused = getCurrentFocus();
        if (focused != null) {
            ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE))
                    .hideSoftInputFromWindow(focused.getWindowToken(), 0);
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
