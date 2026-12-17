(() => {
  const Message = {
    PREPARE_PLATFORM: "PREPARE_PLATFORM",
    GET_FORM_STATUS: "GET_FORM_STATUS",
    TRANSFER_IMAGES: "TRANSFER_IMAGES",
    INSERT_INTO_FOCUSED_FIELD: "INSERT_INTO_FOCUSED_FIELD",
    RESTORE_LAST_EDITABLE_FIELD: "RESTORE_LAST_EDITABLE_FIELD"
  };

  const Common = globalThis.REPAdapters?.Common;
  const adapter = globalThis.REPAdapters?.getCurrent?.();
  let lastStatus = { status: "idle", fields: [], imageResult: null, message: "No preparation has run yet." };
  let lastEditableElement = null;

  if (!Common || !adapter) {
    console.warn("Real Estate Publisher: no adapter registered for", location.hostname);
    return;
  }

  const rememberEditable = node => {
    const editable = Common.editableElementFrom(node);
    if (editable) {
      try {
        document.querySelectorAll('[data-rep-last-editable="true"]').forEach(item => {
          if (item !== editable) item.removeAttribute("data-rep-last-editable");
        });
        editable.setAttribute("data-rep-last-editable", "true");
      } catch {}
      lastEditableElement = editable;
    }
    return editable;
  };

  document.addEventListener("focusin", event => rememberEditable(event.target), true);
  document.addEventListener("pointerdown", event => rememberEditable(event.target), true);

  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    handle(request)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ success: false, status: "manual", message: error?.message || String(error), fields: [] }));
    return true;
  });

  async function handle(request) {
    switch (request?.action) {
      case Message.PREPARE_PLATFORM: return prepare(request);
      case Message.GET_FORM_STATUS: return { success: true, ...lastStatus };
      case Message.TRANSFER_IMAGES: return transferImages(request.listing?.photos || request.photos || []);
      case Message.INSERT_INTO_FOCUSED_FIELD: return insertIntoFocusedField(request.value);
      case Message.RESTORE_LAST_EDITABLE_FIELD: return restoreLastEditableField();
      default: return { success: false, status: "manual", message: "Unknown assistant action.", fields: [] };
    }
  }

  async function prepare(request) {
    const listing = request.listing || {};
    const formData = request.formData || {};
    const options = request.options || {};
    const fields = [];

    if (!options.autoFill || !adapter.canAutoFill) {
      lastStatus = { status: "manual", fields, imageResult: null, message: `${adapter.statusNote} Listing data remains available in the extension side panel for manual copy/paste.` };
      return { success: true, ...lastStatus };
    }

    for (const [field, spec] of Object.entries(adapter.fieldSpecs || {})) {
      const value = formData[field];
      if (value === null || value === undefined || value === "") continue;
      const result = await Common.fillField(spec, value);
      fields.push(Common.buildFieldResult(field, result));
      await Common.delay(Math.max(0, Number(options.fieldDelayMs || 120)));
    }

    let imageResult = null;
    if (options.transferImages && listing.photos?.length) imageResult = await transferImages(listing.photos);
    const filled = fields.filter(field => field.success).length;
    const attempted = fields.length;
    const status = filled > 0 ? (filled === attempted ? "prepared" : "partially-prepared") : "manual";
    const message = status === "prepared"
      ? `Prepared ${filled} fields for review. Nothing was submitted.`
      : status === "partially-prepared"
        ? `Prepared ${filled} of ${attempted} detected fields. Review remaining fields manually. Nothing was submitted.`
        : `No compatible editable fields were detected on this page. Use the side panel to copy the stored listing manually.`;
    lastStatus = { status, fields, imageResult, message };
    return { success: true, ...lastStatus };
  }

  async function insertIntoFocusedField(value) {
    const element = resolveEditableTarget();
    if (!element) return { success: false, status: "manual", reason: "no-focused-field", message: "Click the destination field first, then return to the side panel and choose Insert." };
    const text = value === null || value === undefined ? "" : String(value);
    const role = element.getAttribute?.("role");
    const autocomplete = element.getAttribute?.("aria-autocomplete") || element.getAttribute?.("autocomplete");
    const result = role === "combobox" || autocomplete === "list" || autocomplete === "both"
      ? await Common.fillCombobox(element, text)
      : await Common.fillNativeField(element, text);
    if (!result?.success) return { success: false, status: "manual", reason: result?.reason || "insert-failed", message: "The selected field rejected direct insertion. Try Ctrl+V after clicking the destination field again." };
    lastEditableElement = element;
    return { success: true, status: "prepared", method: result.method || "direct-insert", warning: result.warning || "", message: result.warning ? `Value inserted into the selected field. ${result.warning}` : "Value inserted into the selected field for review." };
  }

  function restoreLastEditableField() {
    const element = resolveEditableTarget();
    if (!element) return { success: false, reason: "no-focused-field" };
    try { window.focus(); } catch {}
    try { element.focus({ preventScroll: true }); } catch { element.focus?.(); }
    return { success: document.activeElement === element, documentHasFocus: document.hasFocus(), tag: element.tagName, role: element.getAttribute?.("role") || "" };
  }

  function resolveEditableTarget() {
    if (lastEditableElement?.isConnected) return Common.editableElementFrom(lastEditableElement);
    return Common.editableElementFrom(document.activeElement);
  }

  async function transferImages(photos) {
    const input = Common.findFileInput(adapter.imageSpec || {});
    if (!input) return { success: false, uploadedCount: 0, reason: "file-input-not-found", message: "No compatible image file input was found on this page." };
    const result = await Common.transferImages(photos, input, 30);
    return { ...result, message: result.success ? `${result.uploadedCount} image file(s) were attached to the upload input for review.` : "Images could not be transferred automatically." };
  }

  function installPasteAssist() {
    if (globalThis.__REPPasteAssistInstalled) return;
    globalThis.__REPPasteAssistInstalled = true;

    document.addEventListener("paste", event => {
      const target = rememberEditable(event.target);
      if (!target || !event.clipboardData) return;
      const pastedText = event.clipboardData.getData("text/plain");
      if (!pastedText) return;
      const before = Common.readEditableValue(target);
      const base = {
        site: adapter.id,
        isTrusted: event.isTrusted,
        targetTag: target.tagName,
        targetRole: target.getAttribute?.("role") || "",
        targetContentEditable: target.getAttribute?.("contenteditable") || "",
        targetAriaLabel: target.getAttribute?.("aria-label") || "",
        textLength: pastedText.length,
        beforeLength: before.length,
        timestamp: new Date().toISOString()
      };

      setTimeout(async () => {
        const after = Common.readEditableValue(target);
        const normalizedPaste = pastedText.trim();
        const accepted = after !== before && (after.includes(normalizedPaste) || normalizedPaste.includes(after.trim()));
        let recovery = null;
        if (!accepted && target.isConnected) {
          const role = target.getAttribute?.("role");
          const autocomplete = target.getAttribute?.("aria-autocomplete") || target.getAttribute?.("autocomplete");
          recovery = role === "combobox" || autocomplete === "list" || autocomplete === "both"
            ? await Common.fillCombobox(target, pastedText, { inputType: "insertFromPaste" })
            : await Common.fillNativeField(target, pastedText, { inputType: "insertFromPaste" });
        }
        const afterRecovery = Common.readEditableValue(target);
        const diagnostic = {
          ...base,
          afterLength: after.length,
          acceptedByPage: accepted,
          recoveryAttempted: !accepted,
          recoverySuccess: Boolean(recovery?.success),
          recoveryMethod: recovery?.method || "",
          recoveryReason: recovery?.reason || "",
          finalLength: afterRecovery.length
        };
        globalThis.__REPLastPasteDiagnostic = diagnostic;
        console.info("Real Estate Publisher: paste diagnostic", diagnostic);
        chrome.storage.local.set({ repLastPasteDiagnostic: diagnostic }).catch(() => {});
      }, 120);
    }, true);
  }

  function installPhotoDropAssist() {
    if (globalThis.__REPPhotoDropAssistInstalled) return;
    globalThis.__REPPhotoDropAssistInstalled = true;

    let pendingPhoto = null;
    let syntheticDropInProgress = false;
    const customType = "application/x-real-estate-publisher-photo";

    chrome.storage.local.get("repPendingPhotoDrag")
      .then(result => { pendingPhoto = validPendingPhoto(result?.repPendingPhotoDrag) ? result.repPendingPhotoDrag : null; })
      .catch(() => {});

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || !changes.repPendingPhotoDrag) return;
      const next = changes.repPendingPhotoDrag.newValue;
      pendingPhoto = validPendingPhoto(next) ? next : null;
    });

    const isExtensionPhotoDrag = event => {
      if (syntheticDropInProgress) return false;
      const types = [...(event.dataTransfer?.types || [])];
      return Boolean(pendingPhoto) || types.includes(customType) || types.includes("text/x-real-estate-publisher-photo");
    };

    const allowDrop = event => {
      if (!isExtensionPhotoDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };

    document.addEventListener("dragenter", allowDrop, true);
    document.addEventListener("dragover", allowDrop, true);
    document.addEventListener("drop", async event => {
      if (!isExtensionPhotoDrag(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();

      const transfer = event.dataTransfer;
      let dragPayload = pendingPhoto;
      if (!dragPayload && transfer) {
        try {
          const raw = transfer.getData(customType);
          const parsed = raw ? JSON.parse(raw) : null;
          if (validPendingPhoto(parsed)) dragPayload = parsed;
        } catch {}
      }

      const baseDiagnostic = {
        site: adapter.id,
        eventTrusted: event.isTrusted,
        targetTag: event.target?.tagName || "",
        targetRole: event.target?.getAttribute?.("role") || "",
        targetAriaLabel: event.target?.getAttribute?.("aria-label") || "",
        incomingTypes: [...(transfer?.types || [])],
        incomingFileCount: transfer?.files?.length || 0,
        hadPendingPhoto: Boolean(dragPayload),
        timestamp: new Date().toISOString()
      };

      if (!dragPayload?.url) {
        await savePhotoDropDiagnostic({ ...baseDiagnostic, success: false, reason: "pending-photo-not-found" });
        return;
      }

      const input = Common.findFileInputNearTarget(event.target, adapter.imageSpec || {});
      let result = null;
      if (input) {
        result = await Common.transferImages([dragPayload.url], input, 1);
      }

      if (!result?.success) {
        try {
          syntheticDropInProgress = true;
          result = await Common.dispatchImagesToDropTarget([dragPayload.url], event.target, 1);
        } finally {
          syntheticDropInProgress = false;
        }
      }

      const diagnostic = {
        ...baseDiagnostic,
        success: Boolean(result?.success),
        method: result?.method || "",
        uploadedCount: result?.uploadedCount || 0,
        reason: result?.reason || "",
        inputAccept: result?.inputAccept || "",
        inputMultiple: Boolean(result?.inputMultiple)
      };
      await savePhotoDropDiagnostic(diagnostic);
      pendingPhoto = null;
      chrome.storage.local.remove("repPendingPhotoDrag").catch(() => {});
    }, true);

    function validPendingPhoto(value) {
      return Boolean(value?.url && value?.kind === "real-estate-publisher-photo" && Date.now() - Number(value.startedAt || 0) < 60000);
    }

    async function savePhotoDropDiagnostic(diagnostic) {
      globalThis.__REPLastPhotoDropDiagnostic = diagnostic;
      console.info("Real Estate Publisher: photo drop diagnostic", diagnostic);
      const payload = { repLastPhotoDropDiagnostic: diagnostic };
      if (adapter.id === "facebook") payload.repFacebookLastDropDiagnostic = diagnostic;
      try { await chrome.storage.local.set(payload); } catch {}
    }
  }

  installPasteAssist();
  installPhotoDropAssist();
})();
