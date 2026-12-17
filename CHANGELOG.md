# Real Estate Multi-Platform Publisher — v2.0.12

Manifest V3 Chrome extension for extracting REALTOR.ca listing data, keeping a normalized listing in the side panel, and assisting manual entry on supported destination sites.

## v2.0.12 photo drag repair

The visible UI is unchanged from v2.0.11. No new badges, labels, captions, or overlays were added to the photo cards. `Copy image` remains the only photo overlay.

Photo cards are now real drag sources again, but the implementation no longer depends only on Chrome carrying a browser-created `File` into another website. On drag start, the extension records the exact REALTOR.ca photo as a pending photo drag. On a supported destination page, the content script catches the user's real drop and:

1. finds the nearest compatible `input[type="file"]`, including hidden image inputs;
2. rebuilds the REALTOR.ca image as a `File` at drop time;
3. assigns it through a `DataTransfer` and dispatches `input` / `change` events;
4. if no usable file input exists, dispatches a file-backed drop-event fallback to the actual target;
5. records a diagnostic result in `repLastPhotoDropDiagnostic` without adding visible UI.

The sidebar also places the already-prepared `File` in the browser drag payload when available. That is an optimization; the destination-side handoff is the primary path.

## Existing behavior retained

- REALTOR.ca extraction and normalized storage
- Copy and Insert text workflows
- Apartments.com Copy behavior
- Facebook text Insert behavior
- binary `Copy image`
- `Transfer photos here`
- `Download & show folder`
- manual final review/submission
- no automatic final publish/submit action

## Testing

```bash
npm run check
npm test
```

The packaged v2.0.12 source validates all manifest references and JavaScript syntax and includes regression tests for the drag handoff and unchanged photo UI.
