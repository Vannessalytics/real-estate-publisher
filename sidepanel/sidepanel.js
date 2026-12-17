import { Message } from "../src/lib/messages.js";
import { formatAddress, getListingField, listingToClipboardText } from "../src/lib/listing-schema.js";

const app = document.getElementById("app");
const BUILD_VERSION = chrome.runtime.getManifest().version;
const state = { listing: null, platforms: [], results: [], preferences: null, activeTab: null, activeSection: "listing" };
const photoFileCache = new Map();
const photoPreparation = new Map();

init().catch(renderFatal);

async function init() {
  const [listingResponse, platformsResponse, resultsResponse, preferencesResponse] = await Promise.all([
    chrome.runtime.sendMessage({ action: Message.GET_LISTING_DATA }),
    chrome.runtime.sendMessage({ action: Message.GET_PLATFORMS }),
    chrome.runtime.sendMessage({ action: Message.GET_PUBLISH_RESULTS }),
    chrome.runtime.sendMessage({ action: Message.GET_PREFERENCES })
  ]);
  [state.activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.listing = listingResponse?.listing || null;
  state.platforms = platformsResponse?.platforms || [];
  state.results = resultsResponse?.results || [];
  state.preferences = preferencesResponse?.preferences || {};
  render();
}

function render() {
  app.innerHTML = `
    <header class="panel-header">
      <div>
        <div class="eyebrow">REAL ESTATE MULTI-PLATFORM PUBLISHER <span class="build-version">v${escapeHtml(BUILD_VERSION)}</span></div>
        <h1>Listing Workspace</h1>
      </div>
      <button id="refresh" class="icon-button" title="Refresh">↻</button>
    </header>
    <nav class="tabbar">
      ${tabButton("listing", "Listing")}
      ${tabButton("platforms", "Platforms")}
      ${tabButton("history", "History")}
    </nav>
    <section id="content"></section>
  `;
  document.getElementById("refresh").addEventListener("click", init);
  for (const button of app.querySelectorAll("[data-tab]")) {
    button.addEventListener("click", () => { state.activeSection = button.dataset.tab; render(); });
  }
  const content = document.getElementById("content");
  if (state.activeSection === "platforms") renderPlatforms(content);
  else if (state.activeSection === "history") renderHistory(content);
  else renderListing(content);
}

function tabButton(id, label) {
  return `<button class="tab-button ${state.activeSection === id ? "active" : ""}" data-tab="${id}">${label}</button>`;
}

function renderListing(content) {
  if (!state.listing) {
    content.innerHTML = `<section class="hero-empty"><div class="empty-icon">⌂</div><h2>No listing captured</h2><p>Open a REALTOR.ca listing and use the extension popup to extract it.</p></section>`;
    return;
  }
  const listing = state.listing;
  const address = formatAddress(listing.address);
  content.innerHTML = `
    <section class="property-hero">
      <div class="hero-topline"><span class="source-pill">${escapeHtml(listing.source?.site || "REALTOR.ca")}</span><span>${escapeHtml(listing.mlsNumber ? `MLS ${listing.mlsNumber}` : "MLS unavailable")}</span></div>
      <div class="property-price">${formatMoney(listing.price)}</div>
      <h2>${escapeHtml(address || "Address unavailable")}</h2>
      <div class="metric-row">
        ${metric("Beds", listing.bedrooms)}${metric("Baths", listing.bathrooms)}${metric("Sq Ft", listing.squareFootage)}${metric("Year", listing.yearBuilt)}
      </div>
    </section>

    <section class="section-card">
      <div class="section-heading"><div><span class="eyebrow">COPY ASSISTANT</span><h3>Listing fields</h3></div><button id="copyAll" class="button button-secondary button-small">Copy all</button></div>
      <p class="field-assist-tip">For normal paste: click <strong>Copy</strong>, click the destination field again, then press Ctrl+V. If the site rejects paste, click the destination field first and use <strong>Insert</strong>.</p>
      <div class="field-list">${fieldRows(listing)}</div>
    </section>

    <section class="section-card">
      <div class="section-heading"><div><span class="eyebrow">DESCRIPTION</span><h3>Public remarks</h3></div><div class="field-actions"><button class="copy-button" data-copy="description">Copy</button><button class="insert-button" data-insert="description">Insert</button></div></div>
      <p class="description-box">${escapeHtml(listing.description || listing.publicRemarks || "No description captured.")}</p>
    </section>

    <section class="section-card">
      <div class="section-heading"><div><span class="eyebrow">MEDIA</span><h3>${listing.photos?.length || 0} captured photos</h3></div>${listing.photos?.length ? `<button id="downloadPhotos" class="button button-secondary button-small">Download & show folder</button>` : ""}</div>
      ${photoGrid(listing.photos || [])}
    </section>

    ${warningBlock(listing.metadata?.warnings || [])}
  `;

  document.getElementById("copyAll")?.addEventListener("click", () => copyText(listingToClipboardText(listing), "Complete listing copied."));
  document.getElementById("downloadPhotos")?.addEventListener("click", downloadPhotos);
  for (const button of content.querySelectorAll("[data-copy]")) button.addEventListener("click", () => copyField(button.dataset.copy));
  for (const button of content.querySelectorAll("[data-insert]")) button.addEventListener("click", () => insertField(button.dataset.insert));
  wirePhotoActions(content, listing.photos || []);
}

function renderPlatforms(content) {
  if (!state.listing) {
    content.innerHTML = `<section class="hero-empty"><h2>Capture a listing first</h2><p>Platform preparation requires stored listing data.</p></section>`;
    return;
  }
  content.innerHTML = `
    <section class="section-intro"><h2>Destination platforms</h2><p>Automation prepares compatible fields and then stops for your review. It never presses a final publish/submit button.</p></section>
    <div class="platform-grid">
      ${state.platforms.map(platformCard).join("")}
    </div>
    <p id="platformMessage" class="inline-message"></p>
  `;
  for (const button of content.querySelectorAll("[data-open-platform]")) {
    button.addEventListener("click", () => openPlatform(button.dataset.openPlatform));
  }
  for (const button of content.querySelectorAll("[data-prepare-platform]")) {
    button.addEventListener("click", () => preparePlatform(button.dataset.preparePlatform));
  }
  for (const button of content.querySelectorAll("[data-prepare-current]")) {
    button.addEventListener("click", () => prepareCurrentPage(button.dataset.prepareCurrent));
  }
  for (const button of content.querySelectorAll("[data-transfer-images]")) {
    button.addEventListener("click", () => transferPhotosToCurrentPage(button.dataset.transferImages));
  }
}

function renderHistory(content) {
  const results = [...state.results].reverse();
  content.innerHTML = `
    <section class="section-heading history-heading"><div><span class="eyebrow">RUN HISTORY</span><h2>Preparation results</h2></div>${results.length ? `<button id="clearHistory" class="button button-ghost button-small">Clear</button>` : ""}</section>
    ${results.length ? `<div class="history-list">${results.map(historyRow).join("")}</div>` : `<section class="hero-empty"><h2>No runs yet</h2><p>Platform preparation results will appear here.</p></section>`}
  `;
  document.getElementById("clearHistory")?.addEventListener("click", clearHistory);
}

function fieldRows(listing) {
  const fields = [
    ["price", "Price", formatMoney(listing.price)],
    ["address", "Address", formatAddress(listing.address)],
    ["mlsNumber", "MLS number", listing.mlsNumber],
    ["bedrooms", "Bedrooms", listing.bedrooms],
    ["bathrooms", "Bathrooms", listing.bathrooms],
    ["squareFootage", "Square footage", listing.squareFootage],
    ["propertyType", "Property type", listing.propertyType?.subtype || listing.propertyType?.category],
    ["yearBuilt", "Year built", listing.yearBuilt],
    ["parkingSpaces", "Parking spaces", listing.parkingSpaces],
    ["financials.taxes", "Property taxes", listing.financials?.taxes != null ? formatMoney(listing.financials.taxes) : ""]
  ];
  return fields.map(([key, label, value]) => `
    <div class="field-row">
      <div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value ?? "Not captured")}</strong></div>
      <div class="field-actions">
        <button class="copy-button" data-copy="${escapeHtml(key)}" ${value === null || value === undefined || value === "" ? "disabled" : ""}>Copy</button>
        <button class="insert-button" data-insert="${escapeHtml(key)}" ${value === null || value === undefined || value === "" ? "disabled" : ""}>Insert</button>
      </div>
    </div>`).join("");
}

function platformCard(platform) {
  const capability = platform.availability || "manual";
  const latest = [...state.results].reverse().find(item => item.platform === platform.id);
  return `
    <article class="platform-card">
      <div class="platform-card-top"><div class="platform-monogram">${escapeHtml(platform.name.slice(0, 1))}</div><div><h3>${escapeHtml(platform.name)}</h3><span class="capability capability-${escapeHtml(capability)}">${escapeHtml(capability.replaceAll("-", " "))}</span></div></div>
      <p>${escapeHtml(platform.notes)}</p>
      ${latest ? `<div class="latest-run"><strong>Last run:</strong> ${escapeHtml(latest.status || "unknown")}</div>` : ""}
      <div class="platform-actions">
        <button class="button button-secondary button-small" data-open-platform="${escapeHtml(platform.id)}">Open site</button>
        <button class="button button-primary button-small" data-prepare-platform="${escapeHtml(platform.id)}">Open + prepare</button>
        <button class="button button-secondary button-small" data-prepare-current="${escapeHtml(platform.id)}">Prepare current page</button>
        <button class="button button-secondary button-small" data-transfer-images="${escapeHtml(platform.id)}">Transfer photos here</button>
      </div>
    </article>`;
}

function historyRow(result) {
  const failures = (result.fieldResults || []).filter(field => !field.success).length;
  const successes = (result.fieldResults || []).filter(field => field.success).length;
  return `
    <article class="history-row">
      <div><strong>${escapeHtml(result.platform || "Platform")}</strong><span>${escapeHtml(new Date(result.timestamp).toLocaleString())}</span></div>
      <div class="history-status">${escapeHtml(result.status || "unknown")}</div>
      <p>${escapeHtml(result.message || "")}</p>
      ${successes || failures ? `<small>${successes} field(s) prepared · ${failures} field(s) not filled</small>` : ""}
    </article>`;
}

async function copyField(field) {
  if (!state.listing) return;
  const raw = getListingField(state.listing, field);
  const value = field === "price" && raw != null ? raw : raw;
  await copyText(value == null ? "" : String(value), `${fieldLabel(field)} copied.`);
}

async function copyText(text, message) {
  const value = text == null ? "" : String(text);
  try {
    await navigator.clipboard.writeText(value);
  } catch (error) {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw error;
  }

  // Clicking the side panel takes browser focus away from the webpage. Ask the
  // destination content script to restore its last editable target when possible.
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await chrome.tabs.sendMessage(tab.id, { action: Message.RESTORE_LAST_EDITABLE_FIELD });
  } catch {
    // Copy must still succeed even when the current tab is not a supported destination.
  }
  toast(message);
}

async function insertField(field) {
  if (!state.listing) return;
  const raw = getListingField(state.listing, field);
  if (raw === null || raw === undefined || raw === "") return toast("That listing field has no value to insert.");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return toast("No active destination tab was found.");

  try {
    const response = await chrome.runtime.sendMessage({
      action: Message.INSERT_INTO_ACTIVE_FIELD,
      tabId: tab.id,
      value: String(raw),
      field
    });
    toast(response?.message || (response?.success ? `${fieldLabel(field)} inserted.` : "The destination field rejected the value."));
  } catch (error) {
    toast("Open a supported destination page, click the field you want to fill, then choose Insert.");
  }
}

async function openPlatform(platformId) {
  setPlatformMessage("Opening destination…", "neutral");
  const response = await chrome.runtime.sendMessage({ action: Message.OPEN_PLATFORM, platformId, active: true });
  setPlatformMessage(response?.success ? "Destination opened. Your listing stays stored in this panel." : response?.error || "Unable to open destination.", response?.success ? "success" : "error");
}

async function preparePlatform(platformId) {
  setPlatformMessage("Opening destination and checking compatible fields…", "neutral");
  const response = await chrome.runtime.sendMessage({ action: Message.PREPARE_PLATFORM, platformId, active: true });
  if (!response?.success) {
    setPlatformMessage(response?.error || "Preparation failed.", "error");
    return;
  }
  state.results.push(response.result);
  setPlatformMessage(response.result?.message || "Destination prepared for review.", response.result?.status === "prepared" ? "success" : "neutral");
}

async function prepareCurrentPage(platformId) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return setPlatformMessage("No active destination tab was found.", "error");
  const platform = state.platforms.find(item => item.id === platformId);
  const hostname = safeHostname(tab.url);
  if (!platform?.hosts?.includes(hostname)) {
    return setPlatformMessage(`The active tab is ${hostname || "not a supported web page"}; open ${platform?.name || platformId} before preparing this page.`, "error");
  }
  setPlatformMessage(`Checking the current ${platform.name} page for compatible editable fields…`, "neutral");
  const response = await chrome.runtime.sendMessage({ action: Message.PREPARE_PLATFORM, platformId, tabId: tab.id, active: true });
  if (!response?.success) return setPlatformMessage(response?.error || "Preparation failed.", "error");
  state.results.push(response.result);
  setPlatformMessage(response.result?.message || "Current page prepared for review.", response.result?.status === "prepared" ? "success" : "neutral");
}

async function transferPhotosToCurrentPage(platformId) {
  if (!state.listing?.photos?.length) return setPlatformMessage("No captured photos are available.", "error");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return setPlatformMessage("No active destination tab was found.", "error");
  const platform = state.platforms.find(item => item.id === platformId);
  const hostname = safeHostname(tab.url);
  if (!platform?.hosts?.includes(hostname)) {
    return setPlatformMessage(`Open ${platform?.name || platformId} in the active tab before transferring photos.`, "error");
  }
  try {
    const response = await chrome.tabs.sendMessage(tab.id, { action: Message.TRANSFER_IMAGES, listing: state.listing, photos: state.listing.photos });
    setPlatformMessage(response?.message || (response?.success ? "Photos attached for review." : "Photo transfer was not available on this page."), response?.success ? "success" : "neutral");
  } catch (error) {
    setPlatformMessage(`Photo transfer could not run on this page: ${error?.message || String(error)}`, "error");
  }
}

async function downloadPhotos() {
  if (!state.listing?.photos?.length) return;
  const folder = state.listing.mlsNumber ? `listing-${state.listing.mlsNumber}` : "real-estate-listing";
  const response = await chrome.runtime.sendMessage({
    action: Message.DOWNLOAD_IMAGES,
    photos: state.listing.photos,
    subfolder: folder,
    reveal: true
  });
  if (!response?.success) return toast(response?.error || "Photos could not be downloaded.");
  const count = response.downloads?.length || 0;
  toast(response.revealed
    ? `${count} photo download(s) started. The photo folder was opened for native drag into Facebook.`
    : `${count} photo download(s) started. Open your Downloads/${folder} folder to drag them into Facebook.`);
}

async function clearHistory() {
  const response = await chrome.runtime.sendMessage({ action: Message.CLEAR_PUBLISH_RESULTS });
  if (!response?.success) return toast(response?.error || "Could not clear history.");
  state.results = [];
  render();
}

function metric(label, value) {
  return `<div class="metric"><strong>${escapeHtml(value ?? "—")}</strong><span>${escapeHtml(label)}</span></div>`;
}

function photoGrid(photos) {
  if (!photos.length) return `<div class="media-empty">No photos were captured.</div>`;
  return `
    <div class="photo-grid">
      ${photos.slice(0, 12).map((photo, index) => {
        const url = photoUrl(photo);
        return `
          <figure class="photo-file-card" data-photo-index="${index}" data-photo-url="${escapeHtml(url)}" draggable="true" aria-label="Listing photo ${index + 1}">
            <img src="${escapeHtml(url)}" alt="Listing photo ${index + 1}" loading="lazy" draggable="false">
            <button class="photo-copy-image" type="button" data-copy-image="${index}" draggable="false" disabled>Copy image</button>
          </figure>`;
      }).join("")}
    </div>
    ${photos.length > 12 ? `<p class="muted">Showing 12 of ${photos.length} captured photos. Use Download & show folder for the complete set.</p>` : ""}`;
}

function wirePhotoActions(root, photos) {
  const cards = [...root.querySelectorAll(".photo-file-card[data-photo-index]")];
  for (const card of cards) {
    const index = Number(card.dataset.photoIndex);
    const photo = photos[index];
    const url = photoUrl(photo);
    card.draggable = Boolean(url);
    const image = card.querySelector("img");
    image?.addEventListener("dragstart", event => event.preventDefault());
    card.addEventListener("dragstart", event => beginPhotoDrag(event, url, index));
    card.addEventListener("dragend", () => endPhotoDrag(url, index));

    const copyImageButton = card.querySelector(`[data-copy-image="${index}"]`);
    copyImageButton?.addEventListener("pointerdown", event => event.stopPropagation());
    copyImageButton?.addEventListener("dragstart", event => event.preventDefault());
    copyImageButton?.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      await copyPhotoAsBinaryImage(url, index);
    });

    preparePhotoFile(url, index, card);
  }
}

async function preparePhotoFile(url, index, card) {
  if (!url) {
    setPhotoCardState(card, "unavailable");
    return;
  }
  if (photoFileCache.has(url)) {
    setPhotoCardState(card, "ready");
    return;
  }
  try {
    let promise = photoPreparation.get(url);
    if (!promise) {
      promise = buildPhotoFile(url, index);
      photoPreparation.set(url, promise);
    }
    const file = await promise;
    photoFileCache.set(url, file);
    setPhotoCardState(card, "ready");
  } catch (error) {
    photoPreparation.delete(url);
    setPhotoCardState(card, "error");
    card.title = error?.message || String(error);
  }
}

async function buildPhotoFile(url, index) {
  const response = await chrome.runtime.sendMessage({ action: Message.FETCH_IMAGE_DATA, url });
  if (!response?.success || !response.dataUrl) throw new Error(response?.error || "Image fetch failed.");
  const dataResponse = await fetch(response.dataUrl);
  if (!dataResponse.ok) throw new Error(`Image conversion failed with HTTP ${dataResponse.status}.`);
  const blob = await dataResponse.blob();
  if (!blob.type.startsWith("image/")) throw new Error("The fetched resource is not an image.");
  const extension = imageExtension(blob.type);
  return new File([blob], photoFilename(index, extension), { type: blob.type, lastModified: Date.now() });
}

function setPhotoCardState(card, stateName) {
  card.dataset.fileState = stateName;
  card.draggable = Boolean(card.dataset.photoUrl);
  card.setAttribute("aria-label", `Listing photo ${Number(card.dataset.photoIndex) + 1}`);
  const copyImageButton = card.querySelector(".photo-copy-image");
  if (copyImageButton) copyImageButton.disabled = stateName !== "ready";
}


function beginPhotoDrag(event, url, index) {
  if (!url || !event.dataTransfer) {
    event.preventDefault();
    return;
  }

  const token = `rep-photo-${Date.now()}-${index}`;
  const payload = {
    kind: "real-estate-publisher-photo",
    version: 1,
    token,
    url,
    index,
    filename: photoFilename(index, imageExtension(photoFileCache.get(url)?.type || "image/jpeg")),
    mlsNumber: state.listing?.mlsNumber || "",
    startedAt: Date.now()
  };

  event.dataTransfer.effectAllowed = "copy";
  try { event.dataTransfer.clearData(); } catch {}
  try { event.dataTransfer.setData("application/x-real-estate-publisher-photo", JSON.stringify(payload)); } catch {}
  try { event.dataTransfer.setData("text/plain", `real-estate-publisher-photo:${token}`); } catch {}

  const file = photoFileCache.get(url);
  if (file) {
    try { event.dataTransfer.items.add(file); } catch {}
  }

  chrome.storage.local.set({ repPendingPhotoDrag: payload }).catch(() => {});
}

function endPhotoDrag(url, index) {
  setTimeout(async () => {
    try {
      const current = await chrome.storage.local.get("repPendingPhotoDrag");
      const pending = current?.repPendingPhotoDrag;
      if (pending?.url === url && Number(pending?.index) === Number(index)) {
        await chrome.storage.local.remove("repPendingPhotoDrag");
      }
    } catch {}
  }, 3000);
}

async function copyPhotoAsBinaryImage(url, index) {
  const file = photoFileCache.get(url);
  if (!file) return;
  if (!globalThis.ClipboardItem || !navigator.clipboard?.write) {
    toast("This Chrome version does not expose binary image clipboard writing here. Use Download photos instead.");
    return;
  }

  try {
    const pngPromise = convertImageFileToPngBlob(file);
    const item = new ClipboardItem({ "image/png": pngPromise });
    await navigator.clipboard.write([item]);
    toast(`Photo ${index + 1} copied as an actual image. Paste it into a compatible photo field.`);
  } catch (error) {
    console.warn("Real Estate Publisher: binary image copy failed", error);
    toast("The browser rejected binary image copy. Use Download photos and Facebook's Add photos picker.");
  }
}

async function convertImageFileToPngBlob(file) {
  if (file.type === "image/png") return file;
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) throw new Error("Canvas 2D context is unavailable.");
    context.drawImage(bitmap, 0, 0);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("PNG conversion returned no data."));
      }, "image/png");
    });
  } finally {
    bitmap.close?.();
  }
}

function photoUrl(photo) {
  return typeof photo === "string" ? photo : photo?.url || "";
}

function photoFilename(index, extension) {
  const mls = String(state.listing?.mlsNumber || "listing").replace(/[^a-z0-9_-]+/gi, "-");
  return `${mls}-photo-${String(index + 1).padStart(2, "0")}.${extension}`;
}

function imageExtension(contentType) {
  const type = String(contentType || "").toLowerCase();
  if (type.includes("png")) return "png";
  if (type.includes("webp")) return "webp";
  if (type.includes("gif")) return "gif";
  if (type.includes("avif")) return "avif";
  return "jpg";
}

function humanFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function warningBlock(warnings) {
  if (!warnings.length) return "";
  return `<section class="warning-card"><strong>Extraction notes</strong><ul>${warnings.map(warning => `<li>${escapeHtml(warning)}</li>`).join("")}</ul></section>`;
}

function formatMoney(value) {
  return value == null ? "Price unavailable" : new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(value);
}

function fieldLabel(field) {
  return field.split(".").at(-1).replace(/([A-Z])/g, " $1").replace(/^./, character => character.toUpperCase());
}

function safeHostname(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
}

function setPlatformMessage(message, type) {
  const element = document.getElementById("platformMessage");
  if (!element) return;
  element.textContent = message;
  element.dataset.type = type;
}

function toast(message) {
  let toast = document.getElementById("rep-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "rep-toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function renderFatal(error) {
  app.innerHTML = `<section class="hero-empty"><h2>Extension error</h2><p>${escapeHtml(error?.message || String(error))}</p></section>`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]));
}
