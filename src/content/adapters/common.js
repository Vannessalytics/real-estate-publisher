(() => {
  const namespace = globalThis.REPAdapters = globalThis.REPAdapters || {};

  const Common = {
    delay(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    },

    isVisible(element) {
      if (!element) return false;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    },

    text(value) {
      return value === null || value === undefined ? "" : String(value).trim();
    },

    editableElementFrom(node) {
      if (!(node instanceof Element)) return null;
      const selector = 'input,textarea,select,[contenteditable="true"],[role="textbox"],[role="combobox"]';
      const candidate = node.matches(selector) ? node : node.closest(selector);
      if (!candidate) return null;
      if (candidate instanceof HTMLInputElement) {
        const type = (candidate.type || "text").toLowerCase();
        if (candidate.disabled || ["button", "checkbox", "radio", "file", "hidden", "image", "reset", "submit"].includes(type)) return null;
      }
      if ((candidate instanceof HTMLTextAreaElement || candidate instanceof HTMLSelectElement) && candidate.disabled) return null;
      return candidate;
    },

    readEditableValue(element) {
      if (!element) return "";
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return String(element.value ?? "");
      if (element.getAttribute?.("contenteditable") === "true" || ["textbox", "combobox"].includes(element.getAttribute?.("role"))) {
        return String(element.innerText ?? element.textContent ?? "");
      }
      return "";
    },

    queryFirst(selectors, root = document) {
      for (const selector of selectors || []) {
        try {
          for (const node of root.querySelectorAll(selector)) {
            if (Common.isVisible(node)) return node;
          }
        } catch {
          // Ignore stale selectors so one site update does not stop all fallbacks.
        }
      }
      return null;
    },

    findByLabel(labels, root = document) {
      const targets = (labels || []).map(label => label.toLowerCase());
      for (const labelNode of root.querySelectorAll("label")) {
        const labelText = Common.text(labelNode.textContent).toLowerCase();
        if (!targets.some(target => labelText.includes(target))) continue;
        const forId = labelNode.getAttribute("for");
        if (forId) {
          const linked = document.getElementById(forId);
          if (linked && Common.isVisible(linked)) return linked;
        }
        const nested = labelNode.querySelector('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="combobox"]');
        if (nested && Common.isVisible(nested)) return nested;
        const parentInput = labelNode.parentElement?.querySelector('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="combobox"]');
        if (parentInput && Common.isVisible(parentInput)) return parentInput;
      }
      return null;
    },

    findByPlaceholder(words, root = document) {
      const targets = (words || []).map(word => word.toLowerCase());
      for (const element of root.querySelectorAll("input[placeholder],textarea[placeholder]")) {
        const placeholder = Common.text(element.getAttribute("placeholder")).toLowerCase();
        if (targets.some(target => placeholder.includes(target)) && Common.isVisible(element)) return element;
      }
      return null;
    },

    findField(spec = {}) {
      return Common.queryFirst(spec.selectors || []) ||
        Common.findByLabel(spec.labels || []) ||
        Common.findByPlaceholder(spec.placeholders || []);
    },

    nativeValueSetter(element, value) {
      const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      if (descriptor?.set) descriptor.set.call(element, value);
      else element.value = value;
    },

    dispatchTextInput(element, value, inputType = "insertText") {
      const text = Common.text(value);
      try {
        element.dispatchEvent(new InputEvent("input", {
          bubbles: true,
          composed: true,
          inputType,
          data: text
        }));
      } catch {
        element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      }
      element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    },

    async fillContentEditable(element, value, inputType = "insertText") {
      const text = Common.text(value);
      element.scrollIntoView({ block: "center", behavior: "auto" });
      element.focus({ preventScroll: true });

      let inserted = false;
      try {
        const selection = window.getSelection();
        if (selection) {
          const range = document.createRange();
          range.selectNodeContents(element);
          selection.removeAllRanges();
          selection.addRange(range);
        }
        inserted = Boolean(document.execCommand?.("insertText", false, text));
      } catch {
        inserted = false;
      }

      if (!inserted) element.textContent = text;
      Common.dispatchTextInput(element, text, inputType);
      return { success: Common.readEditableValue(element).trim().length > 0 || text === "", method: "contenteditable" };
    },

    async fillNativeField(element, value, options = {}) {
      element = Common.editableElementFrom(element) || element;
      if (!element) return { success: false, reason: "field-not-found" };
      const text = Common.text(value);
      const inputType = options.inputType || "insertText";
      element.scrollIntoView({ block: "center", behavior: "auto" });
      element.focus({ preventScroll: true });

      if (element instanceof HTMLSelectElement) {
        const desired = text.toLowerCase();
        const option = [...element.options].find(item =>
          Common.text(item.value).toLowerCase() === desired || Common.text(item.textContent).toLowerCase().includes(desired)
        );
        if (!option) return { success: false, reason: "select-option-not-found" };
        element.value = option.value;
        Common.dispatchTextInput(element, option.value, inputType);
        return { success: true, method: "select" };
      }

      if (element instanceof HTMLInputElement) {
        const type = (element.type || "text").toLowerCase();
        if (type === "file") return { success: false, reason: "use-image-transfer" };
        Common.nativeValueSetter(element, text);
        Common.dispatchTextInput(element, text, inputType);
        return { success: Common.readEditableValue(element) === text || Common.readEditableValue(element).includes(text), method: "react-safe-input" };
      }

      if (element instanceof HTMLTextAreaElement) {
        Common.nativeValueSetter(element, text);
        Common.dispatchTextInput(element, text, inputType);
        return { success: Common.readEditableValue(element) === text || Common.readEditableValue(element).includes(text), method: "react-safe-textarea" };
      }

      if (element.getAttribute?.("contenteditable") === "true" || element.getAttribute?.("role") === "textbox") {
        return Common.fillContentEditable(element, text, inputType);
      }

      if (element.getAttribute?.("role") === "combobox") return Common.fillCombobox(element, text, options);
      return { success: false, reason: "unsupported-element" };
    },

    async fillCombobox(element, value, options = {}) {
      element = Common.editableElementFrom(element) || element;
      const desired = Common.text(value);
      element.scrollIntoView({ block: "center", behavior: "auto" });
      element.focus?.({ preventScroll: true });
      element.click?.();
      await Common.delay(180);

      const input = element instanceof HTMLInputElement ? element : element.querySelector?.("input") || Common.editableElementFrom(document.activeElement);
      if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
        Common.nativeValueSetter(input, desired);
        Common.dispatchTextInput(input, desired, options.inputType || "insertText");
        await Common.delay(300);
      }

      const desiredLower = desired.toLowerCase();
      const optionsOnPage = [...document.querySelectorAll('[role="option"],li,div[data-value],button')]
        .filter(Common.isVisible)
        .filter(node => {
          const optionText = Common.text(node.textContent).toLowerCase();
          return optionText === desiredLower || optionText.includes(desiredLower) || desiredLower.includes(optionText);
        });
      const best = optionsOnPage.find(node => Common.text(node.textContent).toLowerCase() === desiredLower) || optionsOnPage[0];
      if (best) {
        best.click();
        return { success: true, method: "combobox-option" };
      }

      if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", bubbles: true }));
        return { success: true, method: "combobox-enter", warning: "Text was entered, but no explicit matching suggestion was detected." };
      }
      return { success: false, reason: "combobox-option-not-found" };
    },

    async fillField(spec, value) {
      if (value === null || value === undefined || value === "") return { success: false, reason: "empty-value" };
      const element = Common.findField(spec);
      if (!element) return { success: false, reason: "field-not-found" };
      const role = element.getAttribute?.("role");
      const autocomplete = element.getAttribute?.("aria-autocomplete") || element.getAttribute?.("autocomplete");
      if (role === "combobox" || autocomplete === "list" || autocomplete === "both") return Common.fillCombobox(element, value);
      return Common.fillNativeField(element, value);
    },

    fileInputs(spec = {}) {
      const found = [];
      const seen = new Set();
      const add = input => {
        if (!(input instanceof HTMLInputElement) || input.type !== "file" || seen.has(input)) return;
        seen.add(input);
        found.push(input);
      };
      for (const selector of spec.selectors || []) {
        try { document.querySelectorAll(selector).forEach(add); } catch {}
      }
      document.querySelectorAll('input[type="file"]').forEach(add);
      return found;
    },

    findFileInput(spec = {}) {
      const inputs = Common.fileInputs(spec);
      return inputs.find(input => Common.isVisible(input)) || inputs[0] || null;
    },

    findFileInputNearTarget(target, spec = {}) {
      const inputs = Common.fileInputs(spec);
      if (!inputs.length) return null;
      const origin = target instanceof Element ? target : null;
      if (origin) {
        if (origin instanceof HTMLInputElement && origin.type === "file") return origin;
        let node = origin;
        for (let depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
          try {
            const nested = node.querySelector?.('input[type="file"]');
            if (nested instanceof HTMLInputElement) return nested;
          } catch {}
        }
      }
      const scored = inputs.map(input => {
        let score = 0;
        const accept = String(input.accept || "").toLowerCase();
        if (accept.includes("image")) score += 8;
        if (input.multiple) score += 4;
        if (Common.isVisible(input)) score += 2;
        if (origin) {
          try {
            const inputRect = input.getBoundingClientRect();
            const originRect = origin.getBoundingClientRect();
            const dx = (inputRect.left + inputRect.width / 2) - (originRect.left + originRect.width / 2);
            const dy = (inputRect.top + inputRect.height / 2) - (originRect.top + originRect.height / 2);
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (Number.isFinite(distance)) score += Math.max(0, 3 - Math.min(3, distance / 300));
          } catch {}
        }
        return { input, score };
      }).sort((a, b) => b.score - a.score);
      return scored[0]?.input || null;
    },

    async buildImageFiles(photos, maxCount = 20) {
      const selected = (photos || []).slice(0, maxCount);
      const files = [];
      const errors = [];
      for (let index = 0; index < selected.length; index += 1) {
        const url = typeof selected[index] === "string" ? selected[index] : selected[index]?.url;
        if (!url) continue;
        try {
          const response = await chrome.runtime.sendMessage({ action: "FETCH_IMAGE_DATA", url });
          if (!response?.success || !response.dataUrl) throw new Error(response?.error || "Image fetch failed.");
          const blob = await fetch(response.dataUrl).then(result => result.blob());
          const extension = mimeExtension(blob.type);
          files.push(new File([blob], `listing-${String(index + 1).padStart(2, "0")}.${extension}`, { type: blob.type || "image/jpeg", lastModified: Date.now() }));
        } catch (error) {
          errors.push({ url, error: error?.message || String(error) });
        }
      }
      return { files, errors };
    },

    assignFilesToInput(input, files, errors = []) {
      if (!(input instanceof HTMLInputElement) || input.type !== "file") return { success: false, uploadedCount: 0, errors, reason: "file-input-not-found" };
      if (!files?.length) return { success: false, uploadedCount: 0, errors, reason: "no-images-fetched" };
      const transfer = new DataTransfer();
      for (const file of files) transfer.items.add(file);
      try {
        input.files = transfer.files;
      } catch (assignmentError) {
        return { success: false, uploadedCount: 0, errors: [...errors, { error: assignmentError?.message || String(assignmentError) }], reason: "file-input-assignment-rejected" };
      }
      const assignedCount = input.files?.length || 0;
      if (!assignedCount) return { success: false, uploadedCount: 0, errors, reason: "file-input-empty-after-assignment" };
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
      return {
        success: true,
        uploadedCount: assignedCount,
        requestedCount: files.length,
        errors,
        method: "file-input-datatransfer",
        inputAccept: input.accept || "",
        inputMultiple: Boolean(input.multiple)
      };
    },

    async transferImages(photos, input, maxCount = 20) {
      const built = await Common.buildImageFiles(photos, maxCount);
      return Common.assignFilesToInput(input, built.files, built.errors);
    },

    async dispatchImagesToDropTarget(photos, target, maxCount = 20) {
      if (!(target instanceof Element)) return { success: false, uploadedCount: 0, reason: "drop-target-not-found" };
      const built = await Common.buildImageFiles(photos, maxCount);
      if (!built.files.length) return { success: false, uploadedCount: 0, errors: built.errors, reason: "no-images-fetched" };
      const transfer = new DataTransfer();
      for (const file of built.files) transfer.items.add(file);
      const init = { bubbles: true, cancelable: true, composed: true, dataTransfer: transfer };
      target.dispatchEvent(new DragEvent("dragenter", init));
      target.dispatchEvent(new DragEvent("dragover", init));
      target.dispatchEvent(new DragEvent("drop", init));
      return { success: true, uploadedCount: built.files.length, requestedCount: built.files.length, errors: built.errors, method: "synthetic-drop-fallback" };
    },

    buildFieldResult(field, result) {
      return { field, success: Boolean(result?.success), method: result?.method || "", reason: result?.reason || "", warning: result?.warning || "" };
    }
  };

  function mimeExtension(type) {
    if (type === "image/png") return "png";
    if (type === "image/webp") return "webp";
    if (type === "image/gif") return "gif";
    return "jpg";
  }

  namespace.Common = Common;
})();
