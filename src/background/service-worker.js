import { Message } from "../lib/messages.js";
import { PLATFORMS, getPlatform, publicPlatform } from "../lib/platforms.js";
import {
  appendPublishResult,
  clearListingData,
  clearPublishResults,
  exportAllData,
  getListingData,
  getPreferences,
  getPublishResults,
  importAllData,
  initializeStorage,
  saveListingData,
  savePreferences
} from "../lib/storage.js";
import { createFormData, sendWithRetry, validateForPlatform } from "../lib/platform-runner.js";

chrome.runtime.onInstalled.addListener(async () => {
  await initializeStorage();
  await createContextMenus();
  await ensureMaintenanceAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await initializeStorage();
  await ensureMaintenanceAlarm();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "rep-extract-realtor" && tab?.id) {
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: Message.EXTRACT_LISTING_DATA });
      if (response?.success && response.listing) await saveListingData(response.listing);
    } catch (error) {
      console.warn("Context extraction failed:", error);
    }
  }
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name !== "rep-maintenance") return;
  const results = await getPublishResults();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = results.filter(item => new Date(item.timestamp || 0).getTime() >= cutoff);
  await chrome.storage.local.set({ publish_results: recent });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  handleMessage(request, sender)
    .then(result => sendResponse({ success: true, ...result }))
    .catch(error => {
      console.error("Extension message failed:", request?.action, error);
      sendResponse({ success: false, error: error?.message || String(error) });
    });
  return true;
});

async function handleMessage(request, sender) {
  switch (request?.action) {
    case Message.LISTING_DATA_EXTRACTED:
    case Message.SAVE_LISTING_DATA: {
      const listing = await saveListingData(request.listing || request.data || {});
      return { listing };
    }
    case Message.GET_LISTING_DATA:
      return { listing: await getListingData() };
    case Message.CLEAR_LISTING_DATA:
      await clearListingData();
      return {};
    case Message.GET_PLATFORMS:
      return { platforms: PLATFORMS.map(publicPlatform) };
    case Message.GET_PLATFORM:
      return { platform: publicPlatform(getPlatform(request.platformId)) };
    case Message.OPEN_SIDE_PANEL:
      return openSidePanel(request, sender);
    case Message.INSERT_INTO_ACTIVE_FIELD:
      return insertIntoActiveField(request);
    case Message.OPEN_PLATFORM:
      return openPlatform(request.platformId, request.active !== false);
    case Message.PREPARE_PLATFORM:
      return preparePlatform(request);
    case Message.FETCH_IMAGE_DATA:
      return fetchImageData(request.url);
    case Message.DOWNLOAD_IMAGES:
      return downloadImages(request.photos || [], request.subfolder || "real-estate-listing", Boolean(request.reveal));
    case Message.GET_PUBLISH_RESULTS:
      return { results: await getPublishResults() };
    case Message.CLEAR_PUBLISH_RESULTS:
      await clearPublishResults();
      return {};
    case Message.GET_PREFERENCES:
      return { preferences: await getPreferences() };
    case Message.SAVE_PREFERENCES:
      return { preferences: await savePreferences(request.preferences || {}) };
    case Message.EXPORT_DATA:
      return { data: await exportAllData() };
    case Message.IMPORT_DATA:
      await importAllData(request.data);
      return {};
    default:
      throw new Error(`Unknown action: ${request?.action || "<missing>"}`);
  }
}

async function createContextMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: "rep-extract-realtor",
    title: "Extract this REALTOR.ca listing",
    contexts: ["page"],
    documentUrlPatterns: ["https://www.realtor.ca/*"]
  });
}

async function ensureMaintenanceAlarm() {
  const existing = await chrome.alarms.get("rep-maintenance");
  if (!existing) chrome.alarms.create("rep-maintenance", { periodInMinutes: 60 * 24 });
}

async function openSidePanel(request, sender) {
  const tabId = request.tabId || sender.tab?.id;
  const tab = tabId ? await chrome.tabs.get(tabId) : null;
  const windowId = request.windowId || tab?.windowId || sender.tab?.windowId;
  if (!windowId) throw new Error("A browser window is required to open the side panel.");
  await chrome.sidePanel.open({ windowId });
  return { tabId: tabId || null, windowId };
}

async function openPlatform(platformId, active = true) {
  const platform = getPlatform(platformId);
  if (!platform) throw new Error(`Unknown platform: ${platformId}`);
  const tab = await chrome.tabs.create({ url: platform.launchUrl, active });
  return { tabId: tab.id, platform: publicPlatform(platform) };
}

async function preparePlatform(request) {
  const platform = getPlatform(request.platformId);
  if (!platform) throw new Error(`Unknown platform: ${request.platformId}`);
  const listing = request.listing ? request.listing : await getListingData();
  if (!listing) throw new Error("No listing is stored. Extract a REALTOR.ca listing first.");

  const missing = validateForPlatform(listing, platform);
  if (missing.length) {
    const result = {
      platform: platform.id,
      status: "needs-review",
      message: `Required listing data is missing: ${missing.join(", ")}`,
      missingFields: missing,
      timestamp: new Date().toISOString()
    };
    await appendPublishResult(result);
    return { result };
  }

  let tabId = request.tabId;
  if (!tabId) {
    const opened = await openPlatform(platform.id, request.active !== false);
    tabId = opened.tabId;
  }
  if (!tabId) throw new Error("Destination tab could not be created.");

  await waitForTabComplete(tabId, 25000);
  const preferences = await getPreferences();
  const formData = createFormData(listing, platform);

  let response;
  try {
    response = await sendWithRetry(tabId, {
      action: Message.PREPARE_PLATFORM,
      platformId: platform.id,
      listing,
      formData,
      options: {
        autoFill: request.autoFill ?? platform.autoFillDefault,
        transferImages: request.transferImages ?? preferences.autoTransferImages,
        fieldDelayMs: preferences.publishingSettings?.fieldDelayMs ?? 120
      }
    }, preferences.publishingSettings);
  } catch (error) {
    response = {
      success: false,
      status: "manual",
      message: "Destination page could not be automated. The listing remains available in the side panel for manual copy/paste.",
      error: error?.message || String(error),
      fields: []
    };
  }

  const result = {
    platform: platform.id,
    status: response?.status || (response?.success ? "prepared" : "manual"),
    message: response?.message || "Prepared for review.",
    fieldResults: response?.fields || [],
    imageResult: response?.imageResult || null,
    tabId,
    timestamp: new Date().toISOString()
  };
  await appendPublishResult(result);
  return { result, tabId };
}

async function waitForTabComplete(tabId, timeoutMs) {
  const tab = await chrome.tabs.get(tabId);
  if (tab.status === "complete") return;
  await new Promise(resolve => {
    let finished = false;
    const complete = () => {
      if (finished) return;
      finished = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") complete();
    };
    const timer = setTimeout(complete, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function fetchImageData(url) {
  if (!/^https?:\/\//i.test(url || "")) throw new Error("Invalid image URL.");
  const response = await fetch(url, { credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error(`Image download failed with HTTP ${response.status}.`);
  const contentType = response.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) throw new Error("The requested URL did not return an image.");
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return { dataUrl: `data:${contentType};base64,${btoa(binary)}`, contentType, size: bytes.length };
}

async function downloadImages(photos, subfolder, reveal = false) {
  const safeFolder = String(subfolder || "real-estate-listing").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "real-estate-listing";
  const downloads = [];
  for (let index = 0; index < photos.length; index += 1) {
    const url = typeof photos[index] === "string" ? photos[index] : photos[index]?.url;
    if (!/^https?:\/\//i.test(url || "")) continue;
    const extension = guessImageExtension(url);
    const id = await chrome.downloads.download({
      url,
      filename: `${safeFolder}/photo-${String(index + 1).padStart(2, "0")}.${extension}`,
      conflictAction: "uniquify",
      saveAs: false
    });
    downloads.push({ id, url });
  }
  let revealed = false;
  if (reveal && downloads.length) {
    try {
      chrome.downloads.show(downloads[downloads.length - 1].id);
      revealed = true;
    } catch (error) {
      console.warn("Could not reveal downloaded photo folder:", error);
    }
  }
  return { downloads, revealed, subfolder: safeFolder };
}

function guessImageExtension(url) {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    const ext = match?.[1]?.toLowerCase();
    return ["jpg", "jpeg", "png", "webp", "gif"].includes(ext) ? ext : "jpg";
  } catch {
    return "jpg";
  }
}


async function insertIntoActiveField(request) {
  const tabId = Number(request?.tabId);
  const value = request?.value == null ? "" : String(request.value);
  if (!Number.isInteger(tabId)) return { success: false, message: "No active destination tab was found." };
  if (!value) return { success: false, message: "That listing field has no value to insert." };

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: "MAIN",
      func: directInsertIntoRememberedField,
      args: [value]
    });

    const successful = (results || []).find(item => item?.result?.success);
    if (successful) {
      const result = successful.result;
      return {
        success: true,
        frameId: successful.frameId,
        method: result.method || "main-world-insert",
        message: result.warning
          ? `Value inserted for review. ${result.warning}`
          : "Value inserted into the selected field for review."
      };
    }

    const reasons = (results || []).map(item => item?.result?.reason).filter(Boolean);
    return {
      success: false,
      reason: reasons[0] || "no-selected-field",
      message: "The extension could not find the field you selected. Click directly inside the destination field, then choose Insert again."
    };
  } catch (error) {
    return {
      success: false,
      reason: "scripting-failed",
      message: `Direct insertion could not run on this page: ${error?.message || String(error)}`
    };
  }
}

function directInsertIntoRememberedField(value) {
  const text = value == null ? "" : String(value);
  const editableSelector = 'input:not([type]),input[type="text"],input[type="search"],input[type="email"],input[type="tel"],input[type="url"],input[type="number"],textarea,select,[contenteditable="true"],[role="textbox"],[role="combobox"]';

  const isEditable = element => {
    if (!(element instanceof Element)) return false;
    try { return element.matches(editableSelector); } catch { return false; }
  };

  const closestEditable = node => {
    if (!(node instanceof Element)) return null;
    if (isEditable(node)) return node;
    try { return node.closest(editableSelector); } catch { return null; }
  };

  const visible = element => {
    if (!element) return false;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  };

  let element = null;
  const marked = document.querySelector('[data-rep-last-editable="true"]');
  if (marked && marked.isConnected && visible(marked)) element = closestEditable(marked);
  if (!element) element = closestEditable(document.activeElement);
  if (!element || !visible(element)) return { success: false, reason: "no-selected-field" };

  try {
    element.scrollIntoView({ block: "center", behavior: "auto" });
    element.focus({ preventScroll: true });
  } catch {
    try { element.focus(); } catch {}
  }

  const dispatch = target => {
    try {
      target.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: text }));
    } catch {
      target.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }
    target.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  };

  if (element instanceof HTMLSelectElement) {
    const desired = text.trim().toLowerCase();
    const option = [...element.options].find(item => {
      const valueText = String(item.value || "").trim().toLowerCase();
      const labelText = String(item.textContent || "").trim().toLowerCase();
      return valueText === desired || labelText === desired || labelText.includes(desired) || desired.includes(labelText);
    });
    if (!option) return { success: false, reason: "select-option-not-found" };
    element.value = option.value;
    dispatch(element);
    return { success: true, method: "select" };
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
    if (descriptor?.set) descriptor.set.call(element, text);
    else element.value = text;
    dispatch(element);
    const retained = String(element.value ?? "");
    const role = element.getAttribute("role") || "";
    const autocomplete = element.getAttribute("aria-autocomplete") || element.getAttribute("autocomplete") || "";
    const isCombobox = role === "combobox" || autocomplete === "list" || autocomplete === "both";
    return {
      success: retained === text || retained.includes(text),
      method: "main-world-native-setter",
      warning: isCombobox ? "This field uses autocomplete; choose the matching suggestion if the site requires one." : ""
    };
  }

  if (element.getAttribute("contenteditable") === "true" || element.getAttribute("role") === "textbox" || element.getAttribute("role") === "combobox") {
    let inserted = false;
    try {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      selection.removeAllRanges();
      selection.addRange(range);
      inserted = Boolean(document.execCommand?.("insertText", false, text));
    } catch {}
    if (!inserted) element.textContent = text;
    dispatch(element);
    const retained = String(element.innerText ?? element.textContent ?? "").trim();
    return {
      success: retained === text.trim() || retained.includes(text.trim()),
      method: "main-world-contenteditable",
      warning: element.getAttribute("role") === "combobox" ? "This field uses autocomplete; choose the matching suggestion if required." : ""
    };
  }

  return { success: false, reason: "unsupported-field" };
}
