const commonFields = ["price", "bedrooms", "bathrooms", "address", "description", "squareFootage", "propertyType"];

export const PLATFORMS = Object.freeze([
  {
    id: "zillow",
    name: "Zillow",
    hosts: ["www.zillow.com", "zillow.com"],
    launchUrl: "https://www.zillow.com/for-sale-by-owner/",
    category: "for-sale-by-owner",
    availability: "limited",
    automationMode: "assist",
    autoFillDefault: false,
    supportsImageTransfer: "conditional",
    requiresLogin: true,
    notes: "Zillow supports owner-posted FSBO listings, but ownership/account verification and anti-automation controls may require manual entry. The extension never attempts to bypass those controls.",
    requiredFields: ["address", "price"],
    supportedFields: commonFields,
    characterLimits: { description: 4000 },
    imageRequirements: { maxCount: 50, maxSizeMB: 25, allowedFormats: ["image/jpeg", "image/png", "image/webp"] }
  },
  {
    id: "apartments",
    name: "Apartments.com",
    hosts: ["www.apartments.com", "apartments.com"],
    launchUrl: "https://www.apartments.com/rental-manager",
    category: "rental",
    availability: "supported",
    automationMode: "prepare",
    autoFillDefault: true,
    supportsImageTransfer: "conditional",
    requiresLogin: true,
    notes: "Apartments.com uses an authenticated Rental Manager workflow. The adapter assists when listing fields are visible and otherwise leaves the listing ready for manual copy/paste.",
    requiredFields: ["address"],
    supportedFields: [...commonFields, "parkingSpaces"],
    characterLimits: { description: 10000 },
    imageRequirements: { maxCount: 50, maxSizeMB: 25, allowedFormats: ["image/jpeg", "image/png", "image/webp"] }
  },
  {
    id: "facebook",
    name: "Facebook Marketplace",
    hosts: ["www.facebook.com", "facebook.com"],
    launchUrl: "https://www.facebook.com/marketplace/create/rental",
    category: "marketplace-rental",
    availability: "limited",
    automationMode: "assist",
    autoFillDefault: false,
    supportsImageTransfer: "conditional",
    requiresLogin: true,
    notes: "Marketplace availability and listing categories vary by account and region. The extension can assist visible form fields but does not bypass login, account eligibility, verification, or platform protections.",
    requiredFields: ["price", "description"],
    supportedFields: commonFields,
    characterLimits: { description: 5000 },
    imageRequirements: { maxCount: 50, maxSizeMB: 25, allowedFormats: ["image/jpeg", "image/png", "image/webp"] }
  },
  {
    id: "royallepage",
    name: "Royal LePage",
    hosts: ["www.royallepage.ca", "royallepage.ca"],
    launchUrl: "https://www.royallepage.ca/en/realestate/info-and-advice/seller-resources/",
    category: "agent-led",
    availability: "manual",
    automationMode: "assist",
    autoFillDefault: false,
    supportsImageTransfer: false,
    requiresLogin: false,
    notes: "The public Royal LePage seller journey is agent-led. The extension keeps the data available for copying and can assist only if an authorized listing form is actually present.",
    requiredFields: [],
    supportedFields: commonFields,
    characterLimits: { description: 5000 },
    imageRequirements: { maxCount: 50, maxSizeMB: 25, allowedFormats: ["image/jpeg", "image/png", "image/webp"] }
  },
  {
    id: "remax",
    name: "RE/MAX",
    hosts: ["www.remax.ca", "remax.ca", "www.remax.com", "remax.com"],
    launchUrl: "https://blog.remax.ca/home-sellers-hub/",
    category: "agent-led",
    availability: "manual",
    automationMode: "assist",
    autoFillDefault: false,
    supportsImageTransfer: false,
    requiresLogin: false,
    notes: "The public RE/MAX Canada seller experience is agent-led. The extension retains a copy/paste assistant and can detect authorized forms when present.",
    requiredFields: [],
    supportedFields: commonFields,
    characterLimits: { description: 5000 },
    imageRequirements: { maxCount: 50, maxSizeMB: 25, allowedFormats: ["image/jpeg", "image/png", "image/webp"] }
  },
  {
    id: "zolo",
    name: "Zolo / EazySell",
    hosts: ["www.zolo.ca", "zolo.ca"],
    launchUrl: "https://www.zolo.ca/list-your-home",
    category: "flat-fee-mls",
    availability: "supported-after-activation",
    automationMode: "prepare",
    autoFillDefault: true,
    supportsImageTransfer: "conditional",
    requiresLogin: true,
    notes: "Zolo's EazySell flow requires activation/payment and listing paperwork. The adapter assists only after the user has legitimately reached editable listing forms.",
    requiredFields: ["address"],
    supportedFields: commonFields,
    characterLimits: { description: 5000 },
    imageRequirements: { maxCount: 50, maxSizeMB: 25, allowedFormats: ["image/jpeg", "image/png", "image/webp"] }
  }
]);

export function getPlatform(id) {
  return PLATFORMS.find(platform => platform.id === id) || null;
}

export function getPlatformByHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return PLATFORMS.find(platform => platform.hosts.includes(host)) || null;
}

export function publicPlatform(platform) {
  if (!platform) return null;
  return JSON.parse(JSON.stringify(platform));
}
