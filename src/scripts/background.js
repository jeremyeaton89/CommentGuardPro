import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import logger from "../lib/logger.js";
import { COINMARKETCAP_API_KEY } from "../../config.js";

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

// Fetch top 500 legitimate cryptocurrencies from CoinMarketCap API
export async function fetchLegitimateCoinsFromAPI() {
  try {
    logger.cost(
      "💰 Fetching legitimate coins from CoinMarketCap API (costs API credits)",
      "coinmarketcap"
    );

    const url = `https://pro-api.coinmarketcap.com/v1/cryptocurrency/listings/latest?limit=500&sort=market_cap&sort_dir=desc`;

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
        `Failed to fetch coins from CoinMarketCap: ${response.status} ${response.statusText}`,
        errorText,
        "coinmarketcap"
      );
      return [];
    }

    const data = await response.json();

    // Log the response structure for debugging
    if (!data || !data.data) {
      logger.error(
        "CoinMarketCap API response missing data field:",
        JSON.stringify(data),
        "coinmarketcap"
      );
      return [];
    }

    if (!Array.isArray(data.data)) {
      logger.error(
        "CoinMarketCap API data field is not an array:",
        typeof data.data,
        "coinmarketcap"
      );
      return [];
    }

    if (data.data.length === 0) {
      logger.error(
        "CoinMarketCap API returned empty data array",
        null,
        "coinmarketcap"
      );
      return [];
    }

    // Extract coin symbols and names
    const coinList = data.data.map((coin) => ({
      symbol: coin.symbol.toUpperCase(),
      name: coin.name.toUpperCase(),
      slug: coin.slug.toLowerCase(),
    }));

    logger.success(
      `Fetched ${coinList.length} legitimate coins from CoinMarketCap`,
      "coinmarketcap"
    );
    return coinList;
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
      handleGenerateText(request.prompt, request.apiKey)
        .then(async (result) => {
          // Track token usage in local storage
          // result.usage comes from handleGenerateText which already extracts the values
          if (result.usage) {
            try {
              const tokenData = await chrome.storage.local.get([
                "totalTokens",
                "totalPromptTokens",
                "totalCompletionTokens",
              ]);

              // Use the values from result.usage (already extracted in handleGenerateText)
              const usageTotal = result.usage.totalTokens || 0;
              const usagePrompt = result.usage.promptTokens || 0;
              const usageCompletion = result.usage.completionTokens || 0;

              const currentTotal = (tokenData.totalTokens || 0) + usageTotal;
              const currentPrompt =
                (tokenData.totalPromptTokens || 0) + usagePrompt;
              const currentCompletion =
                (tokenData.totalCompletionTokens || 0) + usageCompletion;

              await chrome.storage.local.set({
                totalTokens: currentTotal,
                totalPromptTokens: currentPrompt,
                totalCompletionTokens: currentCompletion,
              });

              logger.info(
                `Saved token usage: ${usageTotal} total (${usagePrompt} prompt + ${usageCompletion} completion). Cumulative: ${currentTotal} total`,
                "ai_sdk"
              );
            } catch (error) {
              logger.error("Error saving token usage:", error, "ai_sdk");
            }
          } else {
            logger.warn("No usage data to save", "ai_sdk");
          }

          sendResponse({
            success: true,
            text: result.text,
            usage: result.usage,
          });
        })
        .catch((error) => {
          logger.error("Background script error:", error, "ai_sdk");
          sendResponse({ success: false, error: error.message });
        });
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
