import { Message } from "../src/lib/messages.js";
import { formatAddress } from "../src/lib/listing-schema.js";

const app = document.getElementById("app");
const BUILD_VERSION = chrome.runtime.getManifest().version;
let activeTab = null;
let listing = null;

init().catch(renderFatal);

async function init() {
  [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const response = await chrome.runtime.sendMessage({ action: Message.GET_LISTING_DATA });
  listing = response?.listing || null;
  render();
}

function render() {
  const isRealtor = /^https:\/\/(?:www\.)?realtor\.ca\//i.test(activeTab?.url || "");
  app.innerHTML = `
    <section class="brand-row">
      <div class="brand-mark">RP</div>
      <div>
        <div class="eyebrow">REAL ESTATE WORKFLOW <span class="build-version">v${escapeHtml(BUILD_VERSION)}</span></div>
        <h1>Publisher Assistant</h1>
      </div>
    </section>

    <section class="status-card ${isRealtor ? "status-good" : "status-neutral"}">
      <div class="status-dot"></div>
      <div>
        <strong>${isRealtor ? "REALTOR.ca listing detected" : "Open a REALTOR.ca listing to capture"}</strong>
        <p>${isRealtor ? "Extract the listing into local extension storage." : "Stored listing data remains available while you browse destination sites."}</p>
      </div>
    </section>

    ${listing ? listingSummary(listing) : `<section class="empty-card"><strong>No listing stored</strong><p>Capture a REALTOR.ca listing to begin.</p></section>`}

    <div class="button-stack">
      <button id="extract" class="button button-primary" ${isRealtor ? "" : "disabled"}>Extract current listing</button>
      <button id="panel" class="button button-secondary">Open publisher panel</button>
      ${listing ? `<button id="clear" class="button button-ghost">Clear stored listing</button>` : ""}
    </div>
    <p id="message" class="inline-message" role="status"></p>
  `;

  document.getElementById("extract")?.addEventListener("click", extractCurrent);
  document.getElementById("panel")?.addEventListener("click", openPanel);
  document.getElementById("clear")?.addEventListener("click", clearListing);
}

function listingSummary(value) {
  const address = escapeHtml(formatAddress(value.address) || "Address unavailable");
  const price = value.price != null ? `$${Number(value.price).toLocaleString("en-CA")}` : "Price unavailable";
  return `
    <section class="listing-mini-card">
      <div class="listing-mini-price">${escapeHtml(price)}</div>
      <div class="listing-mini-address">${address}</div>
      <div class="chip-row">
        ${value.mlsNumber ? `<span class="chip">MLS ${escapeHtml(value.mlsNumber)}</span>` : ""}
        ${value.bedrooms != null ? `<span class="chip">${escapeHtml(value.bedrooms)} bd</span>` : ""}
        ${value.bathrooms != null ? `<span class="chip">${escapeHtml(value.bathrooms)} ba</span>` : ""}
        ${value.squareFootage != null ? `<span class="chip">${Number(value.squareFootage).toLocaleString("en-CA")} sq ft</span>` : ""}
      </div>
    </section>`;
}

async function extractCurrent() {
  setBusy(true, "Extracting the listing…");
  try {
    if (!activeTab?.id) throw new Error("No active tab is available.");
    const response = await chrome.tabs.sendMessage(activeTab.id, { action: Message.EXTRACT_LISTING_DATA });
    if (!response?.success || !response.listing) throw new Error(response?.error || "The page did not return listing data.");
    const saved = await chrome.runtime.sendMessage({ action: Message.SAVE_LISTING_DATA, listing: response.listing });
    if (!saved?.success) throw new Error(saved?.error || "The listing could not be saved.");
    listing = saved.listing;
    render();
    setMessage("Listing captured and stored locally.", "success");
  } catch (error) {
    setMessage(error?.message || String(error), "error");
  } finally {
    setBusy(false);
  }
}

async function openPanel() {
  try {
    if (!activeTab?.windowId) throw new Error("No active Chrome window is available.");

    // The manifest already declares sidepanel/index.html as the global default path.
    // Open directly from this click handler so Chrome receives an unbroken user gesture.
    // Awaiting setOptions() before open() can make panel opening less reliable.
    await chrome.sidePanel.open({ windowId: activeTab.windowId });
    window.close();
  } catch (error) {
    setMessage(`Could not open the publisher panel: ${error?.message || String(error)}`, "error");
  }
}

async function clearListing() {
  const response = await chrome.runtime.sendMessage({ action: Message.CLEAR_LISTING_DATA });
  if (!response?.success) return setMessage(response?.error || "Unable to clear listing.", "error");
  listing = null;
  render();
  setMessage("Stored listing cleared.", "success");
}

function setBusy(busy, message = "") {
  const extract = document.getElementById("extract");
  const panel = document.getElementById("panel");
  const clear = document.getElementById("clear");
  if (extract) extract.disabled = busy || !/^https:\/\/(?:www\.)?realtor\.ca\//i.test(activeTab?.url || "");
  if (panel) panel.disabled = busy;
  if (clear) clear.disabled = busy;
  if (message) setMessage(message, "neutral");
}

function setMessage(message, type = "neutral") {
  const element = document.getElementById("message");
  if (!element) return;
  element.textContent = message;
  element.dataset.type = type;
}

function renderFatal(error) {
  app.innerHTML = `<section class="empty-card"><strong>Extension error</strong><p>${escapeHtml(error?.message || String(error))}</p></section>`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]));
}
