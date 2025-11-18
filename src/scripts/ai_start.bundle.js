(() => {
  // src/scripts/ai_start.js
  async function main() {
    console.log("AI script starting...");
    try {
      const result = await chrome.storage.local.get(["openaiApiKey"]);
      let apiKey = result.openaiApiKey;
      if (!apiKey) {
        console.error(
          "OpenAI API key not found. Please click the extension icon and set your API key in the popup."
        );
        return;
      }
      apiKey = apiKey.trim();
      const pageTitle = document.title;
      const pageUrl = window.location.href;
      const bodyText = document.body.innerText || document.body.textContent || "";
      const pageContent = bodyText.substring(0, 5e3);
      console.log("Extracted page content:", {
        title: pageTitle,
        url: pageUrl,
        contentLength: pageContent.length
      });
      const prompt = `Analyze this web page and describe it in 200 words or less.

Page Title: ${pageTitle}
Page URL: ${pageUrl}

Page Content:
${pageContent}

Please provide a concise description of what this page is about.`;
      console.log("Sending request to background script...");
      chrome.runtime.sendMessage(
        {
          action: "generateText",
          prompt,
          apiKey
        },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error("Error sending message:", chrome.runtime.lastError);
            return;
          }
          if (response && response.success) {
            console.log("AI text generated:", response.text);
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
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", main);
  } else {
    main();
  }
})();
//# sourceMappingURL=ai_start.bundle.js.map
