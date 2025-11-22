// Update toggle button appearance
function updateToggleButton(isEnabled) {
  const toggleButton = document.getElementById("enabledToggle");
  const toggleText = document.getElementById("toggleText");

  if (isEnabled) {
    toggleButton.classList.add("enabled");
    toggleText.textContent = "✓ Enabled";
  } else {
    toggleButton.classList.remove("enabled");
    toggleText.textContent = "✗ Disabled";
  }
}

// Update token usage display
async function updateTokenUsage() {
  try {
    const result = await chrome.storage.local.get([
      "totalTokens",
      "totalPromptTokens",
      "totalCompletionTokens",
    ]);
    
    const total = result.totalTokens || 0;
    const prompt = result.totalPromptTokens || 0;
    const completion = result.totalCompletionTokens || 0;
    
    document.getElementById("totalTokens").textContent = total.toLocaleString();
    document.getElementById("promptTokens").textContent = prompt.toLocaleString();
    document.getElementById("completionTokens").textContent = completion.toLocaleString();
  } catch (error) {
    console.error("Error loading token usage:", error);
  }
}

// Load existing settings when popup opens
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const result = await chrome.storage.local.get([
      "openaiApiKey",
      "extensionEnabled",
      "spamAction",
    ]);
    
    // Load and display token usage
    await updateTokenUsage();

    // Load API key
    if (result.openaiApiKey) {
      document.getElementById("apiKey").value = result.openaiApiKey;
    }

    // Load enabled state (default to true if not set)
    const isEnabled = result.extensionEnabled !== false; // Default to true
    updateToggleButton(isEnabled);

    // Load spam action (default to "delete" if not set)
    const spamAction = result.spamAction || "delete";
    if (spamAction === "highlight") {
      document.getElementById("spamActionHighlight").checked = true;
    } else {
      document.getElementById("spamActionDelete").checked = true;
    }

    // Handle toggle button click
    document.getElementById("enabledToggle").addEventListener("click", async () => {
  try {
    const result = await chrome.storage.local.get(["extensionEnabled"]);
    const currentState = result.extensionEnabled !== false; // Default to true
    const newState = !currentState;

    await chrome.storage.local.set({ extensionEnabled: newState });
    updateToggleButton(newState);

    // Notify content scripts of the change
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, {
          action: "toggleExtension",
          enabled: newState,
        });
      }
    });
    } catch (error) {
      console.error("Error toggling extension:", error);
    }
    });

    // Handle spam action change
    document.querySelectorAll('input[name="spamAction"]').forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        try {
          await chrome.storage.local.set({ spamAction: e.target.value });
          
          // Notify content scripts of the change
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
              chrome.tabs.sendMessage(tabs[0].id, {
                action: "spamActionChanged",
                spamAction: e.target.value,
              });
            }
          });
        } catch (error) {
          console.error("Error saving spam action:", error);
        }
      });
    });
  } catch (error) {
    console.error("Error loading settings:", error);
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
