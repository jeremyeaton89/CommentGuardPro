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

    const result = await generateText({
      model: model,
      prompt: prompt,
    });

    // Extract token usage if available
    const usage = result.usage || {};
    const promptTokens = usage.promptTokens || 0;
    const completionTokens = usage.completionTokens || 0;
    const totalTokens = usage.totalTokens || promptTokens + completionTokens;

    return {
      text: result.text,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
      },
    };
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
        .then((result) => {
          sendResponse({
            success: true,
            text: result.text,
            usage: result.usage,
          });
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
