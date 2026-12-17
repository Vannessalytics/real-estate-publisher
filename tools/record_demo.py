"""Screenshot the extension's screens holding a sample listing.

  python tools/record_demo.py

REALTOR.ca blocks automated browsers, so this loads a fictional sample listing (made-up address,
agent and MLS number; free CC0 photos from Wikimedia Commons) straight into the extension's storage,
then saves the popup and each side-panel tab. Output goes to out/demo/.
"""
import json
import os
import shutil
import tempfile

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = os.path.join(ROOT, "extension")
OUT = os.path.join(ROOT, "out", "demo")

PHOTOS = [
    "https://upload.wikimedia.org/wikipedia/commons/thumb/d/df/At_Home_%28Unsplash%29.jpg/1280px-At_Home_%28Unsplash%29.jpg",
    "https://upload.wikimedia.org/wikipedia/commons/thumb/2/26/Blue_white_kitchen_interior_%28Unsplash%29.jpg/1280px-Blue_white_kitchen_interior_%28Unsplash%29.jpg",
    "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c3/Budapest_Apartment_%28Unsplash%29.jpg/1280px-Budapest_Apartment_%28Unsplash%29.jpg",
    "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c1/Flat_in_Budapest_%28Unsplash%29.jpg/1280px-Flat_in_Budapest_%28Unsplash%29.jpg",
]

SAMPLE = {
    "source": {"site": "realtor.ca", "url": "https://www.realtor.ca/", "title": "Sample listing"},
    "mlsNumber": "SAMPLE-0001",
    "status": "For sale",
    "price": 649900,
    "bedrooms": 2,
    "bathrooms": 2,
    "squareFootage": 1050,
    "yearBuilt": 2016,
    "parkingSpaces": 1,
    "address": {"street": "123 Example Avenue", "unit": "1204", "city": "Burlington", "province": "ON", "postalCode": "L7S 0A1"},
    "propertyType": {"category": "Residential", "subtype": "Apartment", "style": "Condo", "ownership": "Condominium/Strata"},
    "description": "Sample listing for the demo. Bright two-bedroom corner unit with an open kitchen, in-suite laundry and a south-facing balcony, close to the lake and the GO station.",
    "features": ["Balcony", "In-suite laundry", "Underground parking"],
    "financials": {"taxes": 3890, "taxYear": 2026, "condoFees": 612},
    "utilities": {"heating": "Forced air", "cooling": "Central air"},
    "agent": {"name": "Sample Agent", "brokerage": "Sample Realty Inc.", "phone": "905-555-0100", "email": "agent@example.com"},
    "photos": PHOTOS,
    "metadata": {"extractionMethod": "sample data for the demo"},
}


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    profile = tempfile.mkdtemp(prefix="rep-")
    with sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            profile, headless=False,
            args=["--headless=new", f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"],
            viewport={"width": 420, "height": 900},
        )
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        page = ctx.pages[0] if ctx.pages else ctx.new_page()

        # Store the sample listing exactly the way the extension stores a captured one.
        page.goto(f"chrome-extension://{ext_id}/sidepanel/index.html")
        page.evaluate(
            """async (sample) => {
                const { saveListingData } = await import('/src/lib/storage.js');
                await saveListingData(sample);
            }""",
            SAMPLE,
        )
        page.reload()
        page.wait_for_timeout(2500)
        for tab in ["listing", "platforms", "history"]:
            page.click(f'[data-tab="{tab}"]')
            page.wait_for_timeout(1500)
            page.screenshot(path=os.path.join(OUT, f"panel-{tab}.png"), full_page=True)

        popup = ctx.new_page()
        popup.set_viewport_size({"width": 400, "height": 620})
        popup.goto(f"chrome-extension://{ext_id}/popup/index.html")
        popup.wait_for_timeout(1500)
        popup.screenshot(path=os.path.join(OUT, "popup.png"))

        stored = sw.evaluate("async () => (await chrome.storage.local.get('listing_data')).listing_data")
        with open(os.path.join(OUT, "listing.json"), "w", encoding="utf-8") as fh:
            json.dump(stored, fh, indent=2)
        ctx.close()
    shutil.rmtree(profile, ignore_errors=True)
    print("saved to", OUT)


if __name__ == "__main__":
    main()
