(() => {
  const ns = globalThis.REPAdapters = globalThis.REPAdapters || {};
  ns.remax = {
    id: "remax",
    matches: host => /(^|\.)remax\.(?:ca|com)$/i.test(host),
    canAutoFill: false,
    fieldSpecs: {
      address: { labels: ["address", "property address"], placeholders: ["address"], selectors: ['input[name*="address" i]'] },
      price: { labels: ["price", "listing price"], selectors: ['input[name*="price" i]'] },
      description: { labels: ["description", "remarks"], selectors: ['textarea[name*="description" i]', 'textarea[name*="remarks" i]'] }
    },
    imageSpec: { selectors: ['input[type="file"][accept*="image" i]'] },
    statusNote: "RE/MAX Canada's public seller journey is agent-led. The adapter is dormant unless an authorized editable listing form is present."
  };
})();
