// Load existing API key when popup opens
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const result = await chrome.storage.local.get(["openaiApiKey"]);
    if (result.openaiApiKey) {
      document.getElementById("apiKey").value = result.openaiApiKey;
    }
  } catch (error) {
    console.error("Error loading API key:", error);
  }
});

// Handle form submission
document.getElementById("apiKeyForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const apiKeyInput = document.getElementById("apiKey");
  const apiKey = apiKeyInput.value.trim();
  const statusDiv = document.getElementById("status");

  // Clear previous status
  statusDiv.className = "status";
  statusDiv.textContent = "";

  // Validate API key format (basic check - starts with sk-)
  if (!apiKey) {
    statusDiv.className = "status error";
    statusDiv.textContent = "Please enter an API key.";
    return;
  }

  if (!apiKey.startsWith("sk-")) {
    statusDiv.className = "status error";
    statusDiv.textContent = 'API key should start with "sk-".';
    return;
  }

  try {
    // Save to Chrome storage
    await chrome.storage.local.set({ openaiApiKey: apiKey });

    // Show success message
    statusDiv.className = "status success";
    statusDiv.textContent = "API key saved successfully!";

    // Clear the message after 3 seconds
    setTimeout(() => {
      statusDiv.className = "status";
      statusDiv.textContent = "";
    }, 3000);
  } catch (error) {
    console.error("Error saving API key:", error);
    statusDiv.className = "status error";
    statusDiv.textContent = "Error saving API key. Please try again.";
  }
});
