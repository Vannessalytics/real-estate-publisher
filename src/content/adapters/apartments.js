(() => {
  const ns = globalThis.REPAdapters = globalThis.REPAdapters || {};
  ns.apartments = {
    id: "apartments",
    matches: host => /(^|\.)apartments\.com$/i.test(host),
    canAutoFill: true,
    fieldSpecs: {
      address: { labels: ["property address", "address", "street address"], placeholders: ["property address", "street address"], selectors: ['input[name*="address" i]', 'input[id*="address" i]'] },
      price: { labels: ["rent", "monthly rent", "price"], placeholders: ["monthly rent", "rent"], selectors: ['input[name*="rent" i]', 'input[name*="price" i]'] },
      bedrooms: { labels: ["bedrooms", "beds"], selectors: ['select[name*="bed" i]', 'input[name*="bed" i]', '[role="combobox"][aria-label*="bed" i]'] },
      bathrooms: { labels: ["bathrooms", "baths"], selectors: ['select[name*="bath" i]', 'input[name*="bath" i]', '[role="combobox"][aria-label*="bath" i]'] },
      squareFootage: { labels: ["square feet", "square footage", "sq ft"], placeholders: ["square feet", "sq ft"], selectors: ['input[name*="sqft" i]', 'input[name*="square" i]'] },
      description: { labels: ["description", "property description", "listing description"], placeholders: ["description"], selectors: ['textarea[name*="description" i]', '[contenteditable="true"][aria-label*="description" i]'] },
      parkingSpaces: { labels: ["parking", "parking spaces"], selectors: ['input[name*="parking" i]', 'select[name*="parking" i]'] }
    },
    imageSpec: { selectors: ['input[type="file"][accept*="image" i]', 'input[type="file"][multiple]'] },
    statusNote: "Apartments.com assistance activates only when the authenticated listing wizard exposes compatible fields."
  };
})();
