// Handle MutationObserver and scroll listeners for monitoring new comments

import logger from "./logger.js";

export function createCommentMonitor(checkAndAnalyzeComments) {
  let observer = null;
  let scrollTimeout = null;
  let scrollHandler = null;

  // Stop all monitoring
  function stopMonitoring() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (scrollTimeout) {
      clearTimeout(scrollTimeout);
      scrollTimeout = null;
    }
    if (scrollHandler) {
      window.removeEventListener("scroll", scrollHandler);
      scrollHandler = null;
    }
  }

  // Start monitoring for new comments
  function startMonitoring() {
    // Don't start if already monitoring
    if (observer || scrollHandler) {
      return;
    }

    // Use MutationObserver to watch for new comments being added
    observer = new MutationObserver(() => {
      checkAndAnalyzeComments();
    });

    // Observe changes to the comments section
    const commentsSection = document.querySelector("#comments");
    if (commentsSection) {
      observer.observe(commentsSection, {
        childList: true,
        subtree: true,
      });
      logger.info("Watching for new comments via MutationObserver...");
    }

    // Also listen for scroll events as a backup
    scrollHandler = () => {
      if (scrollTimeout) {
        clearTimeout(scrollTimeout);
      }
      scrollTimeout = setTimeout(() => {
        checkAndAnalyzeComments();
      }, 500); // Debounce scroll events
    };
    window.addEventListener("scroll", scrollHandler);

    logger.info("Scroll listener active...");
  }

  return {
    startMonitoring,
    stopMonitoring,
  };
}

