import { getListingField, validateListing } from "./listing-schema.js";

export function createFormData(listing, platform) {
  const data = {};
  for (const field of platform.supportedFields || []) {
    const value = getListingField(listing, field);
    if (value !== null && value !== undefined && value !== "") {
      const limit = platform.characterLimits?.[field];
      data[field] = typeof value === "string" && Number.isFinite(limit) ? value.slice(0, limit) : value;
    }
  }
  data.source = "real-estate-publisher-extension";
  data.mlsNumber = listing.mlsNumber || "";
  return data;
}

export function validateForPlatform(listing, platform) {
  return validateListing(listing, platform.requiredFields || []);
}

export async function sendWithRetry(tabId, payload, settings = {}) {
  const attempts = Math.max(1, Number(settings.retryAttempts ?? 2) + 1);
  const delay = Math.max(0, Number(settings.retryDelayMs ?? 1200));
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await chrome.tabs.sendMessage(tabId, payload);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw lastError || new Error("Unable to contact the destination page.");
}
