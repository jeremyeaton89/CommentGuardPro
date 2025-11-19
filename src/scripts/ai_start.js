// Set to track already analyzed comments
const analyzedComments = new Set();
// Store all analysis results (table rows)
let allAnalysisRows = [];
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
  shouldUseCache,
} from "../lib/store.js";

// Map to store comment text to DOM element mapping
const commentToElementMap = new Map();

// Extract YouTube comments from the page with their DOM elements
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
    if (textElement) {
      const text = textElement.innerText.trim();
      if (text && text.length > 3) {
        // Store mapping of comment text to the thread container
        // Use the thread container so we can remove the entire comment
        // Only update if not already mapped (preserve existing mappings)
        if (!commentToElementMap.has(text)) {
          commentToElementMap.set(text, thread);
        }
        comments.push(text);
      }
    }
  });

  // Remove duplicates and filter out very short comments
  const uniqueComments = [...new Set(comments)].filter(
    (comment) => comment.length > 3
  );

  return uniqueComments;
}

// Get only new comments that haven't been analyzed
function getNewComments(allComments) {
  return allComments.filter((comment) => !analyzedComments.has(comment));
}

// Process cached analysis results
function processCachedAnalysis(cachedData, newComments) {
  if (!cachedData || !cachedData.rows) {
    return false;
  }

  // Match cached comments to new comments
  const cachedRows = cachedData.rows || [];
  const matchedRows = [];

  newComments.forEach((comment) => {
    const matched = cachedRows.find(
      (row) => row.comment.trim() === comment.trim()
    );
    if (matched) {
      matchedRows.push(matched);
      analyzedComments.add(comment);
    }
  });

  if (matchedRows.length > 0) {
    // Add matched rows to our analysis
    allAnalysisRows.push(...matchedRows);
    console.log(
      `Found ${matchedRows.length} cached results for ${newComments.length} new comments`
    );
    return true;
  }

  return false;
}

// Analyze new comments with AI
async function analyzeComments(newComments) {
  if (newComments.length === 0) {
    return;
  }

  if (isAnalyzing) {
    console.log("Analysis already in progress, skipping...");
    return;
  }

  // Check cache first
  const useCache = await shouldUseCache();
  if (useCache) {
    const videoId = extractVideoId(window.location.href);
    if (videoId) {
      const cachedData = await getCachedAnalysis(videoId);
      if (cachedData) {
        const processed = processCachedAnalysis(cachedData, newComments);
        if (processed) {
          // Display cached results
          const spamComments = extractSpamComments(5);
          if (spamComments.length > 0) {
            const spamTable = renderSpamTable(spamComments);
            console.log("\n=== SPAM COMMENTS (Cached, Confidence >= 5) ===");
            console.log(spamTable);
            console.log(`Total spam comments: ${spamComments.length}`);

            // Process spam comments (delete or highlight)
            const processedCount = removeSpamCommentsFromDOM(spamComments);
            const actionText =
              spamAction === "highlight" ? "highlighted" : "removed";
            console.log(
              `\n${
                actionText.charAt(0).toUpperCase() + actionText.slice(1)
              } ${processedCount} spam comment(s) from the page`
            );
          }
          return; // Don't analyze if we have cache
        }
      }
    }
  }

  isAnalyzing = true;
  console.log(`Analyzing ${newComments.length} new comments...`);

  // Store useCache for use in callback
  const cacheEnabled = useCache;
  const currentVideoId = extractVideoId(window.location.href);

  try {
    // Build a prompt for spam analysis
    const commentsText = newComments
      .map((comment, index) => `${index + 1}. ${comment}`)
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

      // Send message to background script to generate text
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
            console.log("AI spam analysis:", response.text);
            displayResults(response.text, newComments);

            // Mark these comments as analyzed
            newComments.forEach((comment) => analyzedComments.add(comment));
            console.log(
              `Marked ${newComments.length} comments as analyzed. Total analyzed: ${analyzedComments.size}`
            );

            // Save to cache
            if (cacheEnabled && currentVideoId) {
              // Save the parsed rows for this batch
              const newRows = parseTableRows(response.text);
              const cacheData = {
                rows: newRows,
                timestamp: Date.now(),
              };
              saveAnalysis(currentVideoId, cacheData).catch((err) => {
                console.error("Failed to save to cache:", err);
              });
            }
          } else {
            console.error(
              "Error generating text:",
              response?.error || "Unknown error"
            );
            // Don't mark comments as analyzed if there was an error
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

// Check for new comments and analyze them
function checkAndAnalyzeComments() {
  if (!isEnabled) {
    return; // Don't analyze if extension is disabled
  }

  const allComments = extractComments();
  const newComments = getNewComments(allComments);

  if (newComments.length > 0) {
    console.log(
      `Found ${newComments.length} new comments (${allComments.length} total, ${analyzedComments.size} already analyzed)`
    );
    analyzeComments(newComments);
  }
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
function parseTableRows(aiResponse) {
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
        rows.push({
          comment: cells[1], // Full comment text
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
  let table = "| # | Full Comment | Spam (YES/NO) | Confidence (1-10) |\n";
  table += "|---|---|---|---|\n";

  // Add all rows with sequential numbering
  allAnalysisRows.forEach((row, index) => {
    const rowNumber = index + 1;
    table += `| ${rowNumber} | ${row.comment} | ${row.spam} | ${row.confidence} |\n`;
  });

  return table;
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
    const commentText = spamRow.comment.trim();

    // Try to find the exact match in our map
    const element = commentToElementMap.get(commentText);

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
        commentToElementMap.delete(commentText);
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
        if (textElement) {
          const threadText = textElement.innerText.trim();
          // Check if the comment text matches (exact or contains)
          if (
            threadText === commentText ||
            threadText.includes(commentText) ||
            commentText.includes(threadText)
          ) {
            if (spamAction === "highlight") {
              // Highlight instead of delete
              if (highlightSpamComment(thread, commentText)) {
                processedCount++;
                found = true;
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
              commentToElementMap.delete(threadText);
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

  let table = "| # | Full Comment | Spam | Confidence |\n";
  table += "|---|---|---|---|\n";

  spamComments.forEach((row, index) => {
    const rowNumber = index + 1;
    table += `| ${rowNumber} | ${row.comment} | ${row.spam} | ${row.confidence} |\n`;
  });

  return table;
}

// Function to display results in console and optionally on the page
function displayResults(aiResponse, comments) {
  // Parse new rows from AI response
  const newRows = parseTableRows(aiResponse);

  // Append new rows to accumulated data
  allAnalysisRows.push(...newRows);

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
