import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import logger from "../lib/logger.js";
import { COINMARKETCAP_API_KEY } from "../../config.js";

export async function handleGenerateText(
  prompt,
  apiKey,
  modelName = "gpt-4o-mini"
) {
  try {
    // Trim whitespace from API key
    apiKey = apiKey.trim();

    // Create OpenAI provider with API key
    const openaiProvider = createOpenAI({
      apiKey: apiKey,
    });

    // Use the provider to create a model with the specified model name
    // Model names: "gpt-4", "gpt-4o-mini", "gpt-3.5-turbo"
    const model = openaiProvider(modelName);

    logger.info(`Using OpenAI model: ${modelName}`, "ai_sdk");

    const result = await generateText({
      model: model,
      prompt: prompt,
    }).catch((error) => {
      logger.error(
        `AI SDK generateText failed for model ${modelName}:`,
        error,
        "ai_sdk"
      );
      // Re-throw with more context
      throw new Error(
        `Failed to generate text with model ${modelName}: ${error.message}`
      );
    });

    // Extract token usage if available
    // The AI SDK returns usage in result.usage
    const usage = result.usage || {};

    // Log the actual usage structure for debugging
    // The AI SDK should return: { promptTokens, completionTokens, totalTokens }
    if (result.usage) {
      logger.info(
        `AI SDK usage object: ${JSON.stringify(result.usage)}`,
        "ai_sdk"
      );
    }

    // Extract token counts - check all possible property names
    // The AI SDK uses camelCase: promptTokens, completionTokens, totalTokens
    const promptTokens = usage.promptTokens || 0;
    const completionTokens = usage.completionTokens || 0;
    const totalTokens = usage.totalTokens || 0;

    // If we have totalTokens but no breakdown, log a warning
    if (totalTokens > 0 && promptTokens === 0 && completionTokens === 0) {
      logger.warn(
        `AI SDK returned totalTokens (${totalTokens}) but no prompt/completion breakdown`,
        "ai_sdk"
      );
    }

    // Log usage for debugging
    if (totalTokens > 0 || promptTokens > 0 || completionTokens > 0) {
      logger.info(
        `Token usage: ${totalTokens} total (${promptTokens} prompt + ${completionTokens} completion)`,
        "ai_sdk"
      );
    } else {
      logger.warn("No token usage data returned from AI SDK", "ai_sdk");
    }

    return {
      text: result.text,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
      },
    };
  } catch (error) {
    logger.error("Error in handleGenerateText:", error, "ai_sdk");
    throw error;
  }
}

// Fetch all available legitimate cryptocurrencies from CoinMarketCap API
// Makes paginated requests (5000 per request, max allowed per request)
// Continues until API returns empty response (all coins fetched)
export async function fetchLegitimateCoinsFromAPI() {
  try {
    logger.cost(
      "💰 Fetching legitimate coins from CoinMarketCap API (up to 25000, costs API credits)",
      "coinmarketcap"
    );

    const allCoins = [];
    const MAX_PER_REQUEST = 5000;
    const MAX_TOTAL_COINS = 25000; // Maximum we'll attempt to fetch
    let requestCount = 0;

    // Make paginated requests until we get an empty response
    for (let i = 0; i < Math.ceil(MAX_TOTAL_COINS / MAX_PER_REQUEST); i++) {
      const start = i * MAX_PER_REQUEST + 1; // CoinMarketCap uses 1-based indexing
      const limit = Math.min(
        MAX_PER_REQUEST,
        MAX_TOTAL_COINS - i * MAX_PER_REQUEST
      );

      requestCount++;
      logger.info(
        `Fetching coins ${start} to ${
          start + limit - 1
        } (request ${requestCount})`,
        "coinmarketcap"
      );

      const url = `https://pro-api.coinmarketcap.com/v1/cryptocurrency/listings/latest?start=${start}&limit=${limit}&sort=market_cap&sort_dir=desc`;

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "X-CMC_PRO_API_KEY": COINMARKETCAP_API_KEY,
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        logger.error(
          `Failed to fetch coins from CoinMarketCap (request ${i + 1}): ${
            response.status
          } ${response.statusText}`,
          errorText,
          "coinmarketcap"
        );
        // Continue with other requests even if one fails
        continue;
      }

      const data = await response.json();

      // Log the response structure for debugging
      if (!data || !data.data) {
        logger.error(
          `CoinMarketCap API response missing data field (request ${i + 1}):`,
          JSON.stringify(data),
          "coinmarketcap"
        );
        continue;
      }

      if (!Array.isArray(data.data)) {
        logger.error(
          `CoinMarketCap API data field is not an array (request ${i + 1}):`,
          typeof data.data,
          "coinmarketcap"
        );
        continue;
      }

      if (data.data.length === 0) {
        logger.info(
          `CoinMarketCap API returned empty data array (request ${requestCount}) - reached end of available coins`,
          "coinmarketcap"
        );
        // If we get an empty response, we've reached the end of available coins
        break;
      }

      // Extract coin symbols and names
      const coinList = data.data.map((coin) => ({
        symbol: coin.symbol.toUpperCase(),
        name: coin.name.toUpperCase(),
        slug: coin.slug.toLowerCase(),
      }));

      allCoins.push(...coinList);
      logger.info(
        `Fetched ${coinList.length} coins (total so far: ${allCoins.length})`,
        "coinmarketcap"
      );

      // Small delay between requests to be respectful to the API
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    if (allCoins.length === 0) {
      logger.error(
        "No coins fetched from CoinMarketCap API",
        null,
        "coinmarketcap"
      );
      return [];
    }

    logger.success(
      `Fetched ${allCoins.length} legitimate coins from CoinMarketCap (${requestCount} requests)`,
      "coinmarketcap"
    );
    return allCoins;
  } catch (error) {
    logger.error(
      "Error fetching coins from CoinMarketCap:",
      error,
      "coinmarketcap"
    );
    return [];
  }
}

export function setupBackgroundListener() {
  // Listen for messages from content scripts
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "generateText") {
      // Use the selected model
      (async () => {
        try {
          // Get user's model selection
          const settings = await chrome.storage.local.get(["selectedModel"]);

          const selectedModel = settings.selectedModel || "gpt-4o-mini";

          logger.info(
            `📋 Model selection from storage: ${selectedModel}`,
            "ai_sdk"
          );

          // Use selected OpenAI model
          const result = await handleGenerateText(
            request.prompt,
            request.apiKey,
            selectedModel
          );
          result.source = "cloud";
          const actualModelUsed = selectedModel;
          logger.info(`Using ${selectedModel} for analysis`, "ai_sdk");

          // Track token usage per model in local storage
          if (result.usage) {
            try {
              // Use the actual model that was used (not the selected one, in case of fallback)
              const modelUsed = actualModelUsed;

              // Get existing token data for this model
              const modelKey = `tokens_${modelUsed}`;
              const promptKey = `tokens_${modelUsed}_prompt`;
              const completionKey = `tokens_${modelUsed}_completion`;

              const tokenData = await chrome.storage.local.get([
                modelKey,
                promptKey,
                completionKey,
                "totalTokens", // Keep total for backward compatibility
                "totalPromptTokens",
                "totalCompletionTokens",
              ]);

              const usageTotal = result.usage.totalTokens || 0;
              const usagePrompt = result.usage.promptTokens || 0;
              const usageCompletion = result.usage.completionTokens || 0;

              // Update per-model tokens
              const currentModelTotal = (tokenData[modelKey] || 0) + usageTotal;
              const currentModelPrompt =
                (tokenData[promptKey] || 0) + usagePrompt;
              const currentModelCompletion =
                (tokenData[completionKey] || 0) + usageCompletion;

              // Also update global totals for backward compatibility
              const currentTotal = (tokenData.totalTokens || 0) + usageTotal;
              const currentPrompt =
                (tokenData.totalPromptTokens || 0) + usagePrompt;
              const currentCompletion =
                (tokenData.totalCompletionTokens || 0) + usageCompletion;

              await chrome.storage.local.set({
                [modelKey]: currentModelTotal,
                [promptKey]: currentModelPrompt,
                [completionKey]: currentModelCompletion,
                totalTokens: currentTotal,
                totalPromptTokens: currentPrompt,
                totalCompletionTokens: currentCompletion,
              });

              logger.info(
                `Saved token usage for ${modelUsed}: ${usageTotal} total (${usagePrompt} prompt + ${usageCompletion} completion). Model cumulative: ${currentModelTotal} total`,
                "ai_sdk"
              );
            } catch (error) {
              logger.error("Error saving token usage:", error, "ai_sdk");
            }
          }

          sendResponse({
            success: true,
            text: result.text,
            usage: result.usage,
            source: result.source,
          });
        } catch (error) {
          logger.error("Background script error:", error, "ai_sdk");
          sendResponse({ success: false, error: error.message });
        }
      })();
      // Return true to indicate we will send a response asynchronously
      return true;
    } else if (request.action === "fetchCoins") {
      logger.info(
        "Background script received fetchCoins request",
        "coinmarketcap"
      );
      fetchLegitimateCoinsFromAPI()
        .then((coinList) => {
          logger.info(
            `Background script fetchCoins result: ${
              coinList?.length || 0
            } coins`,
            "coinmarketcap"
          );
          if (coinList && coinList.length > 0) {
            logger.success(
              `Sending ${coinList.length} coins back to content script`,
              "coinmarketcap"
            );
            sendResponse({
              success: true,
              coinList: coinList,
            });
          } else {
            logger.error(
              "CoinMarketCap API returned empty coin list",
              null,
              "coinmarketcap"
            );
            sendResponse({
              success: false,
              error: "CoinMarketCap API returned empty result",
              coinList: [],
            });
          }
        })
        .catch((error) => {
          logger.error(
            "Background script error fetching coins:",
            error,
            "coinmarketcap"
          );
          sendResponse({
            success: false,
            error: error.message || "Unknown error fetching coins",
            coinList: [],
          });
        });
      // Return true to indicate we will send a response asynchronously
      return true;
    }
  });
}
