// Main entry point for AI spam detection content script
// Orchestrates comment extraction, caching, AI analysis, and spam filtering

import logger from "../lib/logger.js";

// State management
const analyzedComments = new Set();
let allAnalysisRows = [];
let currentVideoId = null;
let apiKey = null;
let isAnalyzing = false;
let isEnabled = true; // Default to enabled
let spamAction = "delete"; // Default to delete
let commentMonitor = null;

// Import store functions for caching
import {
  extractVideoId,
  getCachedAnalysis,
  saveAnalysis,
  saveKeyword,
  shouldUseCache,
  getLegitimateCoins,
} from "../lib/store.js";

// Import modules
import {
  extractComments,
  commentToElementMap,
} from "../lib/comment-extractor.js";
import { extractKeywordsFromComment } from "../lib/keyword-extractor.js";
import { processCachedAnalysis } from "../lib/cache-processor.js";
import { checkCommentsAgainstKeywords } from "../lib/keyword-checker.js";
import {
  buildSpamAnalysisPrompt,
  parseTableRows,
  addKeywordsToRows,
} from "../lib/ai-analyzer.js";
import { renderCompleteTable, renderSpamTable } from "../lib/table-renderer.js";
import { removeSpamCommentsFromDOM } from "../lib/dom-manipulator.js";
import { createCommentMonitor } from "../lib/comment-monitor.js";

// Extract spam comments with confidence >= 5
function extractSpamComments(confidenceThreshold = 5) {
  return allAnalysisRows.filter((row) => {
    // Check if marked as spam (YES) and confidence meets threshold
    const isSpam = row.spam.trim().toUpperCase() === "YES";
    const confidence = parseInt(row.confidence.trim(), 10);
    return isSpam && !isNaN(confidence) && confidence >= confidenceThreshold;
  });
}

// Apply spam filtering to all analyzed comments (cached + newly analyzed)
function applySpamFiltering() {
  const spamComments = extractSpamComments(5);

  if (spamComments.length > 0) {
    const spamTable = renderSpamTable(spamComments);
    logger.section("SPAM COMMENTS (Confidence >= 5)");
    logger.log(spamTable);
    logger.log(`Total spam comments: ${spamComments.length}`);

    // Process spam comments (delete or highlight)
    const processedCount = removeSpamCommentsFromDOM(spamComments, spamAction);
    const actionText = spamAction === "highlight" ? "highlighted" : "removed";
    logger.info(
      `${
        actionText.charAt(0).toUpperCase() + actionText.slice(1)
      } ${processedCount} spam comment(s) from the page`
    );
  } else {
    logger.section("SPAM COMMENTS (Confidence >= 5)");
    logger.info("No spam comments found with confidence >= 5");
  }

  logger.info(`📊 Total comments analyzed: ${allAnalysisRows.length}`);
}

// Analyze comments with AI - optimized to use cache and only analyze new comments
async function analyzeComments(allComments) {
  if (allComments.length === 0) {
    return;
  }

  if (isAnalyzing) {
    logger.info("Analysis already in progress, skipping...");
    return;
  }

  isAnalyzing = true;
  const useCache = await shouldUseCache();
  const videoId = extractVideoId(window.location.href);
  let commentsToAnalyze = allComments;
  let cachedRows = [];

  // STEP 1: Check keywords FIRST - if comment matches spam keywords, mark as spam immediately
  logger.info("🔍 Checking comments against spam keywords...");
  const { keywordMatches, remainingComments } =
    await checkCommentsAgainstKeywords(allComments);
  const keywordMatchCount = keywordMatches.length;
  const keywordMatchedRows = keywordMatches;

  if (keywordMatches.length > 0) {
    // Add keyword-matched rows to analysis
    allAnalysisRows.push(...keywordMatches);
    // Mark as analyzed
    keywordMatches.forEach((row) => {
      const key = `${row.username}:${row.comment}`;
      analyzedComments.add(key);
    });

    // Save keyword-matched comments to Firebase immediately (persist for this video)
    if (useCache && videoId) {
      const keywordCommentsToSave = keywordMatches.map((row) => ({
        username: row.username,
        comment: row.comment,
        rating: row.rating || 0,
        replyCount: row.replyCount || 0,
        keywords: row.keywords || [],
        method: "keyword", // Identifies this was caught by keyword matching
        analysis: {
          spam: row.spam,
          confidence: row.confidence,
        },
      }));

      const keywordCacheData = {
        comments: keywordCommentsToSave,
        timestamp: Date.now(),
      };

      saveAnalysis(videoId, keywordCacheData).catch((err) => {
        logger.error("Failed to save keyword-matched comments to cache:", err);
      });
    }

    commentsToAnalyze = remainingComments;
  }

  // STEP 2: Check cache for remaining comments (those that didn't match keywords)
  if (useCache && videoId && commentsToAnalyze.length > 0) {
    const cachedData = await getCachedAnalysis(videoId);
    if (cachedData) {
      const { matchedRows, unmatchedComments } = await processCachedAnalysis(
        cachedData,
        commentsToAnalyze // Only check cache for comments that didn't match keywords
      );
      cachedRows = matchedRows;
      commentsToAnalyze = unmatchedComments;

      // Add matched rows to our analysis
      if (matchedRows.length > 0) {
        allAnalysisRows.push(...matchedRows);
        // Mark comments as analyzed
        matchedRows.forEach((row) => {
          const key = `${row.username}:${row.comment}`;
          analyzedComments.add(key);
        });
        logger.success(
          `Found ${matchedRows.length} cached results out of ${commentsToAnalyze.length} remaining comments`
        );
      }

      logger.info(
        `📊 Cache check: ${matchedRows.length} cached, ${unmatchedComments.length} need AI analysis (after keyword check: ${keywordMatchCount} matched keywords)`
      );
    }
  }

  // STEP 3: If all comments matched keywords or cache, skip AI analysis
  if (commentsToAnalyze.length === 0) {
    isAnalyzing = false;
    const totalProcessed = keywordMatchCount + cachedRows.length;
    if (keywordMatchCount > 0 && cachedRows.length > 0) {
      logger.success(
        `All comments processed: ${keywordMatchCount} via keywords, ${cachedRows.length} from cache - no AI analysis needed!`
      );
    } else if (keywordMatchCount > 0) {
      logger.success(
        `All ${keywordMatchCount} comments matched spam keywords - no AI analysis needed!`
      );
    } else {
      logger.success("All comments found in cache - no AI analysis needed!");
    }

    // Extract and save keywords from spam comments (both keyword-matched and cached)
    // This builds up our keyword database for future checks
    const allSpamRows =
      keywordMatchCount > 0 ? [...keywordMatches, ...cachedRows] : cachedRows;
    if (allSpamRows.length > 0) {
      allSpamRows.forEach((row) => {
        const isSpam = row.spam.trim().toUpperCase() === "YES";
        const confidence = parseInt(row.confidence.trim(), 10);

        // Only save keywords from high-confidence spam comments
        if (isSpam && !isNaN(confidence) && confidence >= 5) {
          const keywordsToSave =
            row.keywords && row.keywords.length > 0 ? row.keywords : [];

          // If keywords aren't already extracted, extract them now
          if (keywordsToSave.length === 0) {
            extractKeywordsFromComment(row.comment).then((keywords) => {
              keywords.forEach((phrase) => {
                saveKeyword(phrase).catch((err) => {
                  // Silently fail keyword saving to not spam console
                });
              });
            });
          } else {
            // Keywords already extracted, just save them
            keywordsToSave.forEach((phrase) => {
              saveKeyword(phrase).catch((err) => {
                // Silently fail keyword saving to not spam console
              });
            });
          }
        }
      });
    }

    // Apply spam filtering to all comments (keyword-matched + cached)
    applySpamFiltering();
    return;
  }

  // Store useCache for use in callback
  const cacheEnabled = useCache;
  const currentVideoId = videoId;

  try {
    // Build prompt using the ai-analyzer module
    const prompt = await buildSpamAnalysisPrompt(commentsToAnalyze);

    // Check if extension context is still valid
    try {
      // Verify runtime is available (check might throw if context is invalidated)
      let runtimeAvailable = false;
      try {
        runtimeAvailable = chrome.runtime && chrome.runtime.id;
      } catch (e) {
        logger.warn("Extension context invalidated. Please reload the page.");
        isAnalyzing = false;
        return;
      }

      if (!runtimeAvailable) {
        logger.error("Extension runtime not available");
        isAnalyzing = false;
        return;
      }

      // Estimate prompt tokens (rough estimate: ~4 characters per token)
      const estimatedPromptTokens = Math.ceil(prompt.length / 4);
      logger.cost(
        `💰 Calling AI for ${commentsToAnalyze.length} comments (cost: ${estimatedPromptTokens} prompt tokens)`
      );

      chrome.runtime.sendMessage(
        {
          action: "generateText",
          prompt: prompt,
          apiKey: apiKey,
        },
        async (response) => {
          isAnalyzing = false;

          // Check for runtime errors (extension context invalidated, etc.)
          if (chrome.runtime.lastError) {
            const error = chrome.runtime.lastError.message;
            logger.error("Error sending message:", error);

            // If extension context is invalidated, we can't recover
            if (
              error.includes("Extension context invalidated") ||
              error.includes("message port closed")
            ) {
              logger.warn(
                "Extension context invalidated. Please reload the page."
              );
              // Don't mark comments as analyzed if we couldn't send the message
              return;
            }
            return;
          }

          if (response && response.success) {
            // Log actual token usage if available
            if (response.usage) {
              const { promptTokens, completionTokens, totalTokens } =
                response.usage;
              logger.cost(
                `💰 Token usage: ${totalTokens} total (${promptTokens} prompt + ${completionTokens} completion)`
              );
            }
            logger.log("AI spam analysis:", response.text);

            // Parse rows with original comments for username matching
            const parsedRows = parseTableRows(response.text, commentsToAnalyze);

            // Extract and add keywords to spam comments
            await addKeywordsToRows(parsedRows, commentsToAnalyze);

            // Add parsed rows to allAnalysisRows
            allAnalysisRows.push(...parsedRows);

            // Mark these comments as analyzed and save to cache
            const commentsToSave = [];
            for (const row of parsedRows) {
              // Find the original comment - use normalized matching to find it
              const normalizeComment = (text) => {
                return text
                  .trim()
                  .replace(/\s+/g, " ")
                  .replace(/\n+/g, " ")
                  .toLowerCase();
              };

              const originalComment = commentsToAnalyze.find((c) => {
                const normalizedOriginal = normalizeComment(c.comment);
                const normalizedRow = normalizeComment(row.comment);
                const normalizedOriginalUser = c.username.trim().toLowerCase();
                const normalizedRowUser = row.username.trim().toLowerCase();

                return (
                  normalizedOriginalUser === normalizedRowUser &&
                  normalizedOriginal === normalizedRow
                );
              });

              if (originalComment) {
                // Use the ORIGINAL extracted comment text, not the parsed version
                const key = `${originalComment.username}:${originalComment.comment}`;
                analyzedComments.add(key);

                // Extract keywords if this is a spam comment
                const isSpam = row.spam.trim().toUpperCase() === "YES";
                const keywords = isSpam
                  ? await extractKeywordsFromComment(originalComment.comment)
                  : [];

                const commentData = {
                  username: originalComment.username,
                  comment: originalComment.comment, // Use original text
                  rating: originalComment.rating || 0,
                  replyCount: originalComment.replyCount || 0,
                  method: "ai", // Identifies this was analyzed by AI
                  analysis: {
                    spam: row.spam,
                    confidence: row.confidence,
                  },
                };

                // Add keywords only for spam comments
                if (keywords.length > 0) {
                  commentData.keywords = keywords;
                }

                commentsToSave.push(commentData);
              } else {
                logger.warn(
                  `⚠️ Could not find original comment for: ${
                    row.username
                  }: ${row.comment.substring(0, 50)}`
                );
              }
            }

            logger.success(
              `Analyzed ${commentsToAnalyze.length} new comments. Total analyzed: ${analyzedComments.size}`
            );

            // Extract and save keywords from spam comments
            for (const row of parsedRows) {
              const isSpam = row.spam.trim().toUpperCase() === "YES";
              const confidence = parseInt(row.confidence.trim(), 10);

              // Only save keywords from high-confidence spam comments
              if (isSpam && !isNaN(confidence) && confidence >= 5) {
                const keywords = await extractKeywordsFromComment(row.comment);
                keywords.forEach((phrase) => {
                  saveKeyword(phrase).catch((err) => {
                    // Silently fail keyword saving to not spam console
                  });
                });
              }
            }

            // Save to cache
            if (cacheEnabled && currentVideoId && commentsToSave.length > 0) {
              const cacheData = {
                comments: commentsToSave,
                timestamp: Date.now(),
              };
              saveAnalysis(currentVideoId, cacheData).catch((err) => {
                logger.error("Failed to save to cache:", err);
              });
            }

            // Apply spam filtering to ALL comments (cached + newly analyzed)
            applySpamFiltering();
          } else {
            logger.error(
              "Error generating text:",
              response?.error || "Unknown error"
            );
            // Don't mark comments as analyzed if there was an error
            // But still apply filtering to cached comments
            if (cachedRows.length > 0) {
              applySpamFiltering();
            }
          }
        }
      );
    } catch (error) {
      isAnalyzing = false;
      logger.error("Error sending message to background script:", error);
      // If we can't even send the message, don't mark comments as analyzed
    }
  } catch (error) {
    isAnalyzing = false;
    logger.error("Error analyzing comments:", error);
  }
}

// Check for comments and analyze them (optimized to use cache)
function checkAndAnalyzeComments() {
  if (!isEnabled) {
    return; // Don't analyze if extension is disabled
  }

  const videoId = extractVideoId(window.location.href);

  // If video changed, clear previous analysis data
  if (videoId && videoId !== currentVideoId) {
    allAnalysisRows = [];
    analyzedComments.clear();
    commentToElementMap.clear();
    currentVideoId = videoId;
  } else if (!currentVideoId && videoId) {
    currentVideoId = videoId;
  }

  const allComments = extractComments();

  if (allComments.length === 0) {
    return; // No comments to process
  }

  logger.info(
    `📝 Found ${allComments.length} comments on page (${analyzedComments.size} already in memory)`
  );

  // Pass ALL comments to analyzeComments - it will:
  // 1. Check cache and match all on-screen comments to cached data
  // 2. Only send unmatched comments to AI
  // 3. Apply spam filtering to ALL comments (cached + newly analyzed)
  analyzeComments(allComments);
}

// Handle enable/disable toggle
function setEnabled(enabled) {
  isEnabled = enabled;
  if (enabled) {
    logger.info("Extension enabled - starting monitoring");
    if (commentMonitor) {
      commentMonitor.startMonitoring();
    }
    checkAndAnalyzeComments(); // Check immediately
  } else {
    logger.info("Extension disabled - stopping monitoring");
    if (commentMonitor) {
      commentMonitor.stopMonitoring();
    }
  }
}

// Function to display results in console and optionally on the page
function displayResults(aiResponse, comments) {
  // Note: Parsing and adding to allAnalysisRows is already done in analyzeComments
  // This function just displays the results

  // Re-render complete table with all rows
  const completeTable = renderCompleteTable(allAnalysisRows);

  logger.section("SPAM ANALYSIS RESULTS");
  logger.log(completeTable);
  logger.log(`Total comments analyzed: ${allAnalysisRows.length}`);

  // Extract and display spam comments with confidence >= 5
  const spamComments = extractSpamComments(5);
  if (spamComments.length > 0) {
    const spamTable = renderSpamTable(spamComments);
    logger.section("SPAM COMMENTS (Confidence >= 5)");
    logger.log(spamTable);
    logger.log(`Total spam comments: ${spamComments.length}`);

    // Remove or highlight spam comments from the DOM
    const processedCount = removeSpamCommentsFromDOM(spamComments, spamAction);
    const actionText = spamAction === "highlight" ? "highlighted" : "removed";
    logger.info(
      `${
        actionText.charAt(0).toUpperCase() + actionText.slice(1)
      } ${processedCount} spam comment(s) from the page`
    );
  } else {
    logger.section("SPAM COMMENTS (Confidence >= 5)");
    logger.info("No spam comments found with confidence >= 5");
  }

  logger.log("==============================");

  // You can also inject the results into the page if desired
  // For now, just logging to console
}

// Main function - sets up listeners and initial check
async function main() {
  logger.info("AI script starting...");
  try {
    // Get settings from Chrome storage
    const result = await chrome.storage.local.get([
      "openaiApiKey",
      "extensionEnabled",
      "spamAction",
    ]);
    apiKey = result.openaiApiKey;
    isEnabled = result.extensionEnabled !== false; // Default to true
    spamAction = result.spamAction || "delete"; // Default to delete

    if (!apiKey) {
      logger.error(
        "OpenAI API key not found. Please click the extension icon and set your API key in the popup."
      );
      return;
    }

    // Trim whitespace
    apiKey = apiKey.trim();

    // Fetch/cache legitimate coins list early (in background, don't block)
    logger.info("Pre-loading legitimate coins list...");
    getLegitimateCoins()
      .then((coins) => {
        if (coins && coins.length > 0) {
          logger.success(`Pre-loaded ${coins.length} legitimate coins`);
        } else {
          logger.warn("No coins were pre-loaded, will fetch when needed");
        }
      })
      .catch((error) => {
        logger.error("Error pre-loading coins:", error);
      });

    // Create comment monitor
    commentMonitor = createCommentMonitor(checkAndAnalyzeComments);

    // Listen for messages from popup to enable/disable or change spam action
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === "toggleExtension") {
        setEnabled(request.enabled);
        sendResponse({ success: true });
      } else if (request.action === "spamActionChanged") {
        spamAction = request.spamAction || "delete";
        logger.info(`Spam action changed to: ${spamAction}`);
        sendResponse({ success: true });
      }
      return true;
    });

    // Start monitoring if enabled
    if (isEnabled) {
      commentMonitor.startMonitoring();
      // Initial check for comments
      checkAndAnalyzeComments();
    } else {
      logger.info("Extension is disabled");
    }
  } catch (error) {
    logger.error("Error in content script:", error);
  }
}

// Export the main function instead of running it immediately
export { main, displayResults };
