# Run and Deploy Your AI Studio App

This contains everything you need to run your app locally.

View your app in AI Studio: <https://ai.studio/apps/a24ac270-f631-4e1a-b94b-8bbeac84f2a2>

## Run Locally

**Prerequisites:**  Node.js

1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Run on Android Emulator

1. Start the Vite dev server with `npm run dev`.
2. Open the Android emulator browser.
3. Try `http://10.0.2.2:3000` to reach the app running on your host machine.
4. Verify the main interactions: filters, carousel, zoom, share/copy, and download.

## Install As PWA

The project now includes a web manifest and a service worker so it can be installed from Chrome on Android.

1. Open the app inside the Android emulator.
2. In Chrome, use the install/add-to-home-screen option.
3. Launch the installed app and verify it opens in standalone mode.

## Android With Capacitor

The project now includes Capacitor so it can also be opened as an Android project.

This version is designed to work without bundled photos. On Android, the app reads the device gallery automatically on startup once photo permission is granted.

### Prerequisites

1. Java 17 or newer.
2. Android Studio with SDK Platform and Build Tools installed.
3. `adb` available in your PATH if you want to run on an emulator from terminal.

### Commands

1. Build and sync web assets into Android: `npm run build:mobile`
2. Sync Android project without rebuilding web assets: `npm run android:sync`
3. Open the Android project in Android Studio: `npm run android:open`

### Recommended flow

1. Run `npm run build:mobile`
2. Run `npm run android:open`
3. In Android Studio, start an emulator and run the generated Android app.
