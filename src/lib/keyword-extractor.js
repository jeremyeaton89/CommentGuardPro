// Extract specific spam keywords/phrases from a comment
// Focuses on actual spam indicators like coin names, URLs, specific promotional terms

import { getLegitimateCoins } from "./store.js";

// Extract keywords from a spam comment
export async function extractKeywordsFromComment(comment) {
  const keywords = [];
  const originalText = comment.trim();
  const text = originalText.toLowerCase();

  // Extract URLs (full URLs including http/https)
  const urlPattern = /\bhttps?:\/\/[^\s]+/gi;
  const urls = originalText.match(urlPattern);
  if (urls) {
    urls.forEach((url) => {
      // Clean up URL (remove trailing punctuation)
      const cleanUrl = url.replace(/[.,;!?]+$/, "");
      if (cleanUrl.length >= 5 && cleanUrl.length <= 100) {
        keywords.push(cleanUrl.toLowerCase());
      }
    });
  }

  // Extract domain names (without http)
  const domainPattern =
    /\b[\w-]+\.(?:com|org|net|io|co|xyz|app|dev|me|info|site|online|tech|ai|link|website)[^\s]*/gi;
  const domains = originalText.match(domainPattern);
  if (domains) {
    domains.forEach((domain) => {
      const cleanDomain = domain.replace(/[.,;!?]+$/, "");
      if (cleanDomain.length >= 4 && cleanDomain.length <= 50) {
        keywords.push(cleanDomain.toLowerCase());
      }
    });
  }

  // Extract potential obscure crypto coin names (words with alphanumeric mix, like GROK1234, DOGE2024)
  // Focus on obscure coin names that are likely spam indicators
  // Pattern: Starts with letters, may have numbers, typically all caps or mixed case
  const coinNamePattern = /\b[A-Z][A-Z0-9]{2,20}\b/g;
  const coinMatches = originalText.match(coinNamePattern);

  // Get legitimate coins from Firebase/CoinMarketCap (dynamic list)
  const legitimateCoinsList = await getLegitimateCoins();
  
  // Build set of legitimate coin symbols and names for fast lookup
  const legitimateCoins = new Set();
  if (legitimateCoinsList && legitimateCoinsList.length > 0) {
    legitimateCoinsList.forEach((coin) => {
      if (coin.symbol) {
        legitimateCoins.add(coin.symbol.toUpperCase());
      }
      if (coin.name) {
        legitimateCoins.add(coin.name.toUpperCase());
      }
    });
  } else {
    // Fallback to hardcoded list if API fails
    const fallbackCoins = [
      "BTC", "BITCOIN", "ETH", "ETHEREUM", "XRP", "RIPPLE", "ADA", "CARDANO",
      "SOL", "SOLANA", "DOGE", "DOGECOIN", "MATIC", "POLYGON", "DOT", "POLKADOT",
      "LINK", "CHAINLINK", "LTC", "LITECOIN", "BCH", "BITCOIN CASH", "AVAX", "AVALANCHE",
      "ATOM", "COSMOS", "ALGO", "ALGORAND", "NEAR", "FTM", "FANTOM", "ICP",
      "VET", "FIL", "FILECOIN", "TRX", "TRON", "ETC", "ETHEREUM CLASSIC",
      "XLM", "STELLAR", "EOS", "AAVE", "UNI", "UNISWAP", "SUSHI", "CAKE",
      "SHIB", "SHIBA", "THETA", "HBAR", "HEDERA", "XTZ", "TEZOS", "MANA",
      "SAND", "SANDBOX", "AXS", "AXIE", "ENJ", "ENJIN", "FLOW", "CHZ", "CHILIZ",
      "SEI", "RENDER", "RNDR", "SUI", "SONIC",
    ];
    fallbackCoins.forEach((coin) => legitimateCoins.add(coin.toUpperCase()));
  }

  if (coinMatches) {
    // Filter out common words that might match (including promotional words)
    const commonWords = [
      "THE",
      "AND",
      "FOR",
      "ARE",
      "YOU",
      "BUT",
      "NOT",
      "ALL",
      "CAN",
      "HER",
      "WAS",
      "ONE",
      "OUR",
      "OUT",
      "DAY",
      "GET",
      "HAS",
      "HIM",
      "HIS",
      "HOW",
      "ITS",
      "MAY",
      "NEW",
      "NOW",
      "OLD",
      "SEE",
      "TWO",
      "WHO",
      "BOY",
      "DID",
      "ITS",
      "LET",
      "PUT",
      "SAY",
      "SHE",
      "TOO",
      "USE",
      "BUY",
      "SELL",
      "TIME",
      "LIFE",
      "LIVE",
      "COME",
      "MORE",
      "MOST",
      "MADE",
      "TAKE",
      "OVER",
      "AFTER",
      "WHEN",
      "BEEN",
      "INTO",
      "ONLY",
      "YEAR",
      "VERY",
      "YOUR",
      "THAN",
      "MUCH",
      "WELL",
      "AMAZING",
      "BEFORE",
      "EVER",
      "GREAT",
      "GOOD",
      "BEST",
      "NICE",
      "COOL",
      "AWESOME",
      "LOL",
      "OMG",
      "WOW",
      "HAHA",
      "YES",
      "NO",
      "OK",
      "OKAY",
      "THANKS",
      "THANK",
      "LOVE",
      "LIKE",
      "HATE",
      "WANT",
      "NEED",
      "HAVE",
      "HAD",
      "WILL",
      "WOULD",
      "COULD",
      "SHOULD",
      "THIS",
      "THAT",
      "THESE",
      "THOSE",
      "WHAT",
      "WHICH",
      "WHERE",
      "WHY",
      "WITH",
      "WITHOUT",
    ];

    coinMatches.forEach((match) => {
      const upperMatch = match.toUpperCase();
      // Only extract STRONG spam indicators:
      // 1. Must contain numbers (like GROK1234) - this is a strong signal of spam coins
      // 2. Must not be a common word or legitimate coin
      const hasNumbers = match.match(/[0-9]/);

      // Only extract coin names that contain numbers (strong spam indicator)
      // Don't extract short legitimate-looking coin symbols without numbers
      if (
        hasNumbers && // MUST contain numbers - this is the key spam indicator
        !commonWords.includes(upperMatch) &&
        !legitimateCoins.has(upperMatch) &&
        match.length >= 3 &&
        match.length <= 20
      ) {
        keywords.push(match.toLowerCase());
      }
    });
  }

  // Extract specific spam phrases - only very specific ones
  const specificSpamPhrases = [
    { pattern: /\bclick here\b/gi, minLength: 5, maxLength: 20 }, // Only keep "click here"
  ];

  specificSpamPhrases.forEach(({ pattern, minLength, maxLength }) => {
    const matches = text.match(pattern);
    if (matches) {
      matches.forEach((match) => {
        const keyword = match.trim();
        if (keyword.length >= minLength && keyword.length <= maxLength) {
          keywords.push(keyword);
        }
      });
    }
  });

  // Extract email addresses
  const emailPattern = /\b[\w.-]+@[\w.-]+\.\w+\b/gi;
  const emails = originalText.match(emailPattern);
  if (emails) {
    emails.forEach((email) => {
      keywords.push(email.toLowerCase());
    });
  }

  // Extract phone numbers (common spam pattern)
  const phonePattern = /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g;
  const phones = originalText.match(phonePattern);
  if (phones) {
    phones.forEach((phone) => {
      keywords.push(phone);
    });
  }

  // Extract WhatsApp numbers/links
  const whatsappPattern = /\b(?:whatsapp|wa\.me)[:\s]+[\d\s+-]+\b/gi;
  const whatsappMatches = originalText.match(whatsappPattern);
  if (whatsappMatches) {
    whatsappMatches.forEach((match) => {
      keywords.push(match.toLowerCase().trim());
    });
  }

  // Remove duplicates and return (keep original case for coin names, lowercase for phrases)
  return [...new Set(keywords)].filter((k) => k.length >= 2 && k.length <= 100);
}

