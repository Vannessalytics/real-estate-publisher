(() => {
  const ns = globalThis.REPAdapters = globalThis.REPAdapters || {};
  ns.royallepage = {
    id: "royallepage",
    matches: host => /(^|\.)royallepage\.ca$/i.test(host),
    canAutoFill: false,
    fieldSpecs: {
      address: { labels: ["address", "property address"], placeholders: ["address"], selectors: ['input[name*="address" i]'] },
      price: { labels: ["price", "listing price"], selectors: ['input[name*="price" i]'] },
      description: { labels: ["description", "remarks"], selectors: ['textarea[name*="description" i]', 'textarea[name*="remarks" i]'] }
    },
    imageSpec: { selectors: ['input[type="file"][accept*="image" i]'] },
    statusNote: "Royal LePage's public seller journey is agent-led. Form assistance is available only if an authorized editable listing form is present."
  };
})();
