# How to Verify Data is Stored in Firebase

## Method 1: Firebase Console (Recommended)

1. **Go to Firebase Console**
   - Visit: https://console.firebase.google.com/
   - Select your project: `commentguardpro-a6ab8`

2. **Navigate to Firestore Database**
   - In the left sidebar, click **"Firestore Database"**
   - You should see a collection called `video_analyses`

3. **Check for Documents**
   - Each document ID is a YouTube video ID
   - Click on a document to see its fields:
     - `video_id`: The YouTube video ID
     - `analysis_data`: JSON string containing the analysis
     - `updated_at`: Timestamp of last update

4. **View the Data**
   - The `analysis_data` field contains a JSON string
   - You can copy it and parse it in a JSON viewer to see the comments and analysis

## Method 2: Browser Console Logs

1. **Open Chrome DevTools**
   - Press `F12` or `Cmd+Option+I` (Mac) / `Ctrl+Shift+I` (Windows)
   - Go to the **Console** tab

2. **Look for Success Messages**
   - When data is saved, you should see:
     ```
     ✅ Successfully saved analysis to Firebase for video VIDEO_ID (X total comments)
     Firebase response: {...}
     ```

3. **Check for Errors**
   - If you see errors like:
     - `Failed to save analysis to Firebase: 403 Forbidden`
     - `Failed to save analysis to Firebase: 401 Unauthorized`
   - This means **Firestore security rules** need to be configured

## Method 3: Check Firestore Security Rules

If you're getting permission errors, you need to set up security rules:

1. **Go to Firestore Database** in Firebase Console
2. Click on the **"Rules"** tab
3. **Add these rules** (for development/testing):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Allow public read/write for all collections (for testing/development)
    // This covers video_analyses, keywords, and any future collections
    match /{document=**} {
      allow read, write: if true;  // ⚠️ Allows anyone to read/write (for testing)
    }
  }
}
```

4. **Click "Publish"** to save the rules

⚠️ **Note**: The rule above allows anyone to read/write. For production, you should restrict access:
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      // Only allow reads (writes should be authenticated or restricted)
      allow read: if true;
      allow write: if request.auth != null;  // Requires authentication
    }
  }
}
```

## Method 4: Test with a Specific Video

1. **Open a YouTube video** in your browser
2. **Open Chrome DevTools Console** (`F12`)
3. **Run the extension** and analyze comments
4. **Check the console** for:
   - `✅ Successfully saved analysis to Firebase for video [VIDEO_ID]`
5. **Go to Firebase Console** → Firestore Database
6. **Look for a document** with the video ID as the document ID

## Troubleshooting

### No data appearing in Firebase?

1. **Check browser console** for errors
2. **Verify security rules** are published (see Method 3)
3. **Check network tab** in DevTools:
   - Look for requests to `firestore.googleapis.com`
   - Check if they return 200 (success) or 403/401 (permission denied)

### Getting 403 Forbidden errors?

- Your Firestore security rules are blocking writes
- Follow **Method 3** to update the rules

### Data not persisting?

- Check if `saveAnalysis()` is being called (look for console logs)
- Verify the function returns `true` (check console)
- Make sure cache is enabled (check `shouldUseCache()`)

## Expected Data Structure

In Firestore, you should see documents like:

**Collection:** `video_analyses`  
**Document ID:** `dQw4w9WgXcQ` (example YouTube video ID)

**Fields:**
- `video_id`: `"dQw4w9WgXcQ"`
- `analysis_data`: `"{\"comments\":[...],\"timestamp\":1234567890}"` (JSON string)
- `updated_at`: `"2024-01-15T10:30:00.000Z"`

