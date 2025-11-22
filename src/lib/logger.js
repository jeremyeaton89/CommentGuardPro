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

// Helper function to format message with service prefix
function formatMessage(service, message) {
  if (service) {
    return `[${service}] ${message}`;
  }
  return message;
}

// Log a cost-related message (API calls, etc.) - red styled
export function logCost(message, service = null) {
  console.log(`%c${formatMessage(service, message)}`, LOG_STYLES.cost);
}

// Log a success message - green styled
export function logSuccess(message, service = null) {
  console.log(`%c${formatMessage(service, message)}`, LOG_STYLES.success);
}

// Log an info message - blue styled
export function logInfo(message, service = null) {
  console.log(`%c${formatMessage(service, message)}`, LOG_STYLES.info);
}

// Log a warning message - yellow styled
export function logWarn(message, service = null) {
  console.warn(`%c${formatMessage(service, message)}`, LOG_STYLES.warn);
}

// Log an error message - red styled
export function logError(message, error = null, service = null) {
  const formattedMessage = formatMessage(service, message);
  if (error) {
    console.error(`%c${formattedMessage}`, LOG_STYLES.error, error);
  } else {
    console.error(`%c${formattedMessage}`, LOG_STYLES.error);
  }
}

// Log a debug message - gray styled
export function logDebug(message, service = null) {
  if (process.env.NODE_ENV === "development") {
    console.log(`%c${formatMessage(service, message)}`, LOG_STYLES.debug);
  }
}

// Log a regular message (no special styling) - for tables, raw data, etc.
export function log(message, service = null) {
  console.log(formatMessage(service, message));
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

