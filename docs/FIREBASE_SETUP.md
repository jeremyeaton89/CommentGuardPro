# Firebase Setup Guide

## Why Firebase?

- **Free Tier**: 1GB storage, 50K reads/day, 20K writes/day
- **Fast**: Global CDN, edge computing
- **Simple**: REST API, no backend code needed
- **Scalable**: Can grow with your user base
- **Reliable**: Google infrastructure

## Setup Steps

### 1. Create Firebase Account
1. Go to https://console.firebase.google.com
2. Sign in with Google account
3. Click "Add project"
4. Enter project name (e.g., "comment-guard-pro-cache")
5. Disable Google Analytics (optional, for simplicity)
6. Click "Create project"

### 2. Enable Firestore Database

1. In Firebase Console, go to **Build** → **Firestore Database**
2. Click **Create database**
3. Choose **Start in test mode** (for now - we'll secure it later)
4. Select a location (choose closest to your users)
5. Click **Enable**

### 3. Get API Credentials

1. Go to **Project Settings** (gear icon) → **General**
2. Scroll down to **Your apps**
3. Click **Web** icon (`</>`)
4. Register app with a nickname (e.g., "Chrome Extension")
5. Copy the `firebaseConfig` object

### 4. Update Code

Update `src/lib/store.js`:
- Replace `YOUR_PROJECT_ID` with your Firebase project ID

### 5. Update Firestore Rules (Security)

Go to **Firestore Database** → **Rules** and update:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Allow public read/write for all collections (for testing/development)
    // This covers video_analyses, keywords, and any future collections
    match /{document=**} {
      allow read, write: if true;
    }
  }
}
```

Click **Publish**

## Why Firebase for This Use Case

Firebase Firestore is ideal because:
- ✅ Simple key-value storage (video_id → analysis)
- ✅ Excellent free tier (1.5M reads/month free)
- ✅ Low cost at scale ($0.18/month for 1M reads)
- ✅ Fast global CDN
- ✅ No SQL needed (simpler setup)

## Firebase REST API (No SDK Needed)

The implementation uses Firebase REST API, so you don't need to bundle the Firebase SDK. This keeps the extension lightweight!

## Monitoring Usage

1. Go to **Firebase Console** → **Usage and billing**
2. Monitor:
   - **Document reads**: Should stay under 50K/day
   - **Document writes**: Should stay under 20K/day
   - **Storage**: Should stay under 1GB

## Scaling Beyond Free Tier

If you exceed the free tier:
- **Pro plan**: $25/month (pay-as-you-go after free tier)
- Very reasonable pricing for reads/writes
- 1GB storage included, then $0.18/GB

For a shared cache, the free tier should handle thousands of users analyzing popular videos!

