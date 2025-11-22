import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import logger from "../lib/logger.js";

// CoinMarketCap API key (hardcoded for now)
const COINMARKETCAP_API_KEY = "6a648dba0c2642dcb67d682cc0e664f6";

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
        .then((result) => {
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
