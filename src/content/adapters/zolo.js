(() => {
  const ns = globalThis.REPAdapters = globalThis.REPAdapters || {};
  ns.zolo = {
    id: "zolo",
    matches: host => /(^|\.)zolo\.ca$/i.test(host),
    canAutoFill: true,
    fieldSpecs: {
      address: { labels: ["street address", "property address", "address"], placeholders: ["street address", "address"], selectors: ['input[name*="address" i]', 'input[id*="address" i]'] },
      price: { labels: ["price", "listing price"], placeholders: ["price"], selectors: ['input[name*="price" i]'] },
      bedrooms: { labels: ["bedrooms", "beds"], selectors: ['input[name*="bed" i]', 'select[name*="bed" i]', '[role="combobox"][aria-label*="bed" i]'] },
      bathrooms: { labels: ["bathrooms", "baths"], selectors: ['input[name*="bath" i]', 'select[name*="bath" i]', '[role="combobox"][aria-label*="bath" i]'] },
      squareFootage: { labels: ["square feet", "square footage", "sq ft"], selectors: ['input[name*="sq" i]', 'input[name*="area" i]'] },
      description: { labels: ["description", "remarks", "property description"], selectors: ['textarea[name*="description" i]', 'textarea[name*="remarks" i]'] },
      propertyType: { labels: ["property type", "home type"], selectors: ['select[name*="property" i]', '[role="combobox"][aria-label*="property" i]'] }
    },
    imageSpec: { selectors: ['input[type="file"][accept*="image" i]', 'input[type="file"][multiple]'] },
    statusNote: "Zolo assistance is intended for legitimate EazySell listing forms after activation/payment; it does not automate payment, identity checks, agreements, or final submission."
  };
})();
