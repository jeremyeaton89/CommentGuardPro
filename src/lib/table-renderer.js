// Render markdown tables for console output

// Render complete table with all accumulated rows
export function renderCompleteTable(allAnalysisRows) {
  if (allAnalysisRows.length === 0) {
    return "";
  }

  // Build markdown table with keywords column
  let table =
    "| # | Username | Comment | Spam (YES/NO) | Confidence (1-10) | Keywords |\n";
  table += "|---|---|---|---|---|---|\n";

  // Add all rows with sequential numbering
  allAnalysisRows.forEach((row, index) => {
    const rowNumber = index + 1;
    const username = row.username || "Unknown";
    const keywords =
      row.keywords && row.keywords.length > 0 ? row.keywords.join(", ") : "-";
    table += `| ${rowNumber} | ${username} | ${row.comment} | ${row.spam} | ${row.confidence} | ${keywords} |\n`;
  });

  return table;
}

// Render spam comments table
export function renderSpamTable(spamComments) {
  if (spamComments.length === 0) {
    return "";
  }

  let table = "| # | Username | Comment | Spam | Confidence | Keywords |\n";
  table += "|---|---|---|---|---|---|\n";

  spamComments.forEach((row, index) => {
    const rowNumber = index + 1;
    const username = row.username || "Unknown";
    // Ensure keywords is an array and extract them
    let keywords = "-";
    if (
      row.keywords &&
      Array.isArray(row.keywords) &&
      row.keywords.length > 0
    ) {
      keywords = row.keywords.join(", ");
    } else if (!row.keywords) {
      // If keywords don't exist, extract them now (shouldn't happen but safety check)
      // Note: This is in a sync context, so we can't await here. Skip extraction in this case.
      // Keywords should have been extracted earlier in the async flow.
    }
    table += `| ${rowNumber} | ${username} | ${row.comment} | ${row.spam} | ${row.confidence} | ${keywords} |\n`;
  });

  return table;
}

