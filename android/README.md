# Android app

The Android client is a read-only WebView wrapper around the same Portfolio Manager server. It opens the server's `/mobile` page, uses the server's existing sign-in, and supports Overview KPIs, the investment summary, and value-history charts. Investment names are not links.

Open the `android` folder in Android Studio and build the `app` debug APK, or run `gradle assembleDebug` from this folder. The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

On first launch, enter the server's base URL (for example, `https://portfolio.example.com`) and sign in with the account already configured on that server. HTTPS is recommended for hosted servers; cleartext HTTP is enabled to allow trusted local-network development servers.
