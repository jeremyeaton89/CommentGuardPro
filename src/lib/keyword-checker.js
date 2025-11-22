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

// Fetch all keywords from Firebase
async function fetchKeywordsFromFirebase() {
  try {
    // Use Firestore REST API to list all documents in keywords collection
    // Note: Firestore REST API doesn't have a direct "list all" endpoint
    // We'll need to fetch them individually or use a different approach
    // For now, we'll use a workaround: check common patterns
    
    // Actually, Firestore REST API requires knowing document IDs to fetch them
    // We'd need to maintain a list of keywords or use a different approach
    // For MVP, let's extract keywords from comments and check against them in real-time
    
    // TODO: Implement proper keyword fetching when we have a keywords list endpoint
    // For now, return empty array - we'll extract keywords on the fly
    return [];
  } catch (error) {
    logger.error("Error fetching keywords from Firebase:", error);
    return [];
  }
}

// Check if a comment contains known spam keywords
// This checks keywords that were extracted from previously analyzed spam comments
async function checkCommentAgainstKeywords(comment) {
  try {
    // Extract keywords from the comment
    const extractedKeywords = await extractKeywordsFromComment(comment);
    
    if (extractedKeywords.length === 0) {
      return { isSpam: false, matchedKeywords: [] };
    }
    
    // Check if any extracted keywords match known spam patterns
    // Strong spam indicators:
    // 1. URLs (almost always spam)
    // 2. Coin names with numbers (like GROK1234)
    // 3. Email addresses
    // 4. Phone numbers
    // 5. "click here" phrase
    
    const strongSpamIndicators = [
      /^https?:\/\//i,  // URLs
      /[\w.-]+@[\w.-]+\.\w+/i,  // Email addresses
      /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/,  // Phone numbers
      /whatsapp|wa\.me/i,  // WhatsApp links
      /click\s+here/i,  // Click here phrase
    ];
    
    const text = comment.toLowerCase();
    let matchedKeywords = [];
    let isSpam = false;
    
    // Check for strong spam indicators
    for (const keyword of extractedKeywords) {
      const keywordLower = keyword.toLowerCase();
      
      // Check if keyword matches strong spam patterns
      for (const pattern of strongSpamIndicators) {
        if (pattern.test(keyword)) {
          isSpam = true;
          matchedKeywords.push(keyword);
          break;
        }
      }
      
      // Check for coin names with numbers (strong spam indicator)
      if (!isSpam && /[0-9]/.test(keyword) && /^[a-z][a-z0-9]{2,20}$/i.test(keyword)) {
        // This looks like a spam coin name (e.g., GROK1234)
        isSpam = true;
        matchedKeywords.push(keyword);
      }
    }
    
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

