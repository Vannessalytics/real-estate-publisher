(() => {
  const ns = globalThis.REPAdapters = globalThis.REPAdapters || {};
  ns.zillow = {
    id: "zillow",
    matches: host => /(^|\.)zillow\.com$/i.test(host),
    canAutoFill: false,
    fieldSpecs: {
      address: { labels: ["street address", "address"], placeholders: ["street address", "address"], selectors: ['input[name*="address" i]', 'input[id*="address" i]'] },
      price: { labels: ["price", "asking price"], placeholders: ["price"], selectors: ['input[name*="price" i]', 'input[id*="price" i]'] },
      bedrooms: { labels: ["bedrooms", "beds"], selectors: ['input[name*="bed" i]', '[role="combobox"][aria-label*="bed" i]'] },
      bathrooms: { labels: ["bathrooms", "baths"], selectors: ['input[name*="bath" i]', '[role="combobox"][aria-label*="bath" i]'] },
      squareFootage: { labels: ["square feet", "sq ft", "living area"], placeholders: ["square feet", "sq ft"], selectors: ['input[name*="sqft" i]', 'input[name*="square" i]'] },
      description: { labels: ["description", "what makes your home special"], placeholders: ["description"], selectors: ['textarea[name*="description" i]', 'textarea[id*="description" i]'] }
    },
    imageSpec: { selectors: ['input[type="file"][accept*="image" i]'] },
    statusNote: "Zillow is intentionally assist-only by default. Ownership verification, account flows, and anti-automation controls remain manual."
  };
})();
