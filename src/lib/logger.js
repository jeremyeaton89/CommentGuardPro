// Centralized logging library with different log types
// Provides consistent styling and formatting for all logs

const LOG_STYLES = {
  cost: "color: #dc3545; font-weight: bold;", // Red for API costs
  success: "color: #28a745; font-weight: bold;", // Green for success
  info: "color: #17a2b8; font-weight: normal;", // Blue for info
  warn: "color: #ffc107; font-weight: bold;", // Yellow for warnings
  error: "color: #dc3545; font-weight: bold;", // Red for errors
  debug: "color: #6c757d; font-weight: normal;", // Gray for debug
};

// Log a cost-related message (API calls, etc.) - red styled
export function logCost(message) {
  console.log(`%c${message}`, LOG_STYLES.cost);
}

// Log a success message - green styled
export function logSuccess(message) {
  console.log(`%c${message}`, LOG_STYLES.success);
}

// Log an info message - blue styled
export function logInfo(message) {
  console.log(`%c${message}`, LOG_STYLES.info);
}

// Log a warning message - yellow styled
export function logWarn(message) {
  console.warn(`%c${message}`, LOG_STYLES.warn);
}

// Log an error message - red styled
export function logError(message, error = null) {
  if (error) {
    console.error(`%c${message}`, LOG_STYLES.error, error);
  } else {
    console.error(`%c${message}`, LOG_STYLES.error);
  }
}

// Log a debug message - gray styled
export function logDebug(message) {
  if (process.env.NODE_ENV === "development") {
    console.log(`%c${message}`, LOG_STYLES.debug);
  }
}

// Log a regular message (no special styling) - for tables, raw data, etc.
export function log(message) {
  console.log(message);
}

// Log a section header
export function logSection(title) {
  console.log(`\n=== ${title} ===`);
}

// Export a default logger object with all methods
export default {
  cost: logCost,
  success: logSuccess,
  info: logInfo,
  warn: logWarn,
  error: logError,
  debug: logDebug,
  log: log,
  section: logSection,
};

