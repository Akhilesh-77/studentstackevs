# Student Stack — Android APK & Deployment Guide

## 1. Install on Android Immediately (PWA)
Student Stack includes a full Web App Manifest, standalone display mode, offline service worker, and Android icons (`192x192`, `512x512`, and maskable `512x512`).
1. Open the hosted Student Stack URL in **Chrome on Android**.
2. Tap **Install App** in the Student Stack Settings screen (or Chrome's menu → **Add to Home screen / Install app**).
3. Launch **Student Stack** directly from your Android home screen with full-screen navigation and splash screen.

## 2. Build a Native Android APK with Capacitor
This cloud sandbox builds and runs the full-stack web/Android app without an Android SDK toolchain installed, so no `.apk` binary is pre-generated here. To produce a signed Android `.apk` on your local machine with Android Studio installed:

```bash
# 1. Install dependencies & build the production web bundle
npm install
npm run build

# 2. Install Capacitor & initialize Android project
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli
npx cap add android

# 3. Point capacitor.config.ts server.url to your deployed backend URL
#    (required so /api/* and /ws connect to your hosted Express/PostgreSQL server)
npx cap sync android

# 4. Open in Android Studio and build APK (Build -> Build Bundle(s) / APK(s) -> Build APK(s))
npx cap open android
```

## 3. PostgreSQL / Supabase Migration
A complete PostgreSQL schema with primary keys, foreign keys, indexes, constraints, and Row-Level Security (RLS) policies is provided in `supabase/schema.sql`.

## 4. Demonstration Accounts Notice
The seeded demonstration accounts (`admin@rvc.edu.in`, `student1@rvc.edu.in`, `student2@rvc.edu.in`, `student3@rvc.edu.in`) are strictly for college project evaluation and demonstration. Do not reuse shared demonstration credentials in a public production deployment.
