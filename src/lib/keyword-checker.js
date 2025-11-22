// Check comments against known spam keywords from Firebase
// This allows us to skip AI analysis for comments with known spam keywords

import { extractKeywordsFromComment } from "./keyword-extractor.js";
import logger from "./logger.js";

const FIREBASE_CONFIG = {
  projectId: "commentguardpro-a6ab8",
};

// Cache for keywords to avoid fetching on every comment check
let keywordsCache = null;
let keywordsCacheTimestamp = null;
const KEYWORDS_CACHE_DURATION = 60 * 60 * 1000; // 1 hour

// Fetch all known keywords from Firebase
async function fetchKeywordsFromFirebase() {
  try {
    // Use Firestore REST API to get the keywords list document
    // Similar to spam_usernames, we maintain a list document with all keywords
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/keywords/list`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.fields && data.fields.keywords_list) {
        const keywordsList = JSON.parse(data.fields.keywords_list.stringValue);
        keywordsCache = new Set(keywordsList.map((k) => k.toLowerCase()));
        keywordsCacheTimestamp = Date.now();
        logger.info(
          `Loaded ${keywordsCache.size} known spam keywords from Firebase`
        );
        return Array.from(keywordsCache);
      }
    } else if (response.status === 404) {
      // No keywords list yet
      keywordsCache = new Set();
      keywordsCacheTimestamp = Date.now();
      return [];
    }

    return [];
  } catch (error) {
    logger.error("Error fetching keywords from Firebase:", error);
    return [];
  }
}

// Get known keywords (from cache or Firebase)
async function getKnownKeywords() {
  // Check cache first
  if (
    keywordsCache &&
    keywordsCacheTimestamp &&
    Date.now() - keywordsCacheTimestamp < KEYWORDS_CACHE_DURATION
  ) {
    return Array.from(keywordsCache);
  }

  // Fetch from Firebase
  return await fetchKeywordsFromFirebase();
}

// Check if a comment contains known spam keywords
// This checks against saved keywords from previously analyzed spam comments
async function checkCommentAgainstKeywords(comment) {
  try {
    const commentLower = comment.toLowerCase();
    const matchedKeywords = [];

    // First, check against known keywords from Firebase (saved from previous spam comments)
    const knownKeywords = await getKnownKeywords();
    if (knownKeywords.length > 0) {
      for (const knownKeyword of knownKeywords) {
        const keywordLower = knownKeyword.toLowerCase();
        // Check if comment contains this known spam keyword
        if (commentLower.includes(keywordLower)) {
          matchedKeywords.push(knownKeyword);
        }
      }
    }

    // Also extract and check for strong spam patterns (even if not in saved keywords yet)
    // This catches new spam patterns immediately
    const extractedKeywords = await extractKeywordsFromComment(comment);

    const strongSpamIndicators = [
      /^https?:\/\//i, // URLs
      /[\w.-]+@[\w.-]+\.\w+/i, // Email addresses
      /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/, // Phone numbers
      /whatsapp|wa\.me/i, // WhatsApp links
      /click\s+here/i, // Click here phrase
    ];

    // Check extracted keywords against strong spam patterns
    for (const keyword of extractedKeywords) {
      const keywordLower = keyword.toLowerCase();

      // Skip if already matched from known keywords
      if (matchedKeywords.some((k) => k.toLowerCase() === keywordLower)) {
        continue;
      }

      // Check if keyword matches strong spam patterns
      for (const pattern of strongSpamIndicators) {
        if (pattern.test(keyword)) {
          matchedKeywords.push(keyword);
          break;
        }
      }

      // Check for coin names with numbers (strong spam indicator)
      if (!matchedKeywords.some((k) => k.toLowerCase() === keywordLower)) {
        if (/[0-9]/.test(keyword) && /^[a-z][a-z0-9]{2,20}$/i.test(keyword)) {
          // This looks like a spam coin name (e.g., GROK1234)
          matchedKeywords.push(keyword);
        }
      }
    }

    const isSpam = matchedKeywords.length > 0;
    return { isSpam, matchedKeywords };
  } catch (error) {
    logger.error("Error checking comment against keywords:", error);
    return { isSpam: false, matchedKeywords: [] };
  }
}

// Check multiple comments against keywords and return matches
export async function checkCommentsAgainstKeywords(comments) {
  const keywordMatches = [];
  const remainingComments = [];

  for (const comment of comments) {
    const result = await checkCommentAgainstKeywords(comment.comment);

    if (result.isSpam && result.matchedKeywords.length > 0) {
      // This comment matches spam keywords - mark as spam immediately
      keywordMatches.push({
        username: comment.username,
        comment: comment.comment,
        rating: comment.rating || 0,
        replyCount: comment.replyCount || 0,
        spam: "YES",
        confidence: "9", // High confidence for keyword matches
        keywords: result.matchedKeywords,
        method: "keyword", // Identifies this was caught by keyword matching
      });
    } else {
      // No keyword match - needs AI analysis
      remainingComments.push(comment);
    }
  }

  if (keywordMatches.length > 0) {
    logger.success(
      `📌 Keyword check: Found ${keywordMatches.length} spam comments via keywords (skipping AI)`
    );
  }

  return { keywordMatches, remainingComments };
}
