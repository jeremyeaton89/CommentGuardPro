async function main() {
  console.log("AI script starting... XXX");
  try {
    // Get API key from Chrome storage
    const result = await chrome.storage.local.get(["openaiApiKey"]);
    let apiKey = result.openaiApiKey;

    if (!apiKey) {
      console.error(
        "OpenAI API key not found. Please click the extension icon and set your API key in the popup."
      );
      return;
    }

    // Trim whitespace
    apiKey = apiKey.trim();

    // Extract YouTube comments using the same selector as query.js
    const comments = [];
    document
      .querySelectorAll(
        ".ytd-comment-thread-renderer yt-attributed-string span"
      )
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

    console.log(`Extracted ${uniqueComments.length} unique comments`);

    if (uniqueComments.length === 0) {
      console.log("No comments found on this page.");
      return;
    }

    // Build a prompt for spam analysis
    const commentsText = uniqueComments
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

    console.log("Sending comments to AI for spam analysis...");

    // Send message to background script to generate text
    chrome.runtime.sendMessage(
      {
        action: "generateText",
        prompt: prompt,
        apiKey: apiKey,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error("Error sending message:", chrome.runtime.lastError);
          return;
        }

        if (response && response.success) {
          console.log("AI spam analysis:", response.text);
          // Display the results in the console and optionally in the page
          displayResults(response.text, uniqueComments);
        } else {
          console.error(
            "Error generating text:",
            response?.error || "Unknown error"
          );
        }
      }
    );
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

// Run the function when the DOM is loaded
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", main);
} else {
  main();
}
