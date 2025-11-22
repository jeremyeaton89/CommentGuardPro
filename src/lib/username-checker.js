// Check comments against known spam usernames from Firebase
// This allows us to skip AI analysis for comments from known spam accounts

import logger from "./logger.js";

const FIREBASE_CONFIG = {
  projectId: "commentguardpro-a6ab8",
};

// Cache for spam usernames to avoid fetching on every comment check
let spamUsernamesCache = null;
let spamUsernamesCacheTimestamp = null;
const USERNAMES_CACHE_DURATION = 60 * 60 * 1000; // 1 hour

// Fetch all spam usernames from Firebase
export async function fetchSpamUsernamesFromFirebase() {
  try {
    // Use Firestore REST API to list all documents in spam_usernames collection
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/spam_usernames`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.documents && Array.isArray(data.documents)) {
        // Extract usernames from each document
        const usernames = data.documents
          .map((doc) => {
            if (doc.fields && doc.fields.username) {
              return doc.fields.username.stringValue;
            }
            return null;
          })
          .filter((u) => u !== null);

        spamUsernamesCache = new Set(usernames.map((u) => u.toLowerCase()));
        spamUsernamesCacheTimestamp = Date.now();
        logger.info(
          `Loaded ${spamUsernamesCache.size} spam usernames from Firebase`
        );
        return Array.from(spamUsernamesCache);
      } else if (!data.documents || data.documents.length === 0) {
        // Collection exists but is empty
        spamUsernamesCache = new Set();
        spamUsernamesCacheTimestamp = Date.now();
        return [];
      }
    } else if (response.status === 404) {
      // Collection doesn't exist yet
      spamUsernamesCache = new Set();
      spamUsernamesCacheTimestamp = Date.now();
      return [];
    }

    return [];
  } catch (error) {
    logger.error("Error fetching spam usernames from Firebase:", error);
    return [];
  }
}

// Get spam usernames (from cache or Firebase)
export async function getSpamUsernames() {
  // Check cache first
  if (
    spamUsernamesCache &&
    spamUsernamesCacheTimestamp &&
    Date.now() - spamUsernamesCacheTimestamp < USERNAMES_CACHE_DURATION
  ) {
    return Array.from(spamUsernamesCache);
  }

  // Fetch from Firebase
  return await fetchSpamUsernamesFromFirebase();
}

// Save a spam username to Firebase
export async function saveSpamUsername(username) {
  if (!username || !FIREBASE_CONFIG.projectId) {
    return false;
  }

  try {
    // Normalize username: lowercase, trim
    const normalizedUsername = username.trim().toLowerCase();

    if (normalizedUsername.length < 1) {
      return false; // Skip empty usernames
    }

    // Use normalized username as document ID (sanitize for Firestore)
    const docId = normalizedUsername
      .replace(/[^a-z0-9_-]/g, "_")
      .substring(0, 100); // Limit document ID length

    // Check if username already exists to get current count
    const existingUsernames = await getSpamUsernames();
    const usernameExists = existingUsernames
      .map((u) => u.toLowerCase())
      .includes(normalizedUsername);

    // Get current count if exists, otherwise start at 1
    let currentCount = 1;
    if (usernameExists) {
      // Fetch the existing document to get current count
      const getUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/spam_usernames/${docId}`;
      const getResponse = await fetch(getUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (getResponse.ok) {
        const docData = await getResponse.json();
        if (docData.fields && docData.fields.count) {
          currentCount =
            parseInt(docData.fields.count.integerValue || "1", 10) + 1;
        }
      }
    }

    // Save username as individual document in Firebase
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/spam_usernames/${docId}`;

    const document = {
      fields: {
        username: {
          stringValue: normalizedUsername,
        },
        count: {
          integerValue: currentCount.toString(),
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
        `Failed to save spam username to Firebase: ${response.status} ${response.statusText}`,
        errorText
      );
      return false;
    }

    // Update cache
    if (!spamUsernamesCache) {
      spamUsernamesCache = new Set();
    }
    spamUsernamesCache.add(normalizedUsername);
    spamUsernamesCacheTimestamp = Date.now();

    return true;
  } catch (error) {
    logger.error("Error saving spam username:", error);
    return false;
  }
}

// Check multiple comments against spam usernames and return matches
export async function checkCommentsAgainstUsernames(comments) {
  const usernameMatches = [];
  const remainingComments = [];

  // Get spam usernames
  const spamUsernames = await getSpamUsernames();
  const spamUsernamesSet = new Set(spamUsernames.map((u) => u.toLowerCase()));

  if (spamUsernamesSet.size === 0) {
    // No spam usernames yet, return all comments as remaining
    return { usernameMatches: [], remainingComments: comments };
  }

  for (const comment of comments) {
    const usernameLower = comment.username.trim().toLowerCase();

    if (spamUsernamesSet.has(usernameLower)) {
      // This comment is from a known spam username - mark as spam immediately
      usernameMatches.push({
        username: comment.username,
        comment: comment.comment,
        rating: comment.rating || 0,
        replyCount: comment.replyCount || 0,
        spam: "YES",
        confidence: "8", // High confidence for username matches
        keywords: [], // Will be extracted later if needed
        method: "username", // Identifies this was caught by username matching
      });
    } else {
      // Not a known spam username - needs further analysis
      remainingComments.push(comment);
    }
  }

  if (usernameMatches.length > 0) {
    logger.success(
      `👤 Username check: Found ${usernameMatches.length} spam comments from known spam usernames (skipping AI)`
    );
  }

  return { usernameMatches, remainingComments };
}

