# Forensic audit — v2.0.12

## Requested change

Restore direct photo drag-and-drop from the existing sidebar without changing the visible UI or adding photo overlays.

## Root cause in v2.0.11

v2.0.11 explicitly disabled dragging on every photo card (`draggable=false`) and prevented native image drag events. Therefore direct sidebar photo dragging could not work on any destination site regardless of the destination adapter.

## v2.0.12 repair

- Photo cards are draggable again.
- The image element itself remains non-draggable so Chrome does not drag the remote image URL.
- Drag start writes a private extension marker and records the exact source photo in `chrome.storage.local` as `repPendingPhotoDrag`.
- If the in-memory photo `File` is already prepared, that `File` is also added to `DataTransfer.items`.
- Supported destination pages install a cross-site photo drop assist.
- During the user's real drop, the destination content script prevents browser navigation, finds the nearest compatible file input, downloads/rebuilds the exact source image as a `File`, assigns it through a `DataTransfer`, and fires `input` and `change`.
- Hidden image file inputs are considered; the search is biased toward inputs near the actual drop target and those accepting images/multiple files.
- A custom-uploader fallback dispatches file-backed `dragenter`, `dragover`, and `drop` events on the user's target when no compatible file input accepts the file.
- Drop results are stored as `repLastPhotoDropDiagnostic`; Facebook also mirrors this to `repFacebookLastDropDiagnostic`.

## UI verification

The following files are byte-for-byte unchanged from v2.0.11:

- `popup/index.html`
- `sidepanel/index.html`
- `styles/global.css`
- `styles/overlay.css`

The active UI contains no `File ready`, readiness status, photo number, figcaption, or photo-status overlay. `Copy image` remains the only visible control over each photo.

## Stability constraints retained

- No persistent `all_frames` startup injection was added.
- Popup and side-panel opening behavior are unchanged.
- Existing Copy and Insert text paths remain intact.
- No automatic final submission was added.

## Validation

`npm run check` validates all manifest references and JavaScript syntax.

`npm test` includes regression coverage for:

- manifest/package version agreement
- side-panel startup
- Copy/Insert
- drag source creation
- pending-photo handoff
- real file-input assignment
- custom drop fallback
- absence of extra photo overlays
- paste recovery
- manual final submission boundary
