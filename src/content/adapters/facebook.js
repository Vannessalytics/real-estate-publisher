(() => {
  const ns = globalThis.REPAdapters = globalThis.REPAdapters || {};
  ns.facebook = {
    id: "facebook",
    matches: host => /(^|\.)facebook\.com$/i.test(host),
    canAutoFill: false,
    fieldSpecs: {
      price: { labels: ["price", "rent per month"], selectors: ['input[aria-label*="price" i]', 'input[aria-label*="rent" i]'] },
      bedrooms: { labels: ["bedrooms", "beds"], selectors: ['[role="combobox"][aria-label*="bedroom" i]', 'input[aria-label*="bedroom" i]'] },
      bathrooms: { labels: ["bathrooms", "baths"], selectors: ['[role="combobox"][aria-label*="bathroom" i]', 'input[aria-label*="bathroom" i]'] },
      address: { labels: ["property address", "address", "location"], selectors: ['input[aria-label*="address" i]', 'input[aria-label*="location" i]'] },
      description: { labels: ["description"], selectors: ['textarea[aria-label*="description" i]', '[contenteditable="true"][aria-label*="description" i]'] }
    },
    imageSpec: { selectors: [
      'input[type="file"][accept*="image" i][multiple]',
      'input[type="file"][accept*="image" i]',
      'input[type="file"][multiple]',
      'input[type="file"]'
    ] },
    statusNote: "Facebook Marketplace is intentionally assist-only by default and never attempts to bypass account, verification, eligibility, CAPTCHA, or other platform controls."
  };
})();
