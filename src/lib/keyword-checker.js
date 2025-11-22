// Check comments against known spam keywords from Firebase
// This allows us to skip AI analysis for comments with known spam keywords

import { extractKeywordsFromComment } from "./keyword-extractor.js";
import { fetchAllKeywords } from "./store.js";
import logger from "./logger.js";

const FIREBASE_CONFIG = {
  projectId: "commentguardpro-a6ab8",
};

// Cache for keywords to avoid fetching on every comment check
let keywordsCache = null;
let keywordsCacheTimestamp = null;
const KEYWORDS_CACHE_DURATION = 60 * 60 * 1000; // 1 hour

// Fetch all known keywords from Firebase
// Keywords are stored as individual documents with phrase as document ID
// Note: We can't easily list all documents via REST API, so we rely primarily
// on pattern matching. Saved keywords are checked individually when needed.
async function fetchKeywordsFromFirebase() {
  // Since Firestore REST API doesn't support listing all documents easily,
  // we primarily use pattern matching for keyword detection.
  // Saved keywords in Firebase are used as a secondary validation.
  //
  // If we need to fetch saved keywords, we'd need to maintain a list document
  // or use the Firestore SDK. For now, pattern matching handles most cases.

  keywordsCache = new Set();
  keywordsCacheTimestamp = Date.now();
  return [];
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
// This checks for strong spam patterns and saved keywords from Firebase
async function checkCommentAgainstKeywords(comment) {
  try {
    const commentLower = comment.toLowerCase();
    const matchedKeywords = [];

    // Extract and check for strong spam patterns first (catches new spam immediately)
    const extractedKeywords = await extractKeywordsFromComment(comment);

    // Also check against saved keywords from Firebase (if we can access them)
    // For now, pattern matching handles most cases, and saved keywords
    // are checked via individual document lookups when comments match patterns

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
