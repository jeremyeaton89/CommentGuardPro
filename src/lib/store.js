// Shared store for caching spam analysis results
// Uses Firebase Firestore (free tier) for fast, scalable storage

// Firebase configuration
// Note: We use REST API, so only projectId is needed for current implementation
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBsiaKaxE3gtJerxCSlN3G1aK21O7udOyY",
  authDomain: "commentguardpro-a6ab8.firebaseapp.com",
  projectId: "commentguardpro-a6ab8",
  storageBucket: "commentguardpro-a6ab8.firebasestorage.app",
  messagingSenderId: "170787644682",
  appId: "1:170787644682:web:6d89958dc061140a4a46f3",
  measurementId: "G-J891YMKW4W",
};

// Extract YouTube video ID from URL
export function extractVideoId(url) {
  try {
    const urlObj = new URL(url);
    // Handle different YouTube URL formats:
    // https://www.youtube.com/watch?v=VIDEO_ID
    // https://youtu.be/VIDEO_ID
    // https://www.youtube.com/embed/VIDEO_ID
    if (urlObj.hostname.includes("youtube.com")) {
      return urlObj.searchParams.get("v");
    } else if (urlObj.hostname.includes("youtu.be")) {
      return urlObj.pathname.slice(1);
    }
    return null;
  } catch (error) {
    console.error("Error extracting video ID:", error);
    return null;
  }
}

// Get cached analysis results for a video (using REST API for simplicity)
export async function getCachedAnalysis(videoId) {
  if (!videoId || !FIREBASE_CONFIG.projectId) {
    return null;
  }

  try {
    // Use Firebase REST API (no SDK needed)
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/video_analyses/${videoId}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (response.status === 404) {
      // Document doesn't exist yet
      return null;
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        `Failed to fetch cached analysis from Firebase:`,
        response.status,
        response.statusText,
        errorText
      );
      return null;
    }

    const data = await response.json();
    if (data && data.fields) {
      // Parse Firestore document format
      const analysisData = JSON.parse(data.fields.analysis_data.stringValue);

      // Check if cache is still valid (e.g., less than 7 days old)
      const updatedAt = new Date(data.fields.updated_at.timestampValue);
      const cacheAge = Date.now() - updatedAt.getTime();
      const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 days

      if (cacheAge < maxAge) {
        console.log(`Using cached analysis for video ${videoId}`);
        return analysisData;
      } else {
        console.log(`Cache expired for video ${videoId}`);
        return null;
      }
    }

    return null;
  } catch (error) {
    console.error("Error fetching cached analysis:", error);
    return null;
  }
}

// Save analysis results to cache (merges with existing data)
export async function saveAnalysis(videoId, newAnalysisData) {
  if (!videoId || !FIREBASE_CONFIG.projectId) {
    return false;
  }

  try {
    // Get existing data first to merge
    const existing = await getCachedAnalysis(videoId);
    let mergedComments = newAnalysisData.comments || [];

    if (existing && existing.comments) {
      // Merge: combine existing comments with new comments, avoiding duplicates
      const existingComments = existing.comments;
      const existingKeys = new Set(
        existingComments.map((c) => `${c.username}:${c.comment.trim()}`)
      );

      // Add new comments that don't already exist
      newAnalysisData.comments.forEach((comment) => {
        const key = `${comment.username}:${comment.comment.trim()}`;
        if (!existingKeys.has(key)) {
          existingComments.push(comment);
        }
      });

      mergedComments = existingComments;
    }

    // Calculate total comments count after merging
    const commentsCount = mergedComments.length;

    // Use Firebase REST API to save
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/video_analyses/${videoId}`;

    const document = {
      fields: {
        video_id: { stringValue: videoId },
        analysis_data: {
          stringValue: JSON.stringify({
            comments: mergedComments,
            timestamp: Date.now(),
          }),
        },
        comments_count: { integerValue: commentsCount.toString() },
        updated_at: { timestampValue: new Date().toISOString() },
      },
    };

    const response = await fetch(url, {
      method: "PATCH", // Use PATCH for upsert
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(document),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        `Failed to save analysis to Firebase:`,
        response.status,
        response.statusText,
        errorText
      );
      return false;
    }

    const responseData = await response.json();
    console.log(
      `✅ Successfully saved analysis to Firebase for video ${videoId} (${commentsCount} total comments)`
    );
    console.log("Firebase response:", responseData);
    return true;
  } catch (error) {
    console.error("Error saving analysis:", error);
    return false;
  }
}

// Save a keyword/phrase to the keywords collection
export async function saveKeyword(phrase) {
  if (!phrase || !FIREBASE_CONFIG.projectId) {
    return false;
  }

  try {
    // Normalize phrase: lowercase, trim, remove extra whitespace
    const normalizedPhrase = phrase.trim().toLowerCase().replace(/\s+/g, " ");
    
    if (normalizedPhrase.length < 2) {
      return false; // Skip very short phrases
    }

    // Use phrase as document ID (normalized) - this will create or update
    // Replace spaces and special chars with underscore for document ID
    const docId = normalizedPhrase
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "_")
      .substring(0, 100); // Limit document ID length

    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/keywords/${docId}`;

    const document = {
      fields: {
        phrase: { stringValue: normalizedPhrase },
        updated_at: { timestampValue: new Date().toISOString() },
      },
    };

    const response = await fetch(url, {
      method: "PATCH", // Use PATCH for upsert
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(document),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        `Failed to save keyword to Firebase:`,
        response.status,
        response.statusText,
        errorText
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error("Error saving keyword:", error);
    return false;
  }
}

// Check if we should use cache (based on user preference or default)
export async function shouldUseCache() {
  try {
    const result = await chrome.storage.local.get(["useCache"]);
    return result.useCache !== false; // Default to true
  } catch (error) {
    return true; // Default to using cache
  }
}
