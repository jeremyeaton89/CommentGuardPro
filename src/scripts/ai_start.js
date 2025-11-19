// Set to track already analyzed comments
const analyzedComments = new Set();
let apiKey = null;
let isAnalyzing = false;

// Extract YouTube comments from the page
function extractComments() {
  const comments = [];
  document
    .querySelectorAll(".ytd-comment-thread-renderer yt-attributed-string span")
    .forEach((element) => {
      let text = element.innerText;
      if (text && text.trim()) {
        comments.push(text.trim());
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

// Analyze new comments with AI
async function analyzeComments(newComments) {
  if (newComments.length === 0) {
    return;
  }

  if (isAnalyzing) {
    console.log("Analysis already in progress, skipping...");
    return;
  }

  isAnalyzing = true;
  console.log(`Analyzing ${newComments.length} new comments...`);

  try {
    // Build a prompt for spam analysis
    const commentsText = newComments
      .map((comment, index) => `${index + 1}. ${comment}`)
      .join("\n");

    const prompt = `Analyze the following YouTube comments and determine which ones are likely spam. For each comment, provide:
1. A snippet of the comment (up to 20 characters)
2. Whether it's spam: YES or NO
3. Confidence level: a number between 1-10 (1 = least confident, 10 = most confident)

Consider spam indicators like:
- Promotional content (crypto, get-rich-quick schemes, etc.)
- Generic/promotional language
- Links to external sites
- Repetitive patterns
- Overly promotional tone
- Suspicious account behavior patterns

Comments to analyze:
${commentsText}

Please format your response as a table with columns: Comment Snippet | Spam (YES/NO) | Confidence (1-10)
Use markdown table format.`;

    // Send message to background script to generate text
    chrome.runtime.sendMessage(
      {
        action: "generateText",
        prompt: prompt,
        apiKey: apiKey,
      },
      (response) => {
        isAnalyzing = false;

        if (chrome.runtime.lastError) {
          console.error("Error sending message:", chrome.runtime.lastError);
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
        } else {
          console.error(
            "Error generating text:",
            response?.error || "Unknown error"
          );
        }
      }
    );
  } catch (error) {
    isAnalyzing = false;
    console.error("Error analyzing comments:", error);
  }
}

// Check for new comments and analyze them
function checkAndAnalyzeComments() {
  const allComments = extractComments();
  const newComments = getNewComments(allComments);

  if (newComments.length > 0) {
    console.log(
      `Found ${newComments.length} new comments (${allComments.length} total, ${analyzedComments.size} already analyzed)`
    );
    analyzeComments(newComments);
  }
}

// Main function - sets up listeners and initial check
async function main() {
  console.log("AI script starting...");
  try {
    // Get API key from Chrome storage
    const result = await chrome.storage.local.get(["openaiApiKey"]);
    apiKey = result.openaiApiKey;

    if (!apiKey) {
      console.error(
        "OpenAI API key not found. Please click the extension icon and set your API key in the popup."
      );
      return;
    }

    // Trim whitespace
    apiKey = apiKey.trim();

    // Initial check for comments
    checkAndAnalyzeComments();

    // Use MutationObserver to watch for new comments being added
    const observer = new MutationObserver(() => {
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
    let scrollTimeout;
    window.addEventListener("scroll", () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        checkAndAnalyzeComments();
      }, 500); // Debounce scroll events
    });

    console.log("Scroll listener active...");
  } catch (error) {
    console.error("Error in content script:", error);
  }
}

// Function to display results in console and optionally on the page
function displayResults(aiResponse, comments) {
  console.log("=== SPAM ANALYSIS RESULTS ===");
  console.log(aiResponse);
  console.log("==============================");

  // You can also inject the results into the page if desired
  // For now, just logging to console
}

// Export the main function instead of running it immediately
export { main, displayResults };
