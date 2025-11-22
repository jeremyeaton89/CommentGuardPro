// Build AI prompts and parse AI responses

import { getLegitimateCoins } from "./store.js";
import { extractKeywordsFromComment } from "./keyword-extractor.js";

// Build prompt for spam analysis
export async function buildSpamAnalysisPrompt(commentsToAnalyze) {
  // Get legitimate coins list for AI prompt context
  const legitimateCoinsList = await getLegitimateCoins();
  let legitimateCoinsText = "Bitcoin (BTC), Ethereum (ETH), Solana (SOL), XRP, Cardano (ADA), Polygon (MATIC), Chainlink (LINK), and other established/well-known coins";
  
  if (legitimateCoinsList && legitimateCoinsList.length > 0) {
    // Show top 20 coins as examples in prompt (to keep prompt size reasonable)
    const topCoins = legitimateCoinsList.slice(0, 20);
    const coinExamples = topCoins.map(c => `${c.name} (${c.symbol})`).join(", ");
    legitimateCoinsText = `${coinExamples}, and ${legitimateCoinsList.length - 20} other established cryptocurrencies from the top ${legitimateCoinsList.length} by market cap`;
  }

  // Build a prompt for spam analysis (only for comments that need AI analysis)
  const commentsText = commentsToAnalyze
    .map((item, index) => `${index + 1}. [${item.username}]: ${item.comment}`)
    .join("\n");

  const prompt = `Analyze the following YouTube comments and determine which ones are likely spam. For each comment, provide:
1. The full comment text
2. Whether it's spam: YES or NO
3. Confidence level: a number between 1-10 (1 = least confident, 10 = most confident)

CRITICAL: Pay special attention to OBSCURE or UNKNOWN cryptocurrency promotions. These are almost always spam.

VERY IMPORTANT: Be EXTREMELY LENIENT with promotional language if the comment mentions ONLY legitimate/well-known cryptocurrencies. Comments that mention ONLY legitimate coins from established projects should NOT be flagged as spam, REGARDLESS of:
- Promotional language ("buying", "time to buy", "buy the dip", "amazing opportunity")
- Price mentions (".13", "$2", "$1.89")
- Enthusiastic language ("AMAZING", "!!!"), "venture capitalist")
- Buying recommendations or investment advice

ONLY flag as spam if the comment promotes OBSCURE/UNKNOWN cryptocurrencies that you don't recognize as legitimate. If you see legitimate coins mentioned, the comment is likely legitimate even if promotional.

Spam indicators include:
- Promotional content about obscure/unknown cryptocurrencies that are NOT well-known (e.g., "Kuardun", "GROK1234", random coin names)
- Mentions of unknown crypto coins with promotional language (e.g., "will go 100x", "moonshoot", "ICO", "partnerships")
- Claims about partnerships with major companies (Walmart, Amazon, etc.) for obscure crypto projects - these are almost always fake
- Get-rich-quick language about OBSCURE coins ("100x", "moonshoot", "get in before it's too late", "whales are buying")
- ICO (Initial Coin Offering) mentions for unknown projects
- Price predictions for obscure/unknown coins
- Links to external sites promoting obscure coins
- Repetitive patterns
- Suspicious account behavior patterns

Legitimate cryptocurrencies include (but not limited to): ${legitimateCoinsText}. These are established projects with significant market presence. If a coin mentioned in a comment matches any of these or is clearly a well-known cryptocurrency project, treat it as legitimate.

CRITICAL RULE: If a comment mentions ONLY legitimate/well-known cryptocurrencies, it MUST be marked as NOT SPAM (NO), regardless of promotional language, buying advice, price mentions, or enthusiasm. Only flag as spam if it promotes OBSCURE/UNKNOWN cryptocurrencies that you don't recognize. When in doubt about whether a coin is legitimate, lean towards NOT SPAM if it's a well-known project.

EXAMPLE: "Time to buy the dip. I'm buying Solana, Sui and Sonic" - This should be marked as NOT SPAM (NO) because all coins mentioned (Solana, Sui, Sonic) are legitimate. Do NOT flag comments like this as spam even though they contain buying language.

Comments to analyze:
${commentsText}

Please format your response as a numbered table with columns: # | Full Comment | Spam (YES/NO) | Confidence (1-10)
Use markdown table format. Number each row starting from 1.`;

  return prompt;
}

// Parse markdown table rows from AI response
// Note: AI response includes [username]: comment format, we need to extract both
export function parseTableRows(aiResponse, originalComments) {
  const rows = [];
  const lines = aiResponse.split("\n");
  let foundHeader = false;

  // Find the table rows (lines that start with | and contain data)
  for (const line of lines) {
    const trimmed = line.trim();

    // Detect header row
    if (trimmed.includes("Full Comment") && trimmed.includes("Spam")) {
      foundHeader = true;
      continue;
    }

    // Skip separator row
    if (trimmed.startsWith("|---")) {
      continue;
    }

    // Parse data rows (skip header)
    if (foundHeader && trimmed.startsWith("|") && trimmed.length > 3) {
      // Extract cells by splitting on |
      const cells = trimmed
        .split("|")
        .map((cell) => cell.trim())
        .filter((cell) => cell.length > 0);

      // Should have 4 columns: #, Full Comment, Spam, Confidence
      if (cells.length >= 4) {
        const commentText = cells[1]; // May include [username]: comment
        // Extract username and comment from the text
        let username = "Unknown";
        let comment = commentText;

        // Try to match with original comments to get username
        const match = originalComments.find(
          (item) =>
            commentText.includes(item.comment) || item.comment === commentText
        );
        if (match) {
          username = match.username;
          comment = match.comment;
        } else if (commentText.includes("]: ")) {
          // Extract from [username]: comment format
          const match2 = commentText.match(/\[([^\]]+)\]:\s*(.+)/);
          if (match2) {
            username = match2[1];
            comment = match2[2];
          }
        }

        rows.push({
          username: username,
          comment: comment,
          spam: cells[2], // YES/NO
          confidence: cells[3], // Confidence level
        });
      }
    }
  }

  return rows;
}

// Add keywords to parsed rows from AI response
export async function addKeywordsToRows(parsedRows, commentsToAnalyze) {
  for (const row of parsedRows) {
    const isSpam = row.spam.trim().toUpperCase() === "YES";
    if (isSpam) {
      // Find the original comment to extract keywords from
      const originalComment = commentsToAnalyze.find((c) => {
        const normalizeComment = (text) => {
          return text
            .trim()
            .replace(/\s+/g, " ")
            .replace(/\n+/g, " ")
            .toLowerCase();
        };
        const normalizedOriginal = normalizeComment(c.comment);
        const normalizedRow = normalizeComment(row.comment);
        const normalizedOriginalUser = c.username.trim().toLowerCase();
        const normalizedRowUser = row.username.trim().toLowerCase();

        return (
          normalizedOriginalUser === normalizedRowUser &&
          normalizedOriginal === normalizedRow
        );
      });

      if (originalComment) {
        row.keywords = await extractKeywordsFromComment(originalComment.comment);
      } else {
        row.keywords = await extractKeywordsFromComment(row.comment);
      }

      // Ensure keywords is always an array
      if (!Array.isArray(row.keywords)) {
        row.keywords = [];
      }
    } else {
      row.keywords = [];
    }
  }

  return parsedRows;
}

