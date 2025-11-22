// Extract YouTube comments from the page with their DOM elements, usernames, ratings, and reply counts

// Map to store comment text to DOM element mapping
export const commentToElementMap = new Map();

// Extract YouTube comments from the page
export function extractComments() {
  const comments = [];

  // Find all comment thread containers
  const commentThreads = document.querySelectorAll(
    ".ytd-comment-thread-renderer"
  );

  commentThreads.forEach((thread) => {
    // Get the comment text from the thread
    const textElement = thread.querySelector("yt-attributed-string span");
    // Get the username - try multiple selectors
    const authorElement = thread.querySelector(
      "#author-text, ytd-comment-renderer #author-text, #author-text span"
    );
    const username = authorElement ? authorElement.innerText.trim() : "Unknown";

    // Get likes/ratings - try multiple selectors for like button
    const likeButton = thread.querySelector(
      "#like-button, ytd-comment-action-buttons-renderer #like-button, ytd-toggle-button-renderer[aria-label*='like']"
    );
    let rating = 0;
    if (likeButton) {
      // Try to get the aria-label which often contains the count
      const ariaLabel = likeButton.getAttribute("aria-label");
      if (ariaLabel) {
        // Extract number from aria-label like "1,234 likes" or "1.2K likes"
        const match = ariaLabel.match(/([\d,\.]+)\s*(?:like|likes)/i);
        if (match) {
          const numStr = match[1].replace(/,/g, "");
          if (numStr.includes("K")) {
            rating = Math.round(parseFloat(numStr) * 1000);
          } else if (numStr.includes("M")) {
            rating = Math.round(parseFloat(numStr) * 1000000);
          } else {
            rating = parseInt(numStr, 10) || 0;
          }
        }
      }
      // Fallback: try to get text content directly
      if (rating === 0) {
        const likeText = likeButton.textContent || likeButton.innerText;
        if (likeText) {
          const numMatch = likeText.match(/([\d,\.]+)/);
          if (numMatch) {
            const numStr = numMatch[1].replace(/,/g, "");
            rating = parseInt(numStr, 10) || 0;
          }
        }
      }
    }

    // Get reply count
    const replyButton = thread.querySelector(
      "#reply-button, ytd-button-renderer[aria-label*='reply'], button[aria-label*='reply']"
    );
    let replyCount = 0;
    if (replyButton) {
      const replyText = replyButton.textContent || replyButton.innerText || "";
      // Extract number from text like "Reply" (0), "5 replies", "1.2K replies"
      const replyMatch = replyText.match(/([\d,\.]+)\s*(?:reply|replies)/i);
      if (replyMatch) {
        const numStr = replyMatch[1].replace(/,/g, "");
        if (numStr.includes("K")) {
          replyCount = Math.round(parseFloat(numStr) * 1000);
        } else if (numStr.includes("M")) {
          replyCount = Math.round(parseFloat(numStr) * 1000000);
        } else {
          replyCount = parseInt(numStr, 10) || 0;
        }
      }
    }

    if (textElement) {
      const text = textElement.innerText.trim();
      if (text && text.length > 3) {
        // Create unique key from username + comment for mapping
        const commentKey = `${username}:${text}`;

        // Store mapping of comment key to the thread container
        // Only update if not already mapped (preserve existing mappings)
        if (!commentToElementMap.has(commentKey)) {
          commentToElementMap.set(commentKey, thread);
        }

        comments.push({
          username: username,
          comment: text,
          rating: rating,
          replyCount: replyCount,
        });
      }
    }
  });

  // Remove duplicates based on username + comment combination
  const uniqueComments = [];
  const seen = new Set();
  comments.forEach((item) => {
    const key = `${item.username}:${item.comment}`;
    if (!seen.has(key) && item.comment.length > 3) {
      seen.add(key);
      uniqueComments.push(item);
    }
  });

  return uniqueComments;
}

