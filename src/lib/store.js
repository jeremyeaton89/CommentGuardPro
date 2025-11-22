// Shared store for caching spam analysis results
// Uses Firebase Firestore (free tier) for fast, scalable storage

import logger from "./logger.js";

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
    logger.error("Error extracting video ID:", error);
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
      logger.error(
        `Failed to fetch cached analysis from Firebase: ${response.status} ${response.statusText}`,
        errorText,
        "firebase"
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
        logger.info(`Using cached analysis for video ${videoId}`, "firebase");
        return analysisData;
      } else {
        logger.info(`Cache expired for video ${videoId}`, "firebase");
        return null;
      }
    }

    return null;
  } catch (error) {
    logger.error("Error fetching cached analysis:", error, "firebase");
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

    // Count spam vs non-spam comments
    let spamCount = 0;
    let nonSpamCount = 0;
    mergedComments.forEach((comment) => {
      if (comment.analysis && comment.analysis.spam) {
        const isSpam = comment.analysis.spam.trim().toUpperCase() === "YES";
        if (isSpam) {
          spamCount++;
        } else {
          nonSpamCount++;
        }
      }
    });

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
      logger.error(
        `Failed to save analysis to Firebase: ${response.status} ${response.statusText}`,
        errorText,
        "firebase"
      );
      return false;
    }

    logger.success(
      `Successfully saved analysis to Firebase for video ${videoId} (${commentsCount} total comments)`,
      "firebase"
    );
    logger.info(
      `Saved video_analyses: ${videoId} (${commentsCount} comments: ${spamCount} spam, ${nonSpamCount} not spam)`,
      "firebase"
    );
    return true;
  } catch (error) {
    logger.error("Error saving analysis:", error, "firebase");
    return false;
  }
}

// Save a keyword/phrase to the keywords collection
// Keywords are stored as individual documents with phrase as document ID (like spam_usernames)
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

    // Use normalized phrase as document ID (sanitized for Firestore)
    // Replace spaces and special chars with underscore for document ID
    const docId = normalizedPhrase
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "_")
      .substring(0, 100); // Limit document ID length

    // Check if keyword already exists
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/keywords/${docId}`;

    try {
      const checkResponse = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (checkResponse.ok) {
        // Keyword already exists, no need to save again
        logger.debug(
          `Keyword already exists: "${normalizedPhrase}"`,
          "firebase"
        );
        return true;
      }
    } catch (err) {
      // Error checking - continue to save
    }

    // Save keyword with phrase as document ID
    const document = {
      fields: {
        phrase: {
          stringValue: normalizedPhrase,
        },
        updated_at: {
          timestampValue: new Date().toISOString(),
        },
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
      logger.error(
        `Failed to save keyword to Firebase: ${response.status} ${response.statusText}`,
        errorText,
        "firebase"
      );
      return false;
    }

    logger.info(`Saved keyword: "${normalizedPhrase}"`, "firebase");
    return true;
  } catch (error) {
    logger.error("Error saving keyword:", error, "firebase");
    return false;
  }
}

// Fetch all keywords from Firebase (used for keyword matching)
// Exported for use in keyword-checker.js
// Note: Firestore REST API doesn't have a direct "list all" endpoint,
// so we can't easily fetch all keywords. Instead, we maintain a cache
// and keywords are checked individually when needed.
// For keyword matching, we check against known patterns first, then
// saved keywords are used as a secondary check.
export async function fetchAllKeywords() {
  // Since Firestore REST API doesn't support listing all documents easily,
  // we can't fetch all keywords directly. However, this is OK because:
  // 1. Keyword matching primarily uses pattern matching (URLs, emails, etc.)
  // 2. Saved keywords are checked when comments are matched against patterns
  // 3. The keyword-checker.js uses pattern matching first, then checks saved keywords
  //
  // If we need to fetch all keywords in the future, we could:
  // - Use a list document (like we had before)
  // - Or use Firestore SDK client-side
  // - Or maintain a cached list that gets updated when keywords are saved
  //
  // For now, return empty array - pattern matching handles most cases
  return [];
}

// Get or fetch list of legitimate cryptocurrencies from Firebase/CoinMarketCap
export async function getLegitimateCoins() {
  if (!FIREBASE_CONFIG.projectId) {
    return [];
  }

  try {
    // First check Firebase for cached list
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/legitimate_coins/list`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.fields) {
        const coinList = JSON.parse(data.fields.coin_list.stringValue);
        const updatedAt = new Date(data.fields.updated_at.timestampValue);
        const age = Date.now() - updatedAt.getTime();
        const maxAge = 24 * 60 * 60 * 1000; // 24 hours

        // If cache is fresh (less than 24 hours), use it
        if (age < maxAge) {
          logger.success(
            `Using cached legitimate coins list (${
              coinList.length
            } coins, ${Math.round(age / 1000 / 60)} minutes old)`,
            "firebase"
          );
          return coinList;
        } else {
          logger.info(
            `Cached coin list expired (${Math.round(
              age / 1000 / 60 / 60
            )} hours old), fetching new list...`,
            "firebase"
          );
        }
      }
    } else if (response.status === 404) {
      logger.info(
        "No cached coin list found, fetching from CoinMarketCap...",
        "firebase"
      );
    }

    // Fetch new list from CoinMarketCap via background script (to avoid CORS)
    logger.info(
      "Attempting to fetch coins from CoinMarketCap...",
      "coinmarketcap"
    );
    const coinList = await fetchLegitimateCoinsFromAPI();
    logger.info(
      `Received ${coinList?.length || 0} coins from fetch`,
      "coinmarketcap"
    );

    if (coinList && coinList.length > 0) {
      // Save to Firebase
      logger.info("Saving coins to Firebase...", "firebase");
      const saveResult = await saveLegitimateCoinsToFirebase(coinList);
      if (saveResult) {
        logger.success(
          `Successfully saved and cached ${coinList.length} coins in Firebase`,
          "firebase"
        );
      } else {
        logger.error("Failed to save coins to Firebase", null, "firebase");
      }
      return coinList;
    } else {
      logger.warn(
        "No coins received from CoinMarketCap API, cannot save to Firebase"
      );
    }

    return [];
  } catch (error) {
    logger.error("Error getting legitimate coins:", error);
    return [];
  }
}

// Fetch top 500 legitimate cryptocurrencies from CoinMarketCap API via background script
async function fetchLegitimateCoinsFromAPI() {
  return new Promise((resolve) => {
    logger.info("Sending message to background script to fetch coins...");
    chrome.runtime.sendMessage({ action: "fetchCoins" }, (response) => {
      if (chrome.runtime.lastError) {
        logger.error(
          "Error sending message to background script:",
          chrome.runtime.lastError
        );
        resolve([]);
        return;
      }

      if (response && response.success) {
        const coinCount = response.coinList?.length || 0;
        if (coinCount > 0) {
          logger.success(`Received ${coinCount} coins from background script`);
          resolve(response.coinList || []);
        } else {
          logger.error(
            "Background script returned success but no coins in response"
          );
          resolve([]);
        }
      } else {
        const errorMsg = response?.error || "Unknown error";
        logger.error(
          `Failed to fetch coins from background script: ${errorMsg}`
        );
        if (response) {
          logger.error("Full response from background script:", response);
        }
        resolve([]);
      }
    });
  });
}

// Save legitimate coins list to Firebase
async function saveLegitimateCoinsToFirebase(coinList) {
  if (!coinList || coinList.length === 0 || !FIREBASE_CONFIG.projectId) {
    return false;
  }

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/legitimate_coins/list`;

    const document = {
      fields: {
        coin_list: {
          stringValue: JSON.stringify(coinList),
        },
        updated_at: { timestampValue: new Date().toISOString() },
        count: { integerValue: coinList.length.toString() },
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
      logger.error(
        `Failed to save coin list to Firebase: ${response.status} ${response.statusText}`,
        errorText
      );
      return false;
    }

    logger.success(`Saved ${coinList.length} legitimate coins to Firebase`);
    return true;
  } catch (error) {
    logger.error("Error saving coin list to Firebase:", error);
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
