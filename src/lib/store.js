// Shared store for caching spam analysis results
// Uses Firebase Firestore (free tier) for fast, scalable storage

// Firebase configuration
// TODO: Replace with your Firebase project ID
// Get this from: https://console.firebase.google.com/project/_/settings/general
// Note: We use REST API, so only projectId is needed
const FIREBASE_CONFIG = {
  projectId: "YOUR_PROJECT_ID",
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
  if (!videoId || !FIREBASE_CONFIG.projectId || FIREBASE_CONFIG.projectId === "YOUR_PROJECT_ID") {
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
      console.error("Failed to fetch cached analysis:", response.statusText);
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
  if (!videoId || !FIREBASE_CONFIG.projectId || FIREBASE_CONFIG.projectId === "YOUR_PROJECT_ID") {
    return false;
  }

  try {
    // Get existing data first to merge
    const existing = await getCachedAnalysis(videoId);
    let mergedRows = newAnalysisData.rows || [];

    if (existing && existing.rows) {
      // Merge: combine existing rows with new rows, avoiding duplicates
      const existingRows = existing.rows;
      const existingComments = new Set(
        existingRows.map((row) => row.comment.trim())
      );

      // Add new rows that don't already exist
      newAnalysisData.rows.forEach((row) => {
        if (!existingComments.has(row.comment.trim())) {
          existingRows.push(row);
        }
      });

      mergedRows = existingRows;
    }

    // Use Firebase REST API to save
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/video_analyses/${videoId}`;
    
    const document = {
      fields: {
        video_id: { stringValue: videoId },
        analysis_data: { stringValue: JSON.stringify({
          rows: mergedRows,
          timestamp: Date.now(),
        })},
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
      console.error("Failed to save analysis:", response.statusText);
      return false;
    }

    console.log(`Saved analysis for video ${videoId} (${mergedRows.length} total rows)`);
    return true;
  } catch (error) {
    console.error("Error saving analysis:", error);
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

