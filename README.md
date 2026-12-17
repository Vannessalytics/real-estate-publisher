# Real Estate Multi-Platform Publisher

A Chrome extension that reads a REALTOR.ca listing once and keeps it in a side panel, so posting the same property on other sites is copy, insert and drag instead of retyping.

Posting one listing to Zillow, Apartments.com, Facebook Marketplace, Royal LePage, RE/MAX and Zolo means typing the same price, address, rooms, description and photos six times. Every retype is a chance for a wrong number.

![The listing workspace with a sample listing](docs/panel-listing.png)

*Shown with a made-up sample listing (fictional address, agent and MLS number; CC0 photos from Wikimedia Commons).*

## What it does

1. **Capture.** On a REALTOR.ca listing, the extension reads price, address, MLS number, rooms, size, taxes, description, agent and every photo into one listing record.
2. **Reuse.** The side panel keeps that record. Every field has **Copy** (for normal paste) and **Insert** (for sites that block paste). **Copy all** gives the whole summary at once.
3. **Photos.** Each photo can be copied as an image, or dragged straight onto the destination site's upload area. **Transfer photos here** and **Download & show folder** cover the sites where dragging isn't possible.
4. **Destinations.** For each of the six sites it can open the site, prepare the visible form, or transfer photos. Each site is labelled honestly: Supported, Limited, Manual, or Supported after activation.

**It never presses a final publish or submit button**, and it does not try to get around any site's login, verification or anti-automation controls. A person reviews and posts.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick this folder (the one with `manifest.json`).

No build step and no outside dependencies.

## Checks

```
npm run check   # manifest references and syntax for every JavaScript file
npm test        # 22 tests: side-panel start-up, copy/insert, photo drag hand-off,
                # file-input assignment, drop fallback, manual-submit boundary and more
```

`tools/record_demo.py` loads the extension into a test browser with the sample listing and saves screenshots of each screen.

## How the photo drag works

Chrome won't carry a file from an extension into another website on its own. So when you start dragging a photo, the extension remembers which photo it is. When you drop it on a supported site, the destination-side script finds the nearest image upload field, rebuilds the photo as a file and hands it to that field. If there's no field, it replays the drop with the file attached. Details are in [docs/FORENSIC-AUDIT.md](docs/FORENSIC-AUDIT.md).

## Files

```
manifest.json                       Manifest V3
src/content/realtor-extractor.js    reads the REALTOR.ca listing
src/content/platform-assistant.js   fills visible fields and handles photo drops on destination sites
src/content/adapters/               one small adapter per destination site
src/background/service-worker.js    storage, opening destinations, photo transfer
src/lib/listing-schema.js           the one listing shape every destination uses
popup/, sidepanel/, styles/         the screens
tests/, scripts/validate.mjs        checks
CHANGELOG.md                        what changed in each version
```
