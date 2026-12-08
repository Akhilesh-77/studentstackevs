# Student Stack — Android APK & Local Deployment Guide

## 1. 100% Local On-Device Storage
Student Stack stores all user accounts, listings, exchange requests, saved items, messages, reviews, notifications, and uploaded photos directly on the device using IndexedDB with a localStorage backup mirror. No external backend server, cloud database, Google Sign-In, or paid API keys are required.

## 2. Install on Android Immediately (PWA)
Student Stack includes a full Web App Manifest, standalone display mode, offline service worker, and official Student Stack Android icons (`192x192`, `512x512`, and maskable `512x512`).
1. Open the Student Stack URL in **Chrome on Android**.
2. Tap **Install Android App** in the Settings screen (or Chrome's menu → **Add to Home screen / Install app**).
3. Launch **Student Stack** directly from your Android home screen with full-screen navigation and complete offline persistence.

## 3. Build a Native Android APK with Capacitor
Because Student Stack runs 100% locally on the device, the bundled `dist/` folder works directly inside a Capacitor Android WebView with zero external server configuration:

```bash
# 1. Install dependencies & build the production web bundle
npm install
npm run build

# 2. Install Capacitor & initialize Android project
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli
npx cap add android
npx cap sync android

# 3. Open in Android Studio and build APK (Build -> Build Bundle(s) / APK(s) -> Build APK(s))
npx cap open android
```

## 4. Accounts & Local Persistence
You can register new student accounts directly on the device or sign in with any of the pre-seeded RV College demo accounts (`admin@rvc.edu.in`, `student1@rvc.edu.in`, `student2@rvc.edu.in`, `student3@rvc.edu.in`). Existing local accounts and data are preserved across app restarts.
