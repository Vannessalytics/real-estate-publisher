(() => {
  const ACTION_EXTRACT = "EXTRACT_LISTING_DATA";
  const ACTION_SAVE = "LISTING_DATA_EXTRACTED";

  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request?.action !== ACTION_EXTRACT) return;
    extractListing()
      .then(listing => sendResponse({ success: true, listing }))
      .catch(error => sendResponse({ success: false, error: error?.message || String(error) }));
    return true;
  });

  async function extractListing() {
    const warnings = [];
    const sources = {
      jsonLd: collectJsonLd(),
      scriptObjects: collectEmbeddedJsonObjects(),
      dom: collectDomHints()
    };

    const listing = createEmptyListing();
    listing.source.site = "REALTOR.ca";
    listing.source.url = location.href;
    listing.source.capturedAt = new Date().toISOString();
    listing.source.title = cleanText(document.title);
    listing.metadata.extractionMethod = "realtor-multi-source-v2";

    const jsonCandidates = [...sources.jsonLd, ...sources.scriptObjects];
    const flattened = jsonCandidates.flatMap(value => flattenObjects(value));

    listing.price = firstNumber([
      sources.dom.price,
      findValue(flattened, ["price", "listPrice", "askingPrice", "unformattedPrice"]),
      meta("product:price:amount"),
      meta("og:price:amount")
    ]);

    listing.mlsNumber = firstText([
      sources.dom.mlsNumber,
      findValue(flattened, ["mlsNumber", "mls", "mlsId", "listingId", "listingID", "referenceNumber"]),
      extractTextMatch(/MLS(?:®|&reg;)?\s*(?:Number|#|No\.?|ID)?\s*:?\s*([A-Z0-9-]{5,})/i, 1)
    ]);

    listing.bedrooms = firstNumber([
      sources.dom.bedrooms,
      findValue(flattened, ["bedrooms", "bedroomTotal", "beds", "bedroomsTotal"]),
      extractTextMatch(/(\d+(?:\.\d+)?)\s*(?:bedrooms?|beds?)\b/i, 1)
    ]);

    listing.bathrooms = firstNumber([
      sources.dom.bathrooms,
      findValue(flattened, ["bathrooms", "bathroomTotal", "baths", "bathroomsTotal"]),
      extractTextMatch(/(\d+(?:\.\d+)?)\s*(?:bathrooms?|baths?)\b/i, 1)
    ]);

    listing.squareFootage = firstNumber([
      sources.dom.squareFootage,
      findValue(flattened, ["squareFootage", "livingArea", "sizeInterior", "interiorSize", "floorSize"]),
      extractTextMatch(/([\d,]+)\s*(?:square\s*feet|sq\.?\s*ft\.?|ft²)/i, 1)
    ]);

    listing.yearBuilt = firstNumber([
      sources.dom.yearBuilt,
      findValue(flattened, ["yearBuilt", "constructionDate"]),
      extractLabelValue(["Year Built", "Built in"])
    ]);

    listing.parkingSpaces = firstNumber([
      sources.dom.parkingSpaces,
      findValue(flattened, ["parkingSpaces", "totalParkingSpaces", "parkingTotal"]),
      extractLabelValue(["Parking", "Total Parking Spaces"])
    ]);

    const address = extractAddress(flattened, sources.dom);
    Object.assign(listing.address, address);

    listing.description = firstText([
      sources.dom.description,
      findValue(flattened, ["description", "publicRemarks", "remarks", "listingDescription"]),
      meta("description"),
      meta("og:description")
    ]);
    listing.publicRemarks = listing.description;

    listing.propertyType.subtype = firstText([
      sources.dom.propertyType,
      findValue(flattened, ["propertyType", "buildingType", "type", "propertySubType"]),
      extractLabelValue(["Property Type", "Building Type"])
    ]);
    listing.propertyType.style = firstText([
      findValue(flattened, ["style", "architecturalStyle"]),
      extractLabelValue(["Architectural Style", "Style"])
    ]);
    listing.propertyType.ownership = firstText([
      findValue(flattened, ["ownershipType", "ownership"]),
      extractLabelValue(["Ownership Type", "Ownership"])
    ]);

    listing.financials.taxes = firstNumber([
      sources.dom.taxes,
      findValue(flattened, ["taxes", "annualTaxAmount", "propertyTaxes"]),
      extractLabelValue(["Property Taxes", "Annual Property Taxes", "Taxes"])
    ]);
    listing.financials.taxYear = firstNumber([
      findValue(flattened, ["taxYear"]),
      extractLabelValue(["Tax Year"])
    ]);
    listing.financials.maintenance = firstNumber([
      findValue(flattened, ["maintenanceFee", "maintenanceFees"]),
      extractLabelValue(["Maintenance Fee", "Maintenance Fees"])
    ]);
    listing.financials.condoFees = firstNumber([
      findValue(flattened, ["condoFee", "condoFees", "associationFee"]),
      extractLabelValue(["Condo Fee", "Condo Fees"])
    ]);

    listing.features = uniqueText([
      ...toArray(findValue(flattened, ["features", "propertyFeatures", "buildingFeatures"])),
      ...sources.dom.features
    ]);
    listing.amenities = uniqueText([
      ...toArray(findValue(flattened, ["amenities", "communityFeatures"])),
      ...sources.dom.amenities
    ]);

    listing.agent.name = firstText([
      sources.dom.agentName,
      findValue(flattened, ["agentName", "salespersonName", "realtorName", "name"])
    ]);
    listing.agent.brokerage = firstText([
      sources.dom.brokerage,
      findValue(flattened, ["brokerageName", "organizationName", "brokerage"])
    ]);
    listing.agent.phone = firstText([
      sources.dom.agentPhone,
      findValue(flattened, ["phone", "telephone", "agentPhone"])
    ]);

    listing.photos = extractPhotos(flattened);

    if (!listing.price) warnings.push("Price was not found.");
    if (!listing.address.street) warnings.push("Street address was not found.");
    if (!listing.mlsNumber) warnings.push("MLS number was not found.");
    if (!listing.photos.length) warnings.push("No listing photos were found.");
    listing.metadata.warnings = warnings;
    listing.metadata.rawHints = {
      jsonLdCount: sources.jsonLd.length,
      embeddedObjectCount: sources.scriptObjects.length,
      photoCount: listing.photos.length
    };

    validateReasonableValues(listing, warnings);
    return listing;
  }

  function createEmptyListing() {
    return {
      schemaVersion: 2,
      source: { site: "", url: "", capturedAt: "", title: "" },
      mlsNumber: "",
      status: "",
      price: null,
      bedrooms: null,
      bathrooms: null,
      squareFootage: null,
      yearBuilt: null,
      parkingSpaces: null,
      address: { street: "", unit: "", city: "", province: "", postalCode: "", country: "Canada", latitude: null, longitude: null },
      propertyType: { category: "", subtype: "", style: "", ownership: "" },
      description: "",
      publicRemarks: "",
      features: [],
      amenities: [],
      rooms: [],
      financials: { taxes: null, taxYear: null, maintenance: null, condoFees: null },
      lot: { width: null, depth: null, sizeText: "" },
      utilities: { heating: "", cooling: "", water: "", sewer: "" },
      agent: { name: "", brokerage: "", phone: "", email: "" },
      photos: [],
      metadata: { extractionMethod: "", warnings: [], rawHints: {} }
    };
  }

  function collectJsonLd() {
    const results = [];
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      const raw = script.textContent?.trim();
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) results.push(...parsed);
        else results.push(parsed);
      } catch {
        // Ignore invalid JSON-LD emitted by third-party widgets.
      }
    }
    return results;
  }

  function collectEmbeddedJsonObjects() {
    const results = [];
    const scriptSelectors = [
      'script[type="application/json"]',
      'script#__NEXT_DATA__',
      'script[id*="state" i]',
      'script[id*="data" i]'
    ];
    for (const script of document.querySelectorAll(scriptSelectors.join(","))) {
      const raw = script.textContent?.trim();
      if (!raw || raw.length < 2) continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") results.push(parsed);
      } catch {
        // Only strict JSON is parsed; executable page scripts are intentionally ignored.
      }
    }
    return results;
  }

  function collectDomHints() {
    return {
      price: firstTextFromSelectors([
        '[data-testid*="price" i]',
        '[class*="price" i]',
        '[id*="price" i]'
      ]),
      mlsNumber: firstTextFromSelectors([
        '[data-testid*="mls" i]',
        '[class*="mls" i]',
        '[id*="mls" i]'
      ]),
      bedrooms: firstTextFromSelectors([
        '[data-testid*="bed" i]',
        '[class*="bed" i]'
      ]),
      bathrooms: firstTextFromSelectors([
        '[data-testid*="bath" i]',
        '[class*="bath" i]'
      ]),
      squareFootage: firstTextFromSelectors([
        '[data-testid*="sqft" i]',
        '[data-testid*="square" i]',
        '[class*="sqft" i]',
        '[class*="square" i]'
      ]),
      yearBuilt: extractLabelValue(["Year Built", "Built in"]),
      parkingSpaces: extractLabelValue(["Parking", "Total Parking Spaces"]),
      propertyType: extractLabelValue(["Property Type", "Building Type"]),
      taxes: extractLabelValue(["Property Taxes", "Annual Property Taxes", "Taxes"]),
      description: extractSectionText(["Listing Description", "Description", "Public Remarks"]),
      addressText: firstTextFromSelectors([
        'h1',
        '[data-testid*="address" i]',
        '[class*="address" i]'
      ]),
      cityText: "",
      features: extractListFollowingHeadings(["Features", "Property Features", "Building Features"]),
      amenities: extractListFollowingHeadings(["Amenities", "Community Features"]),
      agentName: firstTextFromSelectors(['[class*="realtor" i] [class*="name" i]', '[class*="agent" i] [class*="name" i]']),
      brokerage: firstTextFromSelectors(['[class*="brokerage" i]', '[class*="office" i]']),
      agentPhone: firstTextFromSelectors(['a[href^="tel:"]'])
    };
  }

  function flattenObjects(value, seen = new WeakSet(), depth = 0) {
    if (!value || typeof value !== "object" || depth > 8) return [];
    if (seen.has(value)) return [];
    seen.add(value);
    const output = [value];
    for (const child of Object.values(value)) {
      if (child && typeof child === "object") output.push(...flattenObjects(child, seen, depth + 1));
    }
    return output;
  }

  function findValue(objects, keys) {
    const normalizedKeys = keys.map(key => key.toLowerCase());
    for (const object of objects) {
      if (!object || typeof object !== "object" || Array.isArray(object)) continue;
      for (const [key, value] of Object.entries(object)) {
        if (normalizedKeys.includes(key.toLowerCase()) && isUseful(value)) return value;
      }
    }
    return null;
  }

  function extractAddress(objects, dom) {
    const postalRegex = /\b([A-Z]\d[A-Z])\s?(\d[A-Z]\d)\b/i;
    const addressObjects = [];
    for (const object of objects) {
      if (!object || typeof object !== "object" || Array.isArray(object)) continue;
      const keys = Object.keys(object).map(key => key.toLowerCase());
      if (keys.some(key => ["streetaddress", "addresslocality", "addressregion", "postalcode"].includes(key))) addressObjects.push(object);
      if (object.address && typeof object.address === "object") addressObjects.push(object.address);
    }

    const address = { street: "", unit: "", city: "", province: "", postalCode: "", country: "Canada", latitude: null, longitude: null };
    for (const object of addressObjects) {
      address.street ||= cleanText(object.streetAddress || object.street || object.addressLine1 || object.address1);
      address.unit ||= cleanText(object.unit || object.unitNumber || object.addressLine2 || object.address2);
      address.city ||= cleanText(object.addressLocality || object.city || object.municipality);
      address.province ||= cleanText(object.addressRegion || object.province || object.state);
      address.postalCode ||= cleanText(object.postalCode || object.zip || object.zipCode);
      address.country = cleanText(object.addressCountry || object.country) || address.country;
    }

    const text = cleanText(dom.addressText) || extractLikelyAddressText();
    if (!address.postalCode) {
      const postal = text.match(postalRegex);
      if (postal) address.postalCode = `${postal[1].toUpperCase()} ${postal[2].toUpperCase()}`;
    }

    if (!address.street || !address.city) {
      const parsed = parseCanadianAddress(text);
      address.street ||= parsed.street;
      address.city ||= parsed.city;
      address.province ||= parsed.province;
      address.postalCode ||= parsed.postalCode;
    }

    const geo = objects.find(object => object?.latitude != null && object?.longitude != null);
    if (geo) {
      address.latitude = firstNumber([geo.latitude]);
      address.longitude = firstNumber([geo.longitude]);
    }
    return address;
  }

  function extractLikelyAddressText() {
    const h1 = cleanText(document.querySelector("h1")?.textContent);
    const body = cleanText(document.body?.innerText);
    if (h1 && /\d/.test(h1)) return h1;
    const postalMatch = body.match(/([^\n]{3,100}\n[^\n]{2,80}\s+[A-Z]\d[A-Z]\s?\d[A-Z]\d)/i);
    return postalMatch?.[1]?.replace(/\n+/g, ", ") || "";
  }

  function parseCanadianAddress(value) {
    const text = cleanText(value).replace(/\s+/g, " ");
    const postalMatch = text.match(/\b([A-Z]\d[A-Z])\s?(\d[A-Z]\d)\b/i);
    const postalCode = postalMatch ? `${postalMatch[1].toUpperCase()} ${postalMatch[2].toUpperCase()}` : "";
    const withoutPostal = postalCode ? text.replace(postalMatch[0], "").replace(/[,\s]+$/, "") : text;
    const parts = withoutPostal.split(",").map(cleanText).filter(Boolean);
    const provinceNames = /(Ontario|ON|Quebec|QC|British Columbia|BC|Alberta|AB|Manitoba|MB|Saskatchewan|SK|Nova Scotia|NS|New Brunswick|NB|Newfoundland(?: and Labrador)?|NL|Prince Edward Island|PE|Northwest Territories|NT|Nunavut|NU|Yukon|YT)/i;
    let province = "";
    let city = "";
    let street = parts[0] || "";
    if (parts.length >= 2) city = parts[1];
    if (parts.length >= 3) province = parts[2].match(provinceNames)?.[0] || parts[2];
    if (!province) province = withoutPostal.match(provinceNames)?.[0] || "";
    return { street, city, province, postalCode };
  }

  function extractPhotos(objects) {
    const urls = new Set();
    const add = value => {
      if (typeof value !== "string") return;
      const url = value.trim();
      if (!/^https?:\/\//i.test(url)) return;
      if (/\.(?:svg|gif)(?:\?|$)/i.test(url)) return;
      if (/logo|avatar|icon|sprite/i.test(url)) return;
      urls.add(url.replace(/&amp;/g, "&"));
    };

    for (const image of document.querySelectorAll("img")) {
      add(image.currentSrc);
      add(image.src);
      const srcset = image.getAttribute("srcset");
      if (srcset) {
        for (const candidate of srcset.split(",")) add(candidate.trim().split(/\s+/)[0]);
      }
    }

    for (const object of objects) {
      for (const [key, value] of Object.entries(object || {})) {
        if (!/(photo|image|media|picture)/i.test(key)) continue;
        if (typeof value === "string") add(value);
        if (Array.isArray(value)) {
          for (const item of value) {
            if (typeof item === "string") add(item);
            else if (item && typeof item === "object") add(item.url || item.src || item.href || item.contentUrl);
          }
        }
        if (value && typeof value === "object" && !Array.isArray(value)) add(value.url || value.src || value.href || value.contentUrl);
      }
    }

    const ogImage = meta("og:image");
    if (ogImage) add(ogImage);
    return [...urls].slice(0, 80).map((url, index) => ({
      id: `photo_${index + 1}`,
      url,
      caption: "",
      order: index,
      isMain: index === 0
    }));
  }

  function extractLabelValue(labels) {
    const normalizedLabels = labels.map(label => label.toLowerCase());
    const candidates = [...document.querySelectorAll("dt,th,label,strong,b,span,div,p")];
    for (const node of candidates) {
      const own = cleanText(node.textContent);
      if (!own || own.length > 80) continue;
      const lower = own.replace(/:$/, "").toLowerCase();
      if (!normalizedLabels.some(label => lower === label || lower.startsWith(`${label}:`))) continue;
      const sibling = node.nextElementSibling;
      if (sibling) {
        const value = cleanText(sibling.textContent);
        if (value && value !== own) return value;
      }
      const parentText = cleanText(node.parentElement?.textContent);
      if (parentText && parentText !== own) return parentText.replace(own, "").replace(/^\s*:\s*/, "").trim();
    }
    return "";
  }

  function extractSectionText(headings) {
    const normalized = headings.map(item => item.toLowerCase());
    const nodes = [...document.querySelectorAll("h1,h2,h3,h4,h5,strong")];
    for (const heading of nodes) {
      const title = cleanText(heading.textContent).toLowerCase();
      if (!normalized.some(label => title.includes(label))) continue;
      let cursor = heading.nextElementSibling;
      const chunks = [];
      while (cursor && !/^H[1-5]$/.test(cursor.tagName) && chunks.join(" ").length < 6000) {
        const value = cleanText(cursor.textContent);
        if (value) chunks.push(value);
        cursor = cursor.nextElementSibling;
      }
      if (chunks.length) return chunks.join("\n");
    }
    return "";
  }

  function extractListFollowingHeadings(headings) {
    const section = extractSectionText(headings);
    if (!section) return [];
    return section.split(/\n|•|\||;/).map(cleanText).filter(value => value.length > 1 && value.length < 160).slice(0, 80);
  }

  function firstTextFromSelectors(selectors) {
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        const value = cleanText(node.textContent || node.getAttribute?.("content") || "");
        if (value) return value;
      }
    }
    return "";
  }

  function meta(name) {
    return cleanText(document.querySelector(`meta[property="${cssEscape(name)}"],meta[name="${cssEscape(name)}"]`)?.content);
  }

  function cssEscape(value) {
    return String(value).replace(/(["\\])/g, "\\$1");
  }

  function extractTextMatch(regex, group = 0) {
    const text = document.body?.innerText || "";
    return text.match(regex)?.[group] || "";
  }

  function firstText(values) {
    for (const value of values) {
      if (Array.isArray(value)) {
        const candidate = value.map(cleanText).find(Boolean);
        if (candidate) return candidate;
      }
      if (typeof value === "object" && value) continue;
      const candidate = cleanText(value);
      if (candidate) return candidate;
    }
    return "";
  }

  function firstNumber(values) {
    for (const value of values) {
      const candidate = numberFrom(value);
      if (candidate !== null) return candidate;
    }
    return null;
  }

  function numberFrom(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (value == null) return null;
    if (typeof value === "object") {
      if (typeof value.value === "number" || typeof value.value === "string") return numberFrom(value.value);
      if (typeof value.amount === "number" || typeof value.amount === "string") return numberFrom(value.amount);
      return null;
    }
    const match = String(value).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  }

  function cleanText(value) {
    return typeof value === "string" ? value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim() : "";
  }

  function uniqueText(values) {
    return [...new Set(values.flatMap(toArray).map(value => cleanText(typeof value === "object" ? value?.name || value?.value || "" : value)).filter(Boolean))];
  }

  function toArray(value) {
    if (Array.isArray(value)) return value;
    if (value == null) return [];
    if (typeof value === "string") return value.split(/,|;|\|/).map(cleanText).filter(Boolean);
    if (typeof value === "object") return Object.values(value);
    return [value];
  }

  function isUseful(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    return true;
  }

  function validateReasonableValues(listing, warnings) {
    if (listing.price != null && (listing.price < 1000 || listing.price > 200000000)) {
      warnings.push(`Extracted price ${listing.price} was outside the expected range and was cleared.`);
      listing.price = null;
    }
    if (listing.bedrooms != null && (listing.bedrooms < 0 || listing.bedrooms > 50)) {
      warnings.push("Bedroom count was outside the expected range and was cleared.");
      listing.bedrooms = null;
    }
    if (listing.bathrooms != null && (listing.bathrooms < 0 || listing.bathrooms > 50)) {
      warnings.push("Bathroom count was outside the expected range and was cleared.");
      listing.bathrooms = null;
    }
    if (listing.squareFootage != null && (listing.squareFootage < 100 || listing.squareFootage > 100000)) {
      warnings.push("Square footage was outside the expected range and was cleared.");
      listing.squareFootage = null;
    }
    if (listing.description.length > 12000) listing.description = listing.description.slice(0, 12000);
  }

  if (/realtor\.ca$/i.test(location.hostname) || /\.realtor\.ca$/i.test(location.hostname)) {
    setTimeout(async () => {
      try {
        const listing = await extractListing();
        if (listing.mlsNumber || listing.address.street || listing.price) {
          chrome.runtime.sendMessage({ action: ACTION_SAVE, listing }).catch(() => undefined);
        }
      } catch {
        // Silent automatic capture; explicit extraction still reports errors to the popup.
      }
    }, 1200);
  }
})();
