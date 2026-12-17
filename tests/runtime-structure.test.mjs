import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const pkg = JSON.parse(read("package.json"));
const sidepanel = read("sidepanel/sidepanel.js");
const popup = read("popup/popup.js");
const assistant = read("src/content/platform-assistant.js");
const common = read("src/content/adapters/common.js");
const runtimeText = [
  sidepanel,
  popup,
  assistant,
  common,
  read("src/background/service-worker.js"),
  read("styles/global.css"),
  read("popup/index.html"),
  read("sidepanel/index.html")
].join("\n");

test("manifest and package versions match", () => {
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.version, pkg.version);
});

test("photo readiness overlay text is absent from active runtime", () => {
  for (const forbidden of ["File ready", "file ready", '"Ready"', ">Ready<", "preparing file", "Preparing file", "photo-file-status"]) {
    assert.equal(runtimeText.includes(forbidden), false, `Found forbidden readiness UI text: ${forbidden}`);
  }
});

test("loaded build version is visible from manifest in popup and side panel", () => {
  assert.match(sidepanel, /chrome\.runtime\.getManifest\(\)\.version/);
  assert.match(popup, /chrome\.runtime\.getManifest\(\)\.version/);
  assert.match(sidepanel, /build-version/);
  assert.match(popup, /build-version/);
});

test("side panel can open without requiring stored listing data", () => {
  assert.match(popup, /chrome\.sidePanel\.open\(\{ windowId: activeTab\.windowId \}\)/);
  assert.match(popup, /panel\.disabled = busy/);
  assert.doesNotMatch(popup, /panel\.disabled\s*=\s*busy\s*\|\|\s*!listing/);
});

test("copy and on-demand direct insert paths are both present", () => {
  const serviceWorker = read("src/background/service-worker.js");
  const messages = read("src/lib/messages.js");
  assert.ok(manifest.permissions.includes("clipboardWrite"));
  assert.ok(manifest.permissions.includes("scripting"));
  assert.match(sidepanel, /navigator\.clipboard\.writeText/);
  assert.match(sidepanel, /INSERT_INTO_ACTIVE_FIELD/);
  assert.match(messages, /INSERT_INTO_ACTIVE_FIELD/);
  assert.match(serviceWorker, /chrome\.scripting\.executeScript/);
  assert.match(serviceWorker, /target:\s*\{ tabId, allFrames: true \}/);
  assert.match(serviceWorker, /world:\s*"MAIN"/);
  assert.match(serviceWorker, /directInsertIntoRememberedField/);
  assert.match(assistant, /data-rep-last-editable/);
});

test("photo cards support drag handoff without adding visible overlay UI", () => {
  assert.match(sidepanel, /new File\(\[blob\]/);
  assert.match(sidepanel, /class="photo-file-card"[\s\S]*draggable="true"/);
  assert.match(sidepanel, /beginPhotoDrag/);
  assert.match(sidepanel, /application\/x-real-estate-publisher-photo/);
  assert.match(sidepanel, /event\.dataTransfer\.items\.add\(file\)/);
  assert.match(sidepanel, /repPendingPhotoDrag/);
  assert.doesNotMatch(sidepanel, /<figcaption>/);
  assert.doesNotMatch(sidepanel, /photo-number/);
});

test("binary image copy and direct file-input transfer verify real data", () => {
  assert.match(sidepanel, /new ClipboardItem\(\{ "image\/png": pngPromise \}\)/);
  assert.match(sidepanel, /navigator\.clipboard\.write\(\[item\]\)/);
  assert.match(common, /input\.files = transfer\.files/);
  assert.match(common, /const assignedCount = input\.files\?\.length \|\| 0/);
  assert.match(common, /file-input-empty-after-assignment/);
});


test("drop assist targets real file inputs and has a custom-uploader fallback", () => {
  assert.match(common, /findFileInputNearTarget/);
  assert.match(common, /buildImageFiles/);
  assert.match(common, /assignFilesToInput/);
  assert.match(common, /dispatchImagesToDropTarget/);
  assert.match(common, /new DragEvent\("drop"/);
});

test("cross-site photo drop assist is present and keeps Facebook diagnostics", () => {
  assert.match(assistant, /installPhotoDropAssist/);
  assert.match(assistant, /repPendingPhotoDrag/);
  assert.match(assistant, /findFileInputNearTarget/);
  assert.match(assistant, /dispatchImagesToDropTarget/);
  assert.match(assistant, /Real Estate Publisher: photo drop diagnostic/);
  assert.match(assistant, /repFacebookLastDropDiagnostic/);
  assert.match(assistant, /incomingFileCount/);
  assert.match(assistant, /eventTrusted/);
});

test("old broken injection paths are absent from runnable manifest", () => {
  const manifestText = read("manifest.json");
  assert.equal(manifestText.includes("content-filler.js"), false);
  assert.equal(manifestText.includes("content-realtor.js"), false);
  assert.match(manifestText, /src\/content\/realtor-extractor\.js/);
  assert.match(manifestText, /src\/content\/platform-assistant\.js/);
});

test("both extension pages load the shared stylesheet", () => {
  assert.match(read("popup/index.html"), /\.\.\/styles\/global\.css/);
  assert.match(read("sidepanel/index.html"), /\.\.\/styles\/global\.css/);
});

test("runtime contains no automatic final-submit action", () => {
  assert.equal(runtimeText.includes("SUBMIT_FORM"), false);
  assert.equal(runtimeText.includes("Successfully published"), false);
  assert.equal(runtimeText.includes("Your listing is now live"), false);
});


test("photo cards expose only Copy image as an overlay control", () => {
  assert.match(sidepanel, /photo-copy-image/);
  assert.doesNotMatch(sidepanel, /<figcaption>/);
  assert.doesNotMatch(sidepanel, /photo-number/);
  assert.doesNotMatch(read("styles/global.css"), /\.photo-number/);
  assert.doesNotMatch(read("styles/global.css"), /photo-file-card figcaption/);
});

test("paste recovery is installed on supported destination pages", () => {
  assert.match(assistant, /installPasteAssist/);
  assert.match(assistant, /addEventListener\("paste"/);
  assert.match(assistant, /event\.clipboardData\.getData\("text\/plain"\)/);
  assert.match(assistant, /repLastPasteDiagnostic/);
  assert.match(assistant, /insertFromPaste/);
});

test("editable target resolution supports nested React and contenteditable markup", () => {
  assert.match(common, /editableElementFrom/);
  assert.match(common, /node\.closest\(selector\)/);
  assert.match(common, /role=\"textbox\"/);
  assert.match(common, /contenteditable=\"true\"/);
});


test("native Facebook photo handoff downloads and reveals files", () => {
  const serviceWorker = read("src/background/service-worker.js");
  assert.match(sidepanel, /Download & show folder/);
  assert.match(sidepanel, /reveal:\s*true/);
  assert.match(serviceWorker, /chrome\.downloads\.show\(/);
  assert.match(serviceWorker, /return \{ downloads, revealed, subfolder: safeFolder \}/);
});

test("copy path attempts to restore the destination edit target", () => {
  assert.match(sidepanel, /RESTORE_LAST_EDITABLE_FIELD/);
  assert.match(assistant, /RESTORE_LAST_EDITABLE_FIELD/);
  assert.match(assistant, /restoreLastEditableField/);
});


test("destination coverage includes authenticated subdomains without startup all-frame injection", () => {
  const manifestText = read("manifest.json");
  assert.match(manifestText, /https:\/\/\*\.apartments\.com\/\*/);
  assert.match(manifestText, /https:\/\/\*\.facebook\.com\/marketplace\/\*/);
  assert.equal(manifestText.includes('"all_frames"'), false);
  assert.equal(manifestText.includes('"match_about_blank"'), false);
  assert.equal(manifestText.includes('"match_origin_as_fallback"'), false);
});
