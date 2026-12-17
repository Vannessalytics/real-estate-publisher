export const LISTING_SCHEMA_VERSION = 2;

const text = value => typeof value === "string" ? value.trim() : "";
const numberOrNull = value => {
  if (value === null || value === undefined || value === "") return null;
  const numeric = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
};
const boolOrNull = value => typeof value === "boolean" ? value : null;

export function createEmptyListing() {
  return {
    schemaVersion: LISTING_SCHEMA_VERSION,
    source: {
      site: "",
      url: "",
      capturedAt: "",
      title: ""
    },
    mlsNumber: "",
    status: "",
    price: null,
    bedrooms: null,
    bathrooms: null,
    squareFootage: null,
    yearBuilt: null,
    parkingSpaces: null,
    address: {
      street: "",
      unit: "",
      city: "",
      province: "",
      postalCode: "",
      country: "Canada",
      latitude: null,
      longitude: null
    },
    propertyType: {
      category: "",
      subtype: "",
      style: "",
      ownership: ""
    },
    description: "",
    publicRemarks: "",
    features: [],
    amenities: [],
    rooms: [],
    financials: {
      taxes: null,
      taxYear: null,
      maintenance: null,
      condoFees: null
    },
    lot: {
      width: null,
      depth: null,
      sizeText: ""
    },
    utilities: {
      heating: "",
      cooling: "",
      water: "",
      sewer: ""
    },
    agent: {
      name: "",
      brokerage: "",
      phone: "",
      email: ""
    },
    photos: [],
    metadata: {
      extractionMethod: "",
      warnings: [],
      rawHints: {}
    }
  };
}

function normalizePhoto(photo, index) {
  if (typeof photo === "string") {
    return { id: `photo_${index + 1}`, url: photo, caption: "", order: index, isMain: index === 0 };
  }
  return {
    id: text(photo?.id) || `photo_${index + 1}`,
    url: text(photo?.url || photo?.src),
    caption: text(photo?.caption || photo?.alt),
    order: Number.isFinite(Number(photo?.order)) ? Number(photo.order) : index,
    isMain: typeof photo?.isMain === "boolean" ? photo.isMain : index === 0
  };
}

export function normalizeListing(input = {}) {
  const base = createEmptyListing();
  const source = input.source || {};
  const address = input.address || {};
  const propertyType = input.propertyType || {};
  const financials = input.financials || {};
  const lot = input.lot || {};
  const utilities = input.utilities || {};
  const agent = input.agent || {};
  const metadata = input.metadata || {};

  const listing = {
    ...base,
    schemaVersion: LISTING_SCHEMA_VERSION,
    source: {
      site: text(source.site || input.sourceSite),
      url: text(source.url || input.url),
      capturedAt: text(source.capturedAt) || new Date().toISOString(),
      title: text(source.title || input.title)
    },
    mlsNumber: text(input.mlsNumber || input.mls || input.mlsId),
    status: text(input.status),
    price: numberOrNull(input.price),
    bedrooms: numberOrNull(input.bedrooms),
    bathrooms: numberOrNull(input.bathrooms),
    squareFootage: numberOrNull(input.squareFootage || input.sqft),
    yearBuilt: numberOrNull(input.yearBuilt),
    parkingSpaces: numberOrNull(input.parkingSpaces),
    address: {
      street: text(address.street || input.street),
      unit: text(address.unit || input.unit),
      city: text(address.city || input.city),
      province: text(address.province || input.province),
      postalCode: text(address.postalCode || input.postalCode),
      country: text(address.country) || "Canada",
      latitude: numberOrNull(address.latitude),
      longitude: numberOrNull(address.longitude)
    },
    propertyType: {
      category: text(propertyType.category),
      subtype: text(propertyType.subtype || input.propertyTypeName),
      style: text(propertyType.style),
      ownership: text(propertyType.ownership)
    },
    description: text(input.description),
    publicRemarks: text(input.publicRemarks || input.description),
    features: Array.isArray(input.features) ? [...new Set(input.features.map(text).filter(Boolean))] : [],
    amenities: Array.isArray(input.amenities) ? [...new Set(input.amenities.map(text).filter(Boolean))] : [],
    rooms: Array.isArray(input.rooms) ? input.rooms.filter(Boolean) : [],
    financials: {
      taxes: numberOrNull(financials.taxes || input.taxes),
      taxYear: numberOrNull(financials.taxYear || input.taxYear),
      maintenance: numberOrNull(financials.maintenance || input.maintenance),
      condoFees: numberOrNull(financials.condoFees || input.condoFees)
    },
    lot: {
      width: numberOrNull(lot.width),
      depth: numberOrNull(lot.depth),
      sizeText: text(lot.sizeText)
    },
    utilities: {
      heating: text(utilities.heating),
      cooling: text(utilities.cooling),
      water: text(utilities.water),
      sewer: text(utilities.sewer)
    },
    agent: {
      name: text(agent.name),
      brokerage: text(agent.brokerage),
      phone: text(agent.phone),
      email: text(agent.email)
    },
    photos: (Array.isArray(input.photos) ? input.photos : [])
      .map(normalizePhoto)
      .filter(photo => /^https?:\/\//i.test(photo.url)),
    metadata: {
      extractionMethod: text(metadata.extractionMethod),
      warnings: Array.isArray(metadata.warnings) ? metadata.warnings.map(text).filter(Boolean) : [],
      rawHints: metadata.rawHints && typeof metadata.rawHints === "object" ? metadata.rawHints : {}
    }
  };

  return listing;
}

export function getListingField(listing, field) {
  switch (field) {
    case "price": return listing.price;
    case "bedrooms": return listing.bedrooms;
    case "bathrooms": return listing.bathrooms;
    case "squareFootage": return listing.squareFootage;
    case "yearBuilt": return listing.yearBuilt;
    case "parkingSpaces": return listing.parkingSpaces;
    case "mlsNumber": return listing.mlsNumber;
    case "description": return listing.description || listing.publicRemarks;
    case "propertyType": return listing.propertyType?.subtype || listing.propertyType?.category;
    case "address": return formatAddress(listing.address);
    default:
      return field.split(".").reduce((value, key) => value == null ? undefined : value[key], listing);
  }
}

export function formatAddress(address = {}) {
  const street = [address.street, address.unit ? `Unit ${address.unit}` : ""].filter(Boolean).join(", ");
  const locality = [address.city, address.province, address.postalCode].filter(Boolean).join(" ");
  return [street, locality].filter(Boolean).join(", ");
}

export function validateListing(listing, requiredFields = []) {
  return requiredFields.filter(field => {
    const value = getListingField(listing, field);
    return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
  });
}

export function listingToClipboardText(listing) {
  const rows = [
    ["Price", listing.price != null ? `$${Number(listing.price).toLocaleString("en-CA")}` : ""],
    ["Address", formatAddress(listing.address)],
    ["MLS Number", listing.mlsNumber],
    ["Bedrooms", listing.bedrooms],
    ["Bathrooms", listing.bathrooms],
    ["Square Footage", listing.squareFootage],
    ["Property Type", listing.propertyType?.subtype || listing.propertyType?.category],
    ["Year Built", listing.yearBuilt],
    ["Parking", listing.parkingSpaces],
    ["Taxes", listing.financials?.taxes],
    ["Description", listing.description || listing.publicRemarks]
  ];
  return rows.filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");
}
