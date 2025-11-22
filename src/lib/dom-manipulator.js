// Handle DOM manipulation for spam comments (highlighting/removing)

import { commentToElementMap } from "./comment-extractor.js";
import logger from "./logger.js";

// Highlight spam comment by replacing with red text div
function highlightSpamComment(element, commentText) {
  if (!element || !element.parentNode) {
    return false;
  }

  // Create a replacement div with red text
  const highlightDiv = document.createElement("div");
  highlightDiv.style.color = "#dc3545"; // Red color
  highlightDiv.style.fontSize = "14px";
  highlightDiv.style.lineHeight = "1.4";
  highlightDiv.style.padding = "8px";
  highlightDiv.style.minHeight = "20px"; // Minimum height to render text
  highlightDiv.textContent = commentText;

  // Replace the comment thread with the highlight div
  element.parentNode.replaceChild(highlightDiv, element);

  // Remove from map since it's been replaced
  commentToElementMap.delete(commentText);

  return true;
}

// Remove or highlight spam comments from the DOM based on spamAction setting
export function removeSpamCommentsFromDOM(spamComments, spamAction) {
  let processedCount = 0;

  spamComments.forEach((spamRow) => {
    const username = spamRow.username || "Unknown";
    const commentText = spamRow.comment.trim();
    const commentKey = `${username}:${commentText}`;

    // Try to find the exact match in our map
    const element = commentToElementMap.get(commentKey);

    if (element && element.parentNode) {
      if (spamAction === "highlight") {
        // Highlight instead of delete
        if (highlightSpamComment(element, commentText)) {
          processedCount++;
          logger.debug(
            `Highlighted spam comment: "${commentText.substring(0, 50)}..."`
          );
        }
      } else {
        // Remove the entire comment thread from the DOM
        element.remove();
        // Remove from map to avoid trying to remove again
        commentToElementMap.delete(commentKey);
        processedCount++;
        logger.debug(
          `Removed spam comment: "${commentText.substring(0, 50)}..."`
        );
      }
    } else {
      // Fallback: try to find by partial text match
      const commentThreads = document.querySelectorAll(
        ".ytd-comment-thread-renderer"
      );
      let found = false;
      commentThreads.forEach((thread) => {
        if (found) return; // Already found and processed
        const textElement = thread.querySelector("yt-attributed-string span");
        const authorElement = thread.querySelector(
          "#author-text, ytd-comment-renderer #author-text, #author-text span"
        );
        const threadUsername = authorElement
          ? authorElement.innerText.trim()
          : "Unknown";

        if (textElement) {
          const threadText = textElement.innerText.trim();
          // Check if the comment text matches (exact or contains) and username matches
          if (
            (threadText === commentText ||
              threadText.includes(commentText) ||
              commentText.includes(threadText)) &&
            (threadUsername === username || username === "Unknown")
          ) {
            if (spamAction === "highlight") {
              // Highlight instead of delete
              if (highlightSpamComment(thread, commentText)) {
                processedCount++;
                found = true;
                const threadKey = `${threadUsername}:${threadText}`;
                commentToElementMap.delete(threadKey);
                logger.debug(
                  `Highlighted spam comment (fallback): "${commentText.substring(
                    0,
                    50
                  )}..."`
                );
              }
            } else {
              thread.remove();
              // Remove from map to avoid trying to remove again
              const threadKey = `${threadUsername}:${threadText}`;
              commentToElementMap.delete(threadKey);
              processedCount++;
              found = true;
              logger.debug(
                `Removed spam comment (fallback): "${commentText.substring(
                  0,
                  50
                )}..."`
              );
            }
          }
        }
      });
    }
  });

  return processedCount;
}

