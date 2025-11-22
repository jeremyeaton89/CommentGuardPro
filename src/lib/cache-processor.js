// Process cached analysis results - matches comments to cached data

import { extractKeywordsFromComment } from "./keyword-extractor.js";
import logger from "./logger.js";

// Process cached analysis results - matches ALL on-screen comments to cached data
export async function processCachedAnalysis(cachedData, allOnScreenComments) {
  if (!cachedData || !cachedData.comments) {
    return { matchedRows: [], unmatchedComments: allOnScreenComments };
  }

  const cachedComments = cachedData.comments || [];
  const matchedRows = [];
  const unmatchedComments = [];

  // Helper function to normalize comment text for comparison
  const normalizeComment = (text) => {
    return text
      .trim()
      .replace(/\s+/g, " ") // Replace multiple whitespace with single space
      .replace(/\n+/g, " ") // Replace newlines with space
      .toLowerCase();
  };

  // Match ALL on-screen comments to cached data
  for (const item of allOnScreenComments) {
    const key = `${item.username}:${item.comment}`;
    const normalizedOnScreen = normalizeComment(item.comment);
    const normalizedUsername = item.username.trim().toLowerCase();

    const matched = cachedComments.find((cached) => {
      const normalizedCached = normalizeComment(cached.comment);
      const normalizedCachedUsername = cached.username.trim().toLowerCase();

      return (
        normalizedCachedUsername === normalizedUsername &&
        normalizedCached === normalizedOnScreen
      );
    });

    if (matched && matched.analysis) {
      // Use cached analysis
      const row = {
        username: matched.username,
        comment: matched.comment,
        spam: matched.analysis.spam,
        confidence: matched.analysis.confidence,
        method: matched.method || "ai", // Preserve method from cache (default to "ai" for old data)
      };

      // Include keywords if available (from cached data)
      if (
        matched.keywords &&
        Array.isArray(matched.keywords) &&
        matched.keywords.length > 0
      ) {
        row.keywords = matched.keywords;
      } else {
        // Extract keywords if spam comment doesn't have them yet
        const isSpam = matched.analysis.spam.trim().toUpperCase() === "YES";
        if (isSpam) {
          row.keywords = await extractKeywordsFromComment(matched.comment);
          // Ensure it's always an array
          if (!Array.isArray(row.keywords)) {
            row.keywords = [];
          }
        } else {
          row.keywords = [];
        }
      }

      matchedRows.push(row);
    } else {
      // Not in cache - needs AI analysis
      unmatchedComments.push(item);
      if (cachedComments.length > 0) {
        // Debug: log why it didn't match (only for first few unmatched)
        if (unmatchedComments.length <= 3) {
          logger.debug(
            `🔍 Unmatched comment: "${item.comment.substring(0, 50)}..." by ${
              item.username
            }`
          );
        }
      }
    }
  }

  return { matchedRows, unmatchedComments };
}

