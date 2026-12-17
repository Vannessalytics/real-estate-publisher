import { normalizeListing } from "./listing-schema.js";

export const StorageKey = Object.freeze({
  LISTING_DATA: "listing_data",
  PUBLISH_RESULTS: "publish_results",
  USER_PREFERENCES: "user_preferences",
  ACTIVE_PLATFORMS: "active_platforms"
});

export const DEFAULT_PREFERENCES = Object.freeze({
  defaultPlatforms: ["apartments", "zillow", "facebook"],
  autoFillEnabled: true,
  autoTransferImages: false,
  notificationsEnabled: true,
  theme: "auto",
  publishingSettings: {
    retryAttempts: 2,
    retryDelayMs: 1200,
    fieldDelayMs: 120,
    pageReadyTimeoutMs: 20000
  }
});

export async function saveListingData(listing) {
  const normalized = normalizeListing(listing);
  await chrome.storage.local.set({ [StorageKey.LISTING_DATA]: normalized });
  return normalized;
}

export async function getListingData() {
  const result = await chrome.storage.local.get(StorageKey.LISTING_DATA);
  return result[StorageKey.LISTING_DATA] ? normalizeListing(result[StorageKey.LISTING_DATA]) : null;
}

export async function clearListingData() {
  await chrome.storage.local.remove(StorageKey.LISTING_DATA);
}

export async function getPublishResults() {
  const result = await chrome.storage.local.get(StorageKey.PUBLISH_RESULTS);
  return Array.isArray(result[StorageKey.PUBLISH_RESULTS]) ? result[StorageKey.PUBLISH_RESULTS] : [];
}

export async function appendPublishResult(entry) {
  const results = await getPublishResults();
  results.push({ ...entry, timestamp: entry.timestamp || new Date().toISOString() });
  const trimmed = results.slice(-100);
  await chrome.storage.local.set({ [StorageKey.PUBLISH_RESULTS]: trimmed });
  return trimmed;
}

export async function clearPublishResults() {
  await chrome.storage.local.remove(StorageKey.PUBLISH_RESULTS);
}

export async function getPreferences() {
  const result = await chrome.storage.local.get(StorageKey.USER_PREFERENCES);
  return deepMerge(structuredClone(DEFAULT_PREFERENCES), result[StorageKey.USER_PREFERENCES] || {});
}

export async function savePreferences(preferences) {
  const merged = deepMerge(structuredClone(DEFAULT_PREFERENCES), preferences || {});
  await chrome.storage.local.set({ [StorageKey.USER_PREFERENCES]: merged });
  return merged;
}

export async function initializeStorage() {
  const preferences = await getPreferences();
  await chrome.storage.local.set({ [StorageKey.USER_PREFERENCES]: preferences });
}

export async function exportAllData() {
  return chrome.storage.local.get();
}

export async function importAllData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Import data must be an object.");
  await chrome.storage.local.set(data);
}

function deepMerge(target, source) {
  for (const [key, value] of Object.entries(source || {})) {
    if (value && typeof value === "object" && !Array.isArray(value) && target[key] && typeof target[key] === "object") {
      target[key] = deepMerge({ ...target[key] }, value);
    } else {
      target[key] = value;
    }
  }
  return target;
}
