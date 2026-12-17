(() => {
  const ns = globalThis.REPAdapters = globalThis.REPAdapters || {};
  ns.getCurrent = function getCurrent() {
    const candidates = [ns.zillow, ns.apartments, ns.facebook, ns.royallepage, ns.remax, ns.zolo].filter(Boolean);
    return candidates.find(adapter => adapter.matches?.(location.hostname)) || null;
  };
})();
