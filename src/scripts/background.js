import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";

export async function handleGenerateText(prompt, apiKey) {
  try {
    // Trim whitespace from API key
    apiKey = apiKey.trim();

    // Create OpenAI provider with API key
    const openaiProvider = createOpenAI({
      apiKey: apiKey,
    });

    // Use the provider to create a model
    // Note: "gpt-5" might not exist, try "gpt-4" or "gpt-3.5-turbo" if this fails
    const model = openaiProvider("gpt-4");

    const { text } = await generateText({
      model: model,
      prompt: prompt,
    });

    return text;
  } catch (error) {
    console.error("Error in handleGenerateText:", error);
    throw error;
  }
}

export function setupBackgroundListener() {
  // Listen for messages from content scripts
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "generateText") {
      handleGenerateText(request.prompt, request.apiKey)
        .then((text) => {
          sendResponse({ success: true, text: text });
        })
        .catch((error) => {
          console.error("Background script error:", error);
          sendResponse({ success: false, error: error.message });
        });
      // Return true to indicate we will send a response asynchronously
      return true;
    }
  });
}
