// Set to track already analyzed comments
const analyzedComments = new Set();
// Store all analysis results (table rows)
let allAnalysisRows = [];
// Track current video ID to clear data when video changes
let currentVideoId = null;
let apiKey = null;
let isAnalyzing = false;
let isEnabled = true; // Default to enabled
let spamAction = "delete"; // Default to delete
let observer = null;
let scrollTimeout = null;

// Import store functions for caching
import {
  extractVideoId,
  getCachedAnalysis,
  saveAnalysis,
  saveKeyword,
  shouldUseCache,
} from "../lib/store.js";

// Map to store comment text to DOM element mapping
const commentToElementMap = new Map();

// Extract YouTube comments from the page with their DOM elements and usernames
function extractComments() {
  const comments = [];
  // Don't clear the map - we want to preserve mappings for all comments

  // Find all comment thread containers
  const commentThreads = document.querySelectorAll(
    ".ytd-comment-thread-renderer"
  );

  commentThreads.forEach((thread) => {
    // Get the comment text from the thread
    const textElement = thread.querySelector("yt-attributed-string span");
    // Get the username - try multiple selectors
    const authorElement = thread.querySelector(
      "#author-text, ytd-comment-renderer #author-text, #author-text span"
    );
    const username = authorElement ? authorElement.innerText.trim() : "Unknown";

    // Get likes/ratings - try multiple selectors for like button
    const likeButton = thread.querySelector(
      "#like-button, ytd-comment-action-buttons-renderer #like-button, ytd-toggle-button-renderer[aria-label*='like']"
    );
    let rating = 0;
    if (likeButton) {
      // Try to get the aria-label which often contains the count
      const ariaLabel = likeButton.getAttribute("aria-label");
      if (ariaLabel) {
        // Extract number from aria-label like "1,234 likes" or "1.2K likes"
        const match = ariaLabel.match(/([\d,\.]+)\s*(?:like|likes)/i);
        if (match) {
          const numStr = match[1].replace(/,/g, "");
          if (numStr.includes("K")) {
            rating = Math.round(parseFloat(numStr) * 1000);
          } else if (numStr.includes("M")) {
            rating = Math.round(parseFloat(numStr) * 1000000);
          } else {
            rating = parseInt(numStr, 10) || 0;
          }
        }
      }
      // Fallback: try to get text content directly
      if (rating === 0) {
        const likeText = likeButton.textContent || likeButton.innerText;
        if (likeText) {
          const numMatch = likeText.match(/([\d,\.]+)/);
          if (numMatch) {
            const numStr = numMatch[1].replace(/,/g, "");
            rating = parseInt(numStr, 10) || 0;
          }
        }
      }
    }

    // Get reply count
    const replyButton = thread.querySelector(
      "#reply-button, ytd-button-renderer[aria-label*='reply'], button[aria-label*='reply']"
    );
    let replyCount = 0;
    if (replyButton) {
      const replyText = replyButton.textContent || replyButton.innerText || "";
      // Extract number from text like "Reply" (0), "5 replies", "1.2K replies"
      const replyMatch = replyText.match(/([\d,\.]+)\s*(?:reply|replies)/i);
      if (replyMatch) {
        const numStr = replyMatch[1].replace(/,/g, "");
        if (numStr.includes("K")) {
          replyCount = Math.round(parseFloat(numStr) * 1000);
        } else if (numStr.includes("M")) {
          replyCount = Math.round(parseFloat(numStr) * 1000000);
        } else {
          replyCount = parseInt(numStr, 10) || 0;
        }
      }
    }

    if (textElement) {
      const text = textElement.innerText.trim();
      if (text && text.length > 3) {
        // Create unique key from username + comment for mapping
        const commentKey = `${username}:${text}`;

        // Store mapping of comment key to the thread container
        // Only update if not already mapped (preserve existing mappings)
        if (!commentToElementMap.has(commentKey)) {
          commentToElementMap.set(commentKey, thread);
        }

        comments.push({
          username: username,
          comment: text,
          rating: rating,
          replyCount: replyCount,
        });
      }
    }
  });

  // Remove duplicates based on username + comment combination
  const uniqueComments = [];
  const seen = new Set();
  comments.forEach((item) => {
    const key = `${item.username}:${item.comment}`;
    if (!seen.has(key) && item.comment.length > 3) {
      seen.add(key);
      uniqueComments.push(item);
    }
  });

  return uniqueComments;
}

// Get only new comments that haven't been analyzed
function getNewComments(allComments) {
  return allComments.filter((item) => {
    const key = `${item.username}:${item.comment}`;
    return !analyzedComments.has(key);
  });
}

// Process cached analysis results - matches ALL on-screen comments to cached data
function processCachedAnalysis(cachedData, allOnScreenComments) {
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
  allOnScreenComments.forEach((item) => {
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
      matchedRows.push({
        username: matched.username,
        comment: matched.comment,
        spam: matched.analysis.spam,
        confidence: matched.analysis.confidence,
      });
      analyzedComments.add(key);
    } else {
      // Not in cache - needs AI analysis
      unmatchedComments.push(item);
      if (cachedComments.length > 0) {
        // Debug: log why it didn't match (only for first few unmatched)
        if (unmatchedComments.length <= 3) {
          console.log(
            `🔍 Unmatched comment: "${item.comment.substring(0, 50)}..." by ${
              item.username
            }`
          );
        }
      }
    }
  });

  if (matchedRows.length > 0) {
    // Add matched rows to our analysis
    allAnalysisRows.push(...matchedRows);
    console.log(
      `✅ Found ${matchedRows.length} cached results out of ${allOnScreenComments.length} total comments`
    );
  }

  return { matchedRows, unmatchedComments };
}

// Analyze comments with AI - optimized to use cache and only analyze new comments
async function analyzeComments(allComments) {
  if (allComments.length === 0) {
    return;
  }

  if (isAnalyzing) {
    console.log("Analysis already in progress, skipping...");
    return;
  }

  isAnalyzing = true;
  const useCache = await shouldUseCache();
  const videoId = extractVideoId(window.location.href);
  let commentsToAnalyze = allComments;
  let cachedRows = [];

  // Check cache first - match ALL comments on screen to cached data
  if (useCache && videoId) {
    const cachedData = await getCachedAnalysis(videoId);
    if (cachedData) {
      const { matchedRows, unmatchedComments } = processCachedAnalysis(
        cachedData,
        allComments
      );
      cachedRows = matchedRows;
      commentsToAnalyze = unmatchedComments;

      console.log(
        `📊 Cache check: ${matchedRows.length} cached, ${unmatchedComments.length} need AI analysis`
      );
    }
  }

  // If all comments are cached, extract keywords from cached spam comments and apply filtering
  if (commentsToAnalyze.length === 0) {
    isAnalyzing = false;
    console.log("✅ All comments found in cache - no AI analysis needed!");

    // Extract and save keywords from cached spam comments
    if (cachedRows.length > 0) {
      cachedRows.forEach((row) => {
        const isSpam = row.spam.trim().toUpperCase() === "YES";
        const confidence = parseInt(row.confidence.trim(), 10);

        // Only save keywords from high-confidence spam comments
        if (isSpam && !isNaN(confidence) && confidence >= 5) {
          extractKeywordsFromComment(row.comment).forEach((phrase) => {
            saveKeyword(phrase).catch((err) => {
              // Silently fail keyword saving to not spam console
            });
          });
        }
      });
    }

    // Apply spam filtering to all cached comments
    applySpamFiltering();
    return;
  }

  // Store useCache for use in callback
  const cacheEnabled = useCache;
  const currentVideoId = videoId;

  try {
    // Build a prompt for spam analysis (only for comments that need AI analysis)
    const commentsText = commentsToAnalyze
      .map((item, index) => `${index + 1}. [${item.username}]: ${item.comment}`)
      .join("\n");

    const prompt = `Analyze the following YouTube comments and determine which ones are likely spam. For each comment, provide:
1. The full comment text
2. Whether it's spam: YES or NO
3. Confidence level: a number between 1-10 (1 = least confident, 10 = most confident)

CRITICAL: Pay special attention to OBSCURE or UNKNOWN cryptocurrency promotions. These are almost always spam.

Spam indicators include:
- Promotional content about obscure/unknown cryptocurrencies (especially if not Bitcoin, Ethereum, or other major established coins)
- Mentions of unknown crypto coins with promotional language (e.g., "Kuardun", "will go 100x", "moonshoot", "ICO", "partnerships")
- Claims about partnerships with major companies (Walmart, Amazon, etc.) for obscure crypto projects - these are almost always fake
- Get-rich-quick language ("100x", "moonshoot", "get in before it's too late", "whales are buying")
- ICO (Initial Coin Offering) mentions for unknown projects
- Price predictions for obscure coins
- Generic/promotional language
- Links to external sites
- Repetitive patterns
- Overly promotional tone
- Suspicious account behavior patterns

IMPORTANT: If a comment mentions an obscure/unknown cryptocurrency name with any promotional language, price predictions, partnership claims, or investment advice, mark it as SPAM with high confidence (7-10). Even if the comment seems well-written, obscure crypto promotions are spam.

Comments to analyze:
${commentsText}

Please format your response as a numbered table with columns: # | Full Comment | Spam (YES/NO) | Confidence (1-10)
Use markdown table format. Number each row starting from 1.`;

    // Check if extension context is still valid
    try {
      // Verify runtime is available (check might throw if context is invalidated)
      let runtimeAvailable = false;
      try {
        runtimeAvailable = chrome.runtime && chrome.runtime.id;
      } catch (e) {
        console.warn("Extension context invalidated. Please reload the page.");
        isAnalyzing = false;
        return;
      }

      if (!runtimeAvailable) {
        console.error("Extension runtime not available");
        isAnalyzing = false;
        return;
      }

      // Estimate prompt tokens (rough estimate: ~4 characters per token)
      const estimatedPromptTokens = Math.ceil(prompt.length / 4);
      console.log(
        `%c💰 Calling AI for ${commentsToAnalyze.length} comments (cost: ${estimatedPromptTokens} prompt tokens)`,
        "color: #dc3545; font-weight: bold;"
      );

      chrome.runtime.sendMessage(
        {
          action: "generateText",
          prompt: prompt,
          apiKey: apiKey,
        },
        (response) => {
          isAnalyzing = false;

          // Check for runtime errors (extension context invalidated, etc.)
          if (chrome.runtime.lastError) {
            const error = chrome.runtime.lastError.message;
            console.error("Error sending message:", error);

            // If extension context is invalidated, we can't recover
            if (
              error.includes("Extension context invalidated") ||
              error.includes("message port closed")
            ) {
              console.warn(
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
              console.log(
                `%c💰 Token usage: ${totalTokens} total (${promptTokens} prompt + ${completionTokens} completion)`,
                "color: #dc3545; font-weight: bold;"
              );
            }
            console.log("AI spam analysis:", response.text);

            // Parse rows with original comments for username matching
            const parsedRows = parseTableRows(response.text, commentsToAnalyze);

            // Add parsed rows to allAnalysisRows
            allAnalysisRows.push(...parsedRows);

            // Mark these comments as analyzed and save to cache
            const commentsToSave = [];
            parsedRows.forEach((row) => {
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

                commentsToSave.push({
                  username: originalComment.username,
                  comment: originalComment.comment, // Use original text
                  rating: originalComment.rating || 0,
                  replyCount: originalComment.replyCount || 0,
                  analysis: {
                    spam: row.spam,
                    confidence: row.confidence,
                  },
                });
              } else {
                console.warn(
                  `⚠️ Could not find original comment for: ${
                    row.username
                  }: ${row.comment.substring(0, 50)}`
                );
              }
            });

            console.log(
              `✅ Analyzed ${commentsToAnalyze.length} new comments. Total analyzed: ${analyzedComments.size}`
            );

            // Extract and save keywords from spam comments
            parsedRows.forEach((row) => {
              const isSpam = row.spam.trim().toUpperCase() === "YES";
              const confidence = parseInt(row.confidence.trim(), 10);

              // Only save keywords from high-confidence spam comments
              if (isSpam && !isNaN(confidence) && confidence >= 5) {
                extractKeywordsFromComment(row.comment).forEach((phrase) => {
                  saveKeyword(phrase).catch((err) => {
                    // Silently fail keyword saving to not spam console
                  });
                });
              }
            });

            // Save to cache
            if (cacheEnabled && currentVideoId && commentsToSave.length > 0) {
              const cacheData = {
                comments: commentsToSave,
                timestamp: Date.now(),
              };
              saveAnalysis(currentVideoId, cacheData).catch((err) => {
                console.error("Failed to save to cache:", err);
              });
            }

            // Apply spam filtering to ALL comments (cached + newly analyzed)
            applySpamFiltering();
          } else {
            console.error(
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
      console.error("Error sending message to background script:", error);
      // If we can't even send the message, don't mark comments as analyzed
    }
  } catch (error) {
    isAnalyzing = false;
    console.error("Error analyzing comments:", error);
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

  console.log(
    `📝 Found ${allComments.length} comments on page (${analyzedComments.size} already in memory)`
  );

  // Pass ALL comments to analyzeComments - it will:
  // 1. Check cache and match all on-screen comments to cached data
  // 2. Only send unmatched comments to AI
  // 3. Apply spam filtering to ALL comments (cached + newly analyzed)
  analyzeComments(allComments);
}

// Scroll handler function (needed for proper removal)
let scrollHandler = null;

// Stop all monitoring
function stopMonitoring() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  if (scrollTimeout) {
    clearTimeout(scrollTimeout);
    scrollTimeout = null;
  }
  if (scrollHandler) {
    window.removeEventListener("scroll", scrollHandler);
    scrollHandler = null;
  }
}

// Start monitoring for new comments
function startMonitoring() {
  // Don't start if already monitoring
  if (observer || scrollHandler) {
    return;
  }

  // Use MutationObserver to watch for new comments being added
  observer = new MutationObserver(() => {
    checkAndAnalyzeComments();
  });

  // Observe changes to the comments section
  const commentsSection = document.querySelector("#comments");
  if (commentsSection) {
    observer.observe(commentsSection, {
      childList: true,
      subtree: true,
    });
    console.log("Watching for new comments via MutationObserver...");
  }

  // Also listen for scroll events as a backup
  scrollHandler = () => {
    if (scrollTimeout) {
      clearTimeout(scrollTimeout);
    }
    scrollTimeout = setTimeout(() => {
      checkAndAnalyzeComments();
    }, 500); // Debounce scroll events
  };
  window.addEventListener("scroll", scrollHandler);

  console.log("Scroll listener active...");
}

// Handle enable/disable toggle
function setEnabled(enabled) {
  isEnabled = enabled;
  if (enabled) {
    console.log("Extension enabled - starting monitoring");
    startMonitoring();
    checkAndAnalyzeComments(); // Check immediately
  } else {
    console.log("Extension disabled - stopping monitoring");
    stopMonitoring();
  }
}

// Main function - sets up listeners and initial check
async function main() {
  console.log("AI script starting...");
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
      console.error(
        "OpenAI API key not found. Please click the extension icon and set your API key in the popup."
      );
      return;
    }

    // Trim whitespace
    apiKey = apiKey.trim();

    // Listen for messages from popup to enable/disable or change spam action
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === "toggleExtension") {
        setEnabled(request.enabled);
        sendResponse({ success: true });
      } else if (request.action === "spamActionChanged") {
        spamAction = request.spamAction || "delete";
        console.log(`Spam action changed to: ${spamAction}`);
        sendResponse({ success: true });
      }
      return true;
    });

    // Start monitoring if enabled
    if (isEnabled) {
      startMonitoring();
      // Initial check for comments
      checkAndAnalyzeComments();
    } else {
      console.log("Extension is disabled");
    }
  } catch (error) {
    console.error("Error in content script:", error);
  }
}

// Parse markdown table rows from AI response
// Note: AI response includes [username]: comment format, we need to extract both
function parseTableRows(aiResponse, originalComments) {
  const rows = [];
  const lines = aiResponse.split("\n");
  let foundHeader = false;

  // Find the table rows (lines that start with | and contain data)
  for (const line of lines) {
    const trimmed = line.trim();

    // Detect header row
    if (trimmed.includes("Full Comment") && trimmed.includes("Spam")) {
      foundHeader = true;
      continue;
    }

    // Skip separator row
    if (trimmed.startsWith("|---")) {
      continue;
    }

    // Parse data rows (skip header)
    if (foundHeader && trimmed.startsWith("|") && trimmed.length > 3) {
      // Extract cells by splitting on |
      const cells = trimmed
        .split("|")
        .map((cell) => cell.trim())
        .filter((cell) => cell.length > 0);

      // Should have 4 columns: #, Full Comment, Spam, Confidence
      if (cells.length >= 4) {
        const commentText = cells[1]; // May include [username]: comment
        // Extract username and comment from the text
        let username = "Unknown";
        let comment = commentText;

        // Try to match with original comments to get username
        const match = originalComments.find(
          (item) =>
            commentText.includes(item.comment) || item.comment === commentText
        );
        if (match) {
          username = match.username;
          comment = match.comment;
        } else if (commentText.includes("]: ")) {
          // Extract from [username]: comment format
          const match2 = commentText.match(/\[([^\]]+)\]:\s*(.+)/);
          if (match2) {
            username = match2[1];
            comment = match2[2];
          }
        }

        rows.push({
          username: username,
          comment: comment,
          spam: cells[2], // YES/NO
          confidence: cells[3], // Confidence level
        });
      }
    }
  }

  return rows;
}

// Render complete table with all accumulated rows
function renderCompleteTable() {
  if (allAnalysisRows.length === 0) {
    return "";
  }

  // Build markdown table
  let table =
    "| # | Username | Comment | Spam (YES/NO) | Confidence (1-10) |\n";
  table += "|---|---|---|---|---|\n";

  // Add all rows with sequential numbering
  allAnalysisRows.forEach((row, index) => {
    const rowNumber = index + 1;
    const username = row.username || "Unknown";
    table += `| ${rowNumber} | ${username} | ${row.comment} | ${row.spam} | ${row.confidence} |\n`;
  });

  return table;
}

// Extract keywords/phrases from a spam comment
function extractKeywordsFromComment(comment) {
  const keywords = [];
  const text = comment.toLowerCase().trim();

  // Common spam phrases/patterns
  const spamPatterns = [
    /\b\d+x\b/g, // "100x", "50x", etc.
    /\bmoonshoot\b/gi,
    /\bico\b/gi,
    /\binitial coin offering\b/gi,
    /\bget in before\b/gi,
    /\bwhales are buying\b/gi,
    /\bpartnership with\b/gi,
    /\bwill go\s+\d+/gi, // "will go 100x", "will go 10x"
    /\bprice prediction\b/gi,
    /\bcheck out\b/gi,
    /\bclick here\b/gi,
    /\bvisit\s+\w+\.\w+/gi, // URLs
    /\bhttp[s]?:\/\/\S+/gi, // URLs
  ];

  // Extract matches
  spamPatterns.forEach((pattern) => {
    const matches = text.match(pattern);
    if (matches) {
      matches.forEach((match) => {
        const keyword = match.trim();
        if (keyword.length >= 2 && keyword.length <= 50) {
          keywords.push(keyword);
        }
      });
    }
  });

  // Extract potential crypto coin names (capitalized words or acronyms)
  const cryptoMatches = text.match(/\b[A-Z]{2,10}\b/g);
  if (cryptoMatches) {
    cryptoMatches.forEach((match) => {
      // Skip common words that are all caps
      const commonWords = ["THE", "AND", "FOR", "ARE", "YOU", "BUT", "NOT"];
      if (!commonWords.includes(match.toUpperCase()) && match.length >= 2) {
        keywords.push(match.toLowerCase());
      }
    });
  }

  // Extract phrases with numbers (like "100x return")
  const numberPhrases = text.match(/\d+\s*\w+/g);
  if (numberPhrases) {
    numberPhrases.forEach((phrase) => {
      if (phrase.length >= 3 && phrase.length <= 30) {
        keywords.push(phrase.trim());
      }
    });
  }

  // Remove duplicates and return
  return [...new Set(keywords)];
}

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
    console.log("\n=== SPAM COMMENTS (Confidence >= 5) ===");
    console.log(spamTable);
    console.log(`Total spam comments: ${spamComments.length}`);

    // Process spam comments (delete or highlight)
    const processedCount = removeSpamCommentsFromDOM(spamComments);
    const actionText = spamAction === "highlight" ? "highlighted" : "removed";
    console.log(
      `\n${
        actionText.charAt(0).toUpperCase() + actionText.slice(1)
      } ${processedCount} spam comment(s) from the page`
    );
  } else {
    console.log("\n=== SPAM COMMENTS (Confidence >= 5) ===");
    console.log("No spam comments found with confidence >= 5");
  }

  console.log(`\n📊 Total comments analyzed: ${allAnalysisRows.length}`);
}

// Highlight spam comment by replacing with red text div
function highlightSpamComment(element, commentText) {
  if (!element || !element.parentNode) {
    return false;
  }

  // Create a replacement div with red text
  const highlightDiv = document.createElement("div");
  highlightDiv.style.color = "#dc3545"; // Red color
  highlightDiv.style.fontSize = "14px";
  highlightDiv.style.lineHeight = "1.4";
  highlightDiv.style.padding = "8px";
  highlightDiv.style.minHeight = "20px"; // Minimum height to render text
  highlightDiv.textContent = commentText;

  // Replace the comment thread with the highlight div
  element.parentNode.replaceChild(highlightDiv, element);

  // Remove from map since it's been replaced
  commentToElementMap.delete(commentText);

  return true;
}

// Remove or highlight spam comments from the DOM based on spamAction setting
function removeSpamCommentsFromDOM(spamComments) {
  let processedCount = 0;

  spamComments.forEach((spamRow) => {
    const username = spamRow.username || "Unknown";
    const commentText = spamRow.comment.trim();
    const commentKey = `${username}:${commentText}`;

    // Try to find the exact match in our map
    const element = commentToElementMap.get(commentKey);

    if (element && element.parentNode) {
      if (spamAction === "highlight") {
        // Highlight instead of delete
        if (highlightSpamComment(element, commentText)) {
          processedCount++;
          console.log(
            `Highlighted spam comment: "${commentText.substring(0, 50)}..."`
          );
        }
      } else {
        // Remove the entire comment thread from the DOM
        element.remove();
        // Remove from map to avoid trying to remove again
        commentToElementMap.delete(commentKey);
        processedCount++;
        console.log(
          `Removed spam comment: "${commentText.substring(0, 50)}..."`
        );
      }
    } else {
      // Fallback: try to find by partial text match
      const commentThreads = document.querySelectorAll(
        ".ytd-comment-thread-renderer"
      );
      let found = false;
      commentThreads.forEach((thread) => {
        if (found) return; // Already found and processed
        const textElement = thread.querySelector("yt-attributed-string span");
        const authorElement = thread.querySelector(
          "#author-text, ytd-comment-renderer #author-text, #author-text span"
        );
        const threadUsername = authorElement
          ? authorElement.innerText.trim()
          : "Unknown";

        if (textElement) {
          const threadText = textElement.innerText.trim();
          // Check if the comment text matches (exact or contains) and username matches
          if (
            (threadText === commentText ||
              threadText.includes(commentText) ||
              commentText.includes(threadText)) &&
            (threadUsername === username || username === "Unknown")
          ) {
            if (spamAction === "highlight") {
              // Highlight instead of delete
              if (highlightSpamComment(thread, commentText)) {
                processedCount++;
                found = true;
                const threadKey = `${threadUsername}:${threadText}`;
                commentToElementMap.delete(threadKey);
                console.log(
                  `Highlighted spam comment (fallback): "${commentText.substring(
                    0,
                    50
                  )}..."`
                );
              }
            } else {
              thread.remove();
              // Remove from map to avoid trying to remove again
              const threadKey = `${threadUsername}:${threadText}`;
              commentToElementMap.delete(threadKey);
              processedCount++;
              found = true;
              console.log(
                `Removed spam comment (fallback): "${commentText.substring(
                  0,
                  50
                )}..."`
              );
            }
          }
        }
      });
    }
  });

  return processedCount;
}

// Render spam comments table
function renderSpamTable(spamComments) {
  if (spamComments.length === 0) {
    return "";
  }

  let table = "| # | Username | Comment | Spam | Confidence |\n";
  table += "|---|---|---|---|---|\n";

  spamComments.forEach((row, index) => {
    const rowNumber = index + 1;
    const username = row.username || "Unknown";
    table += `| ${rowNumber} | ${username} | ${row.comment} | ${row.spam} | ${row.confidence} |\n`;
  });

  return table;
}

// Function to display results in console and optionally on the page
function displayResults(aiResponse, comments) {
  // Note: Parsing and adding to allAnalysisRows is already done in analyzeComments
  // This function just displays the results

  // Re-render complete table with all rows
  const completeTable = renderCompleteTable();

  console.log("=== SPAM ANALYSIS RESULTS ===");
  console.log(completeTable);
  console.log(`\nTotal comments analyzed: ${allAnalysisRows.length}`);

  // Extract and display spam comments with confidence >= 5
  const spamComments = extractSpamComments(5);
  if (spamComments.length > 0) {
    const spamTable = renderSpamTable(spamComments);
    console.log("\n=== SPAM COMMENTS (Confidence >= 5) ===");
    console.log(spamTable);
    console.log(`Total spam comments: ${spamComments.length}`);

    // Remove or highlight spam comments from the DOM
    const processedCount = removeSpamCommentsFromDOM(spamComments);
    const actionText = spamAction === "highlight" ? "highlighted" : "removed";
    console.log(
      `\n${
        actionText.charAt(0).toUpperCase() + actionText.slice(1)
      } ${processedCount} spam comment(s) from the page`
    );
  } else {
    console.log("\n=== SPAM COMMENTS (Confidence >= 5) ===");
    console.log("No spam comments found with confidence >= 5");
  }

  console.log("==============================");

  // You can also inject the results into the page if desired
  // For now, just logging to console
}

// Export the main function instead of running it immediately
export { main, displayResults };
