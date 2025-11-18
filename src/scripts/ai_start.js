async function main() {
  console.log("AI script starting...");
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

    // Extract page content
    const pageTitle = document.title;
    const pageUrl = window.location.href;

    // Get main text content from the page
    // Try to get meaningful content, avoiding scripts and styles
    const bodyText = document.body.innerText || document.body.textContent || "";
    // Limit to first 5000 characters to avoid token limits
    const pageContent = bodyText.substring(0, 5000);

    console.log("Extracted page content:", {
      title: pageTitle,
      url: pageUrl,
      contentLength: pageContent.length,
    });

    // Build a prompt that includes the page content
    const prompt = `Analyze this web page and describe it in 200 words or less.

Page Title: ${pageTitle}
Page URL: ${pageUrl}

Page Content:
${pageContent}

Please provide a concise description of what this page is about.`;

    console.log("Sending request to background script...");

    // Send message to background script to generate text
    // Background scripts can make cross-origin requests (no CORS issues)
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
          console.log("AI text generated:", response.text);
          // You can now use response.text to modify the DOM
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

// Run the function when the DOM is loaded
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", main);
} else {
  main();
}
