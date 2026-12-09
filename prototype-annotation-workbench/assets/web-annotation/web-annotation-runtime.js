(() => {
  const dataNode = document.getElementById("prototypeAnnotationData");
  const root = document.getElementById("prototypeAnnotationRoot");
  const markerLayer = document.getElementById("protoWebMarkerLayer");
  const launcher = document.getElementById("protoWebLauncher");
  const launcherCount = document.getElementById("protoWebLauncherCount");
  const menu = document.getElementById("protoWebMenu");
  const menuCount = document.getElementById("protoWebMenuCount");
  const pageToggle = document.getElementById("protoWebPageToggle");
  const openDocsButton = document.getElementById("protoWebOpenDocs");
  const panel = document.getElementById("protoWebPanel");
  const panelHeader = document.getElementById("protoWebPanelHeader");
  const panelHeading = document.getElementById("protoWebPanelHeading");
  const content = document.getElementById("protoWebContent");
  const pageCount = document.getElementById("protoWebPageCount");
  const prevButton = document.getElementById("protoWebPrev");
  const nextButton = document.getElementById("protoWebNext");
  const collapseButton = document.getElementById("protoWebCollapse");
  const closeButton = document.getElementById("protoWebClose");
  const docsBackdrop = document.getElementById("protoWebDocsBackdrop");
  const docsNav = document.getElementById("protoWebDocsNav");
  const docsBody = document.getElementById("protoWebDocsBody");
  const docsContent = document.getElementById("protoWebDocsContent");
  const docsMeta = document.getElementById("protoWebDocsMeta");
  const docsCloseButton = document.getElementById("protoWebDocsClose");
  const menuFloatModeButton = document.getElementById("protoWebMenuModeFloat");
  const openReviewButton = document.getElementById("protoWebOpenReview");
  const reviewWorkspace = document.getElementById("protoWebReviewWorkspace");
  const reviewCanvas = document.getElementById("protoWebReviewCanvas");
  const reviewScrollArea = document.getElementById("protoWebReviewScrollArea");
  const reviewZoom = document.getElementById("protoWebReviewZoom");
  const reviewZoomOut = document.getElementById("protoWebReviewZoomOut");
  const reviewZoomIn = document.getElementById("protoWebReviewZoomIn");
  const reviewPrototypeFrame = document.getElementById("protoWebReviewPrototypeFrame");
  const reviewLeftSplitter = document.getElementById("protoWebReviewSplitterLeft");
  const reviewRightSplitter = document.getElementById("protoWebReviewSplitterRight");
  const reviewFloatModeButton = document.getElementById("protoWebReviewModeFloat");
  const reviewColumnsModeButton = document.getElementById("protoWebReviewModeColumns");
  const reviewCollapseLeftButton = document.getElementById("protoWebReviewCollapseLeft");
  const reviewExpandLeftButton = document.getElementById("protoWebReviewExpandLeft");
  const reviewCollapseRightButton = document.getElementById("protoWebReviewCollapseRight");
  const reviewExpandRightButton = document.getElementById("protoWebReviewExpandRight");
  const reviewDocsNav = document.getElementById("protoWebReviewDocsNav");
  const reviewDocsBody = document.getElementById("protoWebReviewDocsBody");
  const reviewNoteList = document.getElementById("protoWebReviewNoteList");
  const reviewNoteCount = document.getElementById("protoWebReviewNoteCount");
  const reviewRangeControl = document.getElementById("protoWebReviewRange");
  const reviewLocateStatus = document.getElementById("protoWebReviewLocateStatus");
  const reviewNoteToggle = document.getElementById("protoWebReviewNoteToggle");
  const reviewScopeLabel = document.getElementById("protoWebReviewScope");

  if (!dataNode || !root) return;

  let annotationData;
  try {
    annotationData = JSON.parse(dataNode.textContent);
  } catch (error) {
    console.error("原型标注数据解析失败", error);
    root.hidden = true;
    return;
  }

  const annotations = Array.isArray(annotationData.annotations) ? annotationData.annotations : [];
  let scopes = Array.isArray(annotationData.scopes) ? annotationData.scopes : [];
  const globalSections = Array.isArray(annotationData.globalSections) ? annotationData.globalSections : [];
  const storageKey = `protoWeb-ui:${annotationData.prototypeId || "prototype"}`;
  const reviewStorageKey = `protoWeb-review:${annotationData.prototypeId || "prototype"}`;
  const reviewOptions = annotationData.review && typeof annotationData.review === "object" ? annotationData.review : {};
  const reviewDesignWidth = Number(reviewOptions.designWidth) > 0 ? Number(reviewOptions.designWidth) : 1920;
  const reviewDesignHeight = Number(reviewOptions.designHeight) > 0 ? Number(reviewOptions.designHeight) : 1080;
  const reviewCanvasMargin = 16;
  const reviewPlacementAnchors = new Map();
  const businessControlSelector = "a[href],button,input,select,textarea,label,summary,[role='button'],[role='link'],[role='combobox'],[role='switch'],[contenteditable='true']";
  const tdesignPanelSelector = ".t-dialog__ctx .t-dialog,.t-drawer__wrapper .t-drawer";
  let enabled = false;
  let currentNoteId = "";
  let currentPanelNotes = [];
  let currentPanelScope = "";
  let panelScopeMismatchSince = 0;
  let currentGlobalSectionId = globalSections[0]?.id || "";
  let layoutFrame = 0;
  let contextRefreshFrame = 0;
  let contextRefreshUntil = 0;
  let saveTimer = 0;
  let mermaidRenderCounter = 0;
  let restoredPanelSize = { width: 440, height: 460 };
  let annotationAuditTimer = 0;
  let reviewLayoutFrame = 0;
  let reviewSyncFrame = 0;
  let reviewRenderVersion = 0;
  let reviewRange = "current";
  let locateVersion = 0;
  let reviewActiveNoteId = "";
  let reviewContextSignature = "";
  let reviewPendingSignature = "";
  let launcherPlacementBeforeReview = null;
  let implicitOverlayContext = null;
  const rootFallbackBaseZIndex = 2147483000;
  const rootFallbackMaxZIndex = 2147483646;

  openDocsButton.hidden = globalSections.length === 0;

  let configuredMermaid;
  function configureMermaid(mermaid) {
    if (configuredMermaid === mermaid) return;
    configuredMermaid = mermaid;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      themeVariables: {
        primaryColor: "#F0F9FF",
        primaryTextColor: "#223355",
        primaryBorderColor: "#3388FF",
        lineColor: "#6B7A99",
        secondaryColor: "#E8F4FF",
        tertiaryColor: "#F5F7FA",
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif',
        fontSize: "14px"
      },
      flowchart: { curve: "basis", htmlLabels: true }
    });
  }

  function readPreferences() {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}") || {};
    } catch (error) {
      return {};
    }
  }

  function savePreferences() {
    if (isReviewMode()) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const launcherRect = launcher.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const preferences = {
        launcher: { left: launcherRect.left, top: launcherRect.top },
        panel: {
          left: panelRect.left,
          top: panelRect.top,
          width: panel.classList.contains("is-collapsed") ? restoredPanelSize.width : panelRect.width,
          height: panel.classList.contains("is-collapsed") ? restoredPanelSize.height : panelRect.height
        }
      };
      try {
        localStorage.setItem(storageKey, JSON.stringify(preferences));
      } catch (error) {}
    }, 120);
  }

  function restorePreferences() {
    const preferences = readPreferences();
    if (preferences.launcher) {
      launcher.style.left = `${preferences.launcher.left}px`;
      launcher.style.top = `${preferences.launcher.top}px`;
      launcher.style.right = "auto";
      launcher.style.bottom = "auto";
    }
    if (preferences.panel) {
      const width = Math.max(320, Number(preferences.panel.width) || 440);
      const height = Math.max(220, Number(preferences.panel.height) || 460);
      restoredPanelSize = { width, height };
      panel.style.left = `${Number(preferences.panel.left) || Math.max(24, window.innerWidth - width - 88)}px`;
      panel.style.top = `${Number(preferences.panel.top) || 92}px`;
      panel.style.width = `${width}px`;
      panel.style.height = `${height}px`;
    } else {
      panel.style.left = `${Math.max(24, window.innerWidth - 528)}px`;
      panel.style.top = "92px";
    }
  }

  function isElementVisible(element, requireViewport = false) {
    if (!element) return false;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    if (element.hidden || element.getAttribute("aria-hidden") === "true") return false;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (!requireViewport) return true;
    return rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
  }

  function isScopeCandidateVisible(item) {
    if (!item?.node || !isElementRenderable(item.node, document.body)) return false;
    if (item.scope.startsWith("page:") && item.node.matches('[role="tab"][aria-controls]')) {
      const panel = document.getElementById(item.node.getAttribute("aria-controls"));
      return item.node.getAttribute("aria-selected") !== "false" && isElementRenderable(panel, document.body);
    }
    if (item.layer > 0 || !item.scope.startsWith("page:")) {
      const style = getComputedStyle(item.node);
      if (style.pointerEvents === "none") return false;
    }
    return true;
  }

  function rememberImplicitOverlayScope(target) {
    const trigger = target?.closest?.("[data-proto-route],[data-drawer],[data-modal],[data-dialog]");
    if (!trigger) return;
    let scope = trigger.dataset.protoRoute || "";
    let kind = "";
    if (scope.includes(":")) {
      kind = scope.split(":", 1)[0];
    } else if (trigger.dataset.drawer) {
      kind = "drawer";
      scope = `drawer:${trigger.dataset.drawer}`;
    } else if (trigger.dataset.modal) {
      kind = "modal";
      scope = `modal:${trigger.dataset.modal}`;
    } else if (trigger.dataset.dialog) {
      kind = "modal";
      scope = `modal:${trigger.dataset.dialog}`;
    }
    if (!scope || !kind) return;
    implicitOverlayContext = { scope, kind };
    scheduleContextRefresh(true);
  }

  function getImplicitOverlayContext() {
    if (!implicitOverlayContext) return null;
    const selectors = implicitOverlayContext.kind === "drawer"
      ? ".drawer-overlay.open,.drawer.open,[data-drawer-overlay].open,[data-drawer-overlay][aria-hidden='false']"
      : ".modal-overlay.open,.dialog-overlay.open,.modal.open,.dialog.open,[role='dialog'][aria-modal='true']";
    const overlays = Array.from(document.querySelectorAll(selectors))
      .filter(node => isElementVisible(node, true));
    if (!overlays.length) return null;
    overlays.sort((a, b) => {
      const zA = Number.parseInt(getComputedStyle(a).zIndex, 10) || 0;
      const zB = Number.parseInt(getComputedStyle(b).zIndex, 10) || 0;
      return zA - zB || (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    });
    const overlay = overlays[overlays.length - 1];
    const panelSelector = implicitOverlayContext.kind === "drawer"
      ? ".drawer,[role='dialog'],aside"
      : "[role='dialog'],.modal,.dialog";
    const panel = Array.from(overlay.querySelectorAll(panelSelector)).find(node => isElementVisible(node, true));
    return {
      node: panel || overlay,
      scope: implicitOverlayContext.scope,
      layer: implicitOverlayContext.kind === "drawer" ? 20 : 30,
      implicit: true
    };
  }

  function isElementRenderable(element, scopeNode) {
    if (!element || !element.isConnected) return false;
    let current = element;
    while (current && current.nodeType === 1) {
      const style = getComputedStyle(current);
      if (current.hidden || current.getAttribute("aria-hidden") === "true") return false;
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      if (current === scopeNode || current === document.body) break;
      current = current.parentElement;
    }
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isElementUndersized(element) {
    const rect = element.getBoundingClientRect();
    return rect.width < 4 || rect.height < 4;
  }

  function getClippedTargetRect(target) {
    if (!target) return null;
    const original = target.getBoundingClientRect();
    let left = Math.max(0, original.left);
    let top = Math.max(0, original.top);
    let right = Math.min(window.innerWidth, original.right);
    let bottom = Math.min(window.innerHeight, original.bottom);
    let parent = target.parentElement;

    while (parent && parent !== document.body) {
      const style = getComputedStyle(parent);
      if (parent === reviewPrototypeFrame || /(auto|scroll|hidden|clip)/.test(`${style.overflow}${style.overflowX}${style.overflowY}`)) {
        const rect = parent.getBoundingClientRect();
        left = Math.max(left, rect.left);
        top = Math.max(top, rect.top);
        right = Math.min(right, rect.right);
        bottom = Math.min(bottom, rect.bottom);
      }
      parent = parent.parentElement;
    }

    if (right <= left || bottom <= top) return null;
    return { original, visible: { left, top, right, bottom } };
  }

  function markerPosition(clipped, x, y) {
    const boundary = isReviewMode() ? reviewCanvas.getBoundingClientRect() : {
      left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight
    };
    const left = Math.max(clipped.visible.left, Math.min(clipped.visible.right, clipped.original.left + clipped.original.width * x));
    const top = Math.max(clipped.visible.top, Math.min(clipped.visible.bottom, clipped.original.top + clipped.original.height * y));
    const radius = 15;
    const fits = (px, py) => {
      if (px - radius < boundary.left || px + radius > boundary.right || py - radius < boundary.top || py + radius > boundary.bottom) return false;
      return [[0, 0], [-radius, 0], [radius, 0], [0, -radius], [0, radius]].every(([dx, dy]) => {
        const hit = document.elementsFromPoint(px + dx, py + dy).find(node => reviewPrototypeFrame.contains(node) || !root.contains(node));
        return !hit?.closest(businessControlSelector);
      });
    };
    const rect = clipped.visible;
    return [
      [left, top],
      [rect.right + radius, top],
      [rect.left - radius, top],
      [left, rect.bottom + radius],
      [left, rect.top - radius]
    ].find(([px, py]) => fits(px, py)) || null;
  }

  function isPopoverOpen() {
    try {
      return root.matches(":popover-open");
    } catch (error) {
      return false;
    }
  }

  function inspectHostLayers() {
    let maxZIndex = 0;
    let maxElement = null;
    document.body.querySelectorAll("*").forEach(element => {
      if (element === root || root.contains(element)) return;
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return;
      const zIndex = Number.parseInt(style.zIndex, 10);
      if (!Number.isFinite(zIndex) || zIndex <= maxZIndex) return;
      maxZIndex = zIndex;
      maxElement = element;
    });
    return {
      maxZIndex,
      maxElement: maxElement ? `${maxElement.tagName.toLowerCase()}${maxElement.id ? `#${maxElement.id}` : ""}${maxElement.classList.length ? `.${Array.from(maxElement.classList).join(".")}` : ""}` : ""
    };
  }

  function ensureAnnotationLayer(reorderTopLayer = false) {
    const supportsPopover = typeof root.showPopover === "function" && typeof root.hidePopover === "function";
    if (supportsPopover) {
      try {
        if (reorderTopLayer && isPopoverOpen()) root.hidePopover();
        if (!isPopoverOpen()) root.showPopover();
        root.dataset.protoWebLayerMode = "top-layer";
        if (root.style.zIndex !== String(rootFallbackMaxZIndex)) root.style.zIndex = String(rootFallbackMaxZIndex);
        return;
      } catch (error) {
        console.warn("标注层进入浏览器 top layer 失败，已切换到 z-index 兜底", error);
      }
    }

    root.removeAttribute("popover");
    const audit = inspectHostLayers();
    const nextZIndex = Math.min(rootFallbackMaxZIndex, Math.max(rootFallbackBaseZIndex, audit.maxZIndex + 100));
    if (root.style.zIndex !== String(nextZIndex)) root.style.zIndex = String(nextZIndex);
    root.dataset.protoWebLayerMode = "z-index";
    if (audit.maxZIndex >= rootFallbackMaxZIndex) {
      console.error("业务界面已占用浏览器最大 z-index，无法保证标注层始终位于最上层", audit);
    }
  }

  function getLauncherHitAudit() {
    const rect = launcher.getBoundingClientRect();
    const x = Math.min(window.innerWidth - 1, Math.max(0, rect.left + rect.width / 2));
    const y = Math.min(window.innerHeight - 1, Math.max(0, rect.top + rect.height / 2));
    const hit = document.elementFromPoint(x, y);
    return {
      clickable: Boolean(hit && (hit === launcher || launcher.contains(hit))),
      hitElement: hit ? `${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id}` : ""}` : "",
      point: { x, y }
    };
  }

  function scheduleAnnotationAudit() {
    window.clearTimeout(annotationAuditTimer);
    annotationAuditTimer = window.setTimeout(() => {
      ensureAnnotationLayer(false);
      const hitAudit = getLauncherHitAudit();
      root.dataset.protoWebLauncherClickable = String(hitAudit.clickable);
      if (!hitAudit.clickable) {
        ensureAnnotationLayer(true);
        requestAnimationFrame(() => {
          const repairedAudit = getLauncherHitAudit();
          root.dataset.protoWebLauncherClickable = String(repairedAudit.clickable);
          if (!repairedAudit.clickable) console.error("原型标注入口被业务界面遮挡", repairedAudit);
        });
      }
    }, 40);
  }

  function getScopeContext() {
    const candidates = Array.from(document.querySelectorAll("[data-proto-scope]"))
      .map((node, index) => ({
        node,
        index,
        scope: node.dataset.protoScope,
        layer: Number(node.dataset.protoLayer) || 0
      }))
      .filter(item => item.scope && isScopeCandidateVisible(item));

    const explicitOverlays = candidates.filter(item => item.layer > 0 || !item.scope.startsWith("page:"));
    const tdesignOverlays = Array.from(document.querySelectorAll(tdesignPanelSelector)).filter(node => isScopeCandidateVisible({ node, layer: 1 }));
    if (tdesignOverlays.length) {
      const stack = node => Number(getComputedStyle(node.closest(".t-dialog__ctx,.t-drawer__wrapper")).zIndex) || 0;
      const node = tdesignOverlays.sort((a, b) => stack(a) - stack(b)).at(-1);
      const scope = node.dataset.protoScope || (node.matches(".t-drawer") ? "drawer:unannotated" : "modal:unannotated");
      if (!explicitOverlays.some(item => item.node !== node && node.contains(item.node))) {
        return resolveCustomScope({ node, scope, layer: stack(node) });
      }
    }
    if (explicitOverlays.length) {
      explicitOverlays.sort((a, b) => a.layer - b.layer || a.index - b.index);
      return resolveCustomScope(explicitOverlays[explicitOverlays.length - 1]);
    }

    const implicitOverlay = getImplicitOverlayContext();
    if (implicitOverlay) return resolveCustomScope(implicitOverlay);

    if (candidates.length) {
      candidates.sort((a, b) => a.layer - b.layer || a.index - b.index);
      return resolveCustomScope(candidates[candidates.length - 1]);
    }

    const activePage = document.querySelector(".page.active[id]");
    if (activePage) {
      return resolveCustomScope({ node: activePage, scope: `page:${activePage.id.replace(/^page-/, "")}`, layer: 0 });
    }

    return resolveCustomScope({ node: document.body, scope: document.body.dataset.protoScope || "page:default", layer: 0 });
  }

  function resolveCustomScope(context) {
    for (const scope of scopes) {
      if (!scope.target) continue;
      try {
        const target = document.querySelector(scope.target);
        if (!target || !isElementRenderable(target, document.body)) continue;
        if (target === context.node || context.node.contains(target)) {
          return { ...context, node: target, scope: scope.id, title: scope.title };
        }
      } catch (error) {
        continue;
      }
    }
    return context;
  }

  function getScopeNotes(scope = getScopeContext().scope) {
    return annotations.filter(note => note.scope === scope || (scope.startsWith("page:") && note.scope === "page:*"));
  }

  function findPageTargetOutsideScope(note, context) {
    const { node, scope, layer } = context;
    if (layer > 0 || !scope.startsWith("page:")) return null;
    const app = node.closest("[data-proto-app]");
    if (!app || app === node) return null;
    if (node.matches('[role="tab"][aria-controls]')) {
      const panel = document.getElementById(node.getAttribute("aria-controls"));
      if (!panel || !app.contains(panel) || !isElementRenderable(panel, document.body)) return null;
      const panelScope = panel.closest("[data-proto-scope]");
      if (panelScope && panelScope !== app && panelScope.dataset.protoScope !== scope) return null;
      const matches = Array.from(panel.querySelectorAll(note.target)).filter(target => (
        target.closest("[data-proto-scope]") === panelScope
        && !target.closest("dialog,[role='dialog'],[aria-modal='true']," + tdesignPanelSelector)
        && isElementRenderable(target, panel)
      ));
      return matches.length === 1 ? matches[0] : null;
    }
    const pageFamily = scope.split(":").slice(0, 2).join(":");
    const enclosingPage = node.parentElement.closest("[data-proto-scope]");
    if (enclosingPage && app.contains(enclosingPage)
      && enclosingPage.dataset.protoScope.split(":").slice(0, 2).join(":") !== pageFamily) return null;
    const main = node.parentElement.closest(".page[id],main,[role='main']");
    const isPageHeading = node.matches("h1,h2,h3,h4,h5,h6,header,[role='heading'],.page-title,.page-head");
    const owner = enclosingPage && app.contains(enclosingPage)
      ? enclosingPage
      : isPageHeading ? node.parentElement : main && app.contains(main) ? main : app;
    const boundary = "[data-proto-scope],.page[id],[role='tabpanel']";
    const ownerBoundary = owner.closest(boundary);
    const matches = Array.from(owner.querySelectorAll(note.target)).filter(target => {
      if (node.contains(target) || !isElementRenderable(target, document.body)) return false;
      if (target.closest(boundary) !== ownerBoundary) return false;
      if (target.closest("dialog,[role='dialog'],[aria-modal='true']," + tdesignPanelSelector)) return false;
      const tab = target.closest("[role='tab'],[data-proto-tab],[data-tab]");
      if (!tab) return isPageHeading || note.scope === "page:*" ||
        Boolean(target.closest("h1,h2,h3,h4,h5,h6,[role='heading'],.page-title"));
      if (tab.getAttribute("aria-selected") === "false") return false;
      const controlled = tab.getAttribute("aria-controls");
      const panel = controlled && document.getElementById(controlled);
      const route = tab.dataset.protoRoute;
      return (!controlled || (panel && (panel.contains(node) || node.contains(panel))))
        && (!route?.startsWith("page:") || route === scope || route === pageFamily);
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function findTarget(note, context) {
    if (!note.target) return null;
    const scopeNode = context.node;
    try {
      if (scopeNode?.matches?.(note.target)) return scopeNode;
      const scoped = scopeNode?.querySelector?.(note.target);
      if (scoped) return scoped;
      return findPageTargetOutsideScope(note, context);
    } catch (error) {
      console.warn(`标注 ${note.id || note.title || "未命名"} 的 target 选择器无效`, error);
      return null;
    }
  }

  function getRenderableScopeNotes(context = getScopeContext()) {
    return getScopeNotes(context.scope).filter(note => isElementRenderable(findTarget(note, context), context.node));
  }

  function renderMarkers() {
    const context = getScopeContext();
    const notes = getRenderableScopeNotes(context);
    const existingMarkers = new Map(Array.from(markerLayer.querySelectorAll(".protoWeb-marker"))
      .map(marker => [marker.dataset.annotationId, marker]));
    const desiredIds = new Set();
    launcherCount.textContent = String(notes.length);
    menuCount.textContent = `当前页面 ${notes.length} 条`;
    launcher.title = `打开原型标注菜单（当前页面 ${notes.length} 条）`;
    pageToggle.setAttribute("aria-checked", String(enabled));
    pageToggle.setAttribute("aria-label", enabled ? "隐藏页面标注" : "显示页面标注");
    if (!enabled || docsBackdrop.classList.contains("is-open")) {
      existingMarkers.forEach(marker => marker.remove());
      return;
    }

    notes.forEach((note, index) => {
      const target = findTarget(note, context);
      if (!isElementVisible(target, true)) return;
      const clipped = getClippedTargetRect(target);
      if (!clipped) return;
      const xValue = Number(note.x);
      const yValue = Number(note.y);
      const x = Number.isFinite(xValue) ? Math.min(1, Math.max(0, xValue)) : 0.5;
      const y = Number.isFinite(yValue) ? Math.min(1, Math.max(0, yValue)) : 0.5;
      const position = markerPosition(clipped, x, y);
      if (!position) return;
      const [left, top] = position;
      desiredIds.add(note.id);
      let marker = existingMarkers.get(note.id);
      if (!marker) {
        marker = document.createElement("button");
        marker.type = "button";
        marker.className = "protoWeb-marker";
        marker.dataset.annotationId = note.id;
        marker.addEventListener("click", event => {
          event.stopPropagation();
          const boundNote = marker.__protoWebNote;
          if (!boundNote) return;
          if (isReviewMode()) {
            setReviewActiveNote(boundNote.id);
            scrollReviewCardIntoView(boundNote.id);
          } else {
            openNote(boundNote, marker.__protoWebScopeNotes, marker.__protoWebScope);
          }
        });
      }
      marker.__protoWebNote = note;
      marker.__protoWebScopeNotes = notes;
      marker.__protoWebScope = context.scope;
      marker.classList.toggle("is-active", note.id === currentNoteId);
      marker.textContent = String(index + 1);
      marker.style.left = `${left}px`;
      marker.style.top = `${top}px`;
      marker.title = note.title;
      marker.setAttribute("aria-label", `标注 ${index + 1}：${note.title}`);
      const currentAtIndex = markerLayer.children[index];
      if (currentAtIndex !== marker) markerLayer.insertBefore(marker, currentAtIndex || null);
    });
    existingMarkers.forEach((marker, id) => {
      if (!desiredIds.has(id)) marker.remove();
    });
  }

  function scheduleMarkerLayout() {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      renderMarkers();
    });
  }

  function clampPanel() {
    if (!panel.classList.contains("is-open")) return;
    const rect = panel.getBoundingClientRect();
    const margin = 12;
    const left = Math.min(Math.max(margin, rect.left), Math.max(margin, window.innerWidth - rect.width - margin));
    const top = Math.min(Math.max(margin, rect.top), Math.max(margin, window.innerHeight - rect.height - margin));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  function clampLauncher() {
    if (isReviewMode() || !isElementVisible(launcher)) return;
    const rect = launcher.getBoundingClientRect();
    if (!launcher.style.left) return;
    launcher.style.left = `${Math.min(Math.max(8, rect.left), window.innerWidth - rect.width - 8)}px`;
    launcher.style.top = `${Math.min(Math.max(8, rect.top), window.innerHeight - rect.height - 8)}px`;
  }

  function positionMenu() {
    if (!menu.classList.contains("is-open")) return;
    const launcherRect = launcher.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const margin = 8;
    const left = Math.min(Math.max(margin, launcherRect.right - menuRect.width), window.innerWidth - menuRect.width - margin);
    let top = launcherRect.top - menuRect.height - 10;
    if (top < margin) top = launcherRect.bottom + 10;
    top = Math.min(top, window.innerHeight - menuRect.height - margin);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  function closeMenu() {
    menu.classList.remove("is-open");
    launcher.setAttribute("aria-expanded", "false");
  }

  function toggleMenu() {
    const willOpen = !menu.classList.contains("is-open");
    menu.classList.toggle("is-open", willOpen);
    launcher.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) positionMenu();
  }

  async function renderMermaidBlocks(renderRoot) {
    const blocks = Array.from(renderRoot.querySelectorAll("pre code.language-mermaid"));
    if (!blocks.length) return;
    for (const block of blocks) {
      const pre = block.closest("pre");
      const container = document.createElement("div");
      container.className = "protoWeb-mermaid";
      try {
        const mermaid = window.mermaid || await window.__loadPrototypeMermaid?.();
        if (!mermaid) return;
        configureMermaid(mermaid);
        const result = await mermaid.render(`protoWeb-mermaid-${++mermaidRenderCounter}`, block.textContent.trim());
        container.innerHTML = result.svg;
        if (result.bindFunctions) result.bindFunctions(container);
        pre.replaceWith(container);
      } catch (error) {
        pre.classList.add("protoWeb-mermaid-error");
        console.error("标注流程图渲染失败", error);
      }
    }
  }

  async function renderRichContent(renderRoot, item) {
    if (item.format === "html" || !window.marked) {
      renderRoot.innerHTML = item.content || "";
    } else {
      renderRoot.innerHTML = window.marked.parse(item.content || "", { gfm: true, breaks: true });
    }
    await renderMermaidBlocks(renderRoot);
  }

  async function renderPanel(note, notes = currentPanelNotes) {
    const index = notes.findIndex(item => item.id === note.id);
    panelHeading.textContent = note.title;
    await renderRichContent(content, note);
    pageCount.textContent = `${index + 1} / ${notes.length}`;
    prevButton.disabled = index <= 0;
    nextButton.disabled = index < 0 || index >= notes.length - 1;
  }

  function openNote(noteOrId, scopeNotes = null, scope = "") {
    const note = typeof noteOrId === "object"
      ? noteOrId
      : annotations.find(item => item.id === noteOrId);
    if (!note) {
      console.warn("未找到要打开的标注", noteOrId);
      return;
    }
    const context = getScopeContext();
    const fallbackNotes = getRenderableScopeNotes(context);
    const candidateNotes = Array.isArray(scopeNotes) && scopeNotes.some(item => item.id === note.id)
      ? scopeNotes
      : fallbackNotes;
    currentPanelNotes = candidateNotes.some(item => item.id === note.id) ? candidateNotes : [note];
    currentPanelScope = scope || context.scope;
    panelScopeMismatchSince = 0;
    currentNoteId = note.id;
    panel.classList.add("is-open");
    panel.classList.remove("is-collapsed");
    collapseButton.textContent = "−";
    collapseButton.title = "收起标注窗口";
    renderPanel(note, currentPanelNotes).catch(error => {
      console.error("标注内容渲染失败", error);
      content.innerHTML = "<p>标注内容暂时无法显示。</p>";
    });
    requestAnimationFrame(() => {
      clampPanel();
      renderMarkers();
    });
  }

  function closePanel() {
    currentNoteId = "";
    currentPanelNotes = [];
    currentPanelScope = "";
    panelScopeMismatchSince = 0;
    panel.classList.remove("is-open", "is-collapsed");
    collapseButton.textContent = "−";
    renderMarkers();
  }

  function movePanel(step) {
    const notes = currentPanelNotes.length ? currentPanelNotes : getRenderableScopeNotes();
    const index = notes.findIndex(note => note.id === currentNoteId);
    const targetIndex = index + step;
    if (targetIndex >= 0 && targetIndex < notes.length) openNote(notes[targetIndex], notes, currentPanelScope);
  }

  function toggleAnnotations() {
    enabled = !enabled;
    launcher.classList.toggle("is-active", enabled);
    pageToggle.setAttribute("aria-checked", String(enabled));
    syncReviewToggle();
    if (!enabled) closePanel();
    else renderMarkers();
  }

  function renderGlobalNav() {
    docsNav.replaceChildren();
    globalSections.forEach(section => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = section.title;
      button.classList.toggle("is-active", section.id === currentGlobalSectionId);
      button.addEventListener("click", () => renderGlobalSection(section.id));
      docsNav.appendChild(button);
    });
  }

  async function renderGlobalSection(id) {
    const section = globalSections.find(item => item.id === id) || globalSections[0];
    if (!section) return;
    currentGlobalSectionId = section.id;
    renderGlobalNav();
    docsBody.scrollTop = 0;
    try {
      await renderRichContent(docsContent, section);
    } catch (error) {
      console.error("全局原型说明渲染失败", error);
      docsContent.innerHTML = "<p>原型说明暂时无法显示。</p>";
    }
  }

  function openGlobalDocs() {
    if (!globalSections.length) return;
    closeMenu();
    docsBackdrop.classList.add("is-open");
    closePanel();
    markerLayer.replaceChildren();
    const meta = annotationData.globalMeta || {};
    docsMeta.textContent = `${meta.version || "V0.1"} · 更新于 ${meta.updatedAt || "未记录"}`;
    renderGlobalSection(currentGlobalSectionId || globalSections[0].id);
    requestAnimationFrame(() => docsCloseButton.focus());
  }

  function closeGlobalDocs() {
    docsBackdrop.classList.remove("is-open");
    renderMarkers();
    launcher.focus();
  }

  function isReviewMode() {
    return document.body.classList.contains("protoWeb-review-mode");
  }

  function readReviewPreferences() {
    try {
      return JSON.parse(localStorage.getItem(reviewStorageKey) || "{}") || {};
    } catch (error) {
      return {};
    }
  }

  function getDefaultReviewSideWidth(side) {
    if (window.innerWidth <= 1440) return side === "left" ? 300 : 340;
    return side === "left" ? 360 : 380;
  }

  function getReviewSideWidth(side) {
    const property = side === "left" ? "--protoWeb-review-left-width" : "--protoWeb-review-right-width";
    return Number.parseFloat(getComputedStyle(reviewWorkspace).getPropertyValue(property)) || getDefaultReviewSideWidth(side);
  }

  function setReviewSideWidth(side, requestedWidth) {
    const minimum = side === "left" ? 260 : 300;
    const hardMaximum = side === "left" ? 760 : 640;
    const otherSide = side === "left" ? "right" : "left";
    const ownCollapsed = reviewWorkspace.classList.contains(side === "left" ? "is-left-collapsed" : "is-right-collapsed");
    const otherCollapsed = reviewWorkspace.classList.contains(otherSide === "left" ? "is-left-collapsed" : "is-right-collapsed");
    const otherTrack = otherCollapsed ? 44 : getReviewSideWidth(otherSide);
    const splitterWidth = (ownCollapsed ? 0 : 8) + (otherCollapsed ? 0 : 8);
    const availableMaximum = window.innerWidth - otherTrack - splitterWidth - 420;
    const maximum = Math.max(minimum, Math.min(hardMaximum, availableMaximum));
    const width = Math.round(Math.min(maximum, Math.max(minimum, Number(requestedWidth) || getDefaultReviewSideWidth(side))));
    const property = side === "left" ? "--protoWeb-review-left-width" : "--protoWeb-review-right-width";
    if (Math.abs(getReviewSideWidth(side) - width) > 0.5) reviewWorkspace.style.setProperty(property, `${width}px`);
    const splitter = side === "left" ? reviewLeftSplitter : reviewRightSplitter;
    splitter?.setAttribute("aria-valuemin", String(minimum));
    splitter?.setAttribute("aria-valuemax", String(maximum));
    splitter?.setAttribute("aria-valuenow", String(width));
    return width;
  }

  function normalizeReviewSideWidths() {
    setReviewSideWidth("left", getReviewSideWidth("left"));
    setReviewSideWidth("right", getReviewSideWidth("right"));
  }

  function saveReviewPreferences() {
    try {
      localStorage.setItem(reviewStorageKey, JSON.stringify({
        leftCollapsed: reviewWorkspace.classList.contains("is-left-collapsed"),
        rightCollapsed: reviewWorkspace.classList.contains("is-right-collapsed"),
        leftWidth: getReviewSideWidth("left"),
        rightWidth: getReviewSideWidth("right")
      }));
    } catch (error) {}
  }

  function applyReviewPreferences() {
    const preferences = readReviewPreferences();
    reviewWorkspace.classList.toggle("is-left-collapsed", Boolean(preferences.leftCollapsed));
    reviewWorkspace.classList.toggle("is-right-collapsed", Boolean(preferences.rightCollapsed));
    setReviewSideWidth("left", Number(preferences.leftWidth) || getDefaultReviewSideWidth("left"));
    setReviewSideWidth("right", Number(preferences.rightWidth) || getDefaultReviewSideWidth("right"));
  }

  function setReviewSideCollapsed(side, collapsed) {
    reviewWorkspace.classList.toggle(side === "left" ? "is-left-collapsed" : "is-right-collapsed", collapsed);
    normalizeReviewSideWidths();
    saveReviewPreferences();
    scheduleReviewLayout();
  }

  function getReviewBusinessNodes() {
    const explicitNodes = Array.from(document.querySelectorAll("[data-proto-app], [data-proto-portal]"))
      .filter(node => !root.contains(node));
    if (explicitNodes.length) return explicitNodes;
    return Array.from(document.body.children).filter(node => {
      if (node === root || node === dataNode) return false;
      return !["SCRIPT", "STYLE", "LINK", "TEMPLATE"].includes(node.tagName);
    });
  }

  function moveBusinessIntoReviewFrame() {
    getReviewBusinessNodes().forEach(node => {
      if (!reviewPlacementAnchors.has(node)) {
        const anchor = document.createComment(`protoWeb-review-anchor:${node.id || node.className || node.tagName}`);
        node.parentNode.insertBefore(anchor, node);
        reviewPlacementAnchors.set(node, anchor);
      }
      reviewPrototypeFrame.appendChild(node);
    });
  }

  function restoreBusinessFromReviewFrame() {
    reviewPlacementAnchors.forEach((anchor, node) => {
      if (anchor.parentNode) anchor.parentNode.insertBefore(node, anchor.nextSibling);
    });
  }

  function captureLauncherPlacement() {
    launcherPlacementBeforeReview = {
      left: launcher.style.left,
      top: launcher.style.top,
      right: launcher.style.right,
      bottom: launcher.style.bottom
    };
  }

  function restoreLauncherPlacement() {
    if (!launcherPlacementBeforeReview) return;
    Object.assign(launcher.style, launcherPlacementBeforeReview);
    launcherPlacementBeforeReview = null;
  }

  function layoutReviewPrototype() {
    reviewLayoutFrame = 0;
    if (!isReviewMode()) return;
    normalizeReviewSideWidths();
    reviewPrototypeFrame.style.width = `${reviewDesignWidth}px`;
    reviewPrototypeFrame.style.height = `${reviewDesignHeight}px`;
    const availableWidth = Math.max(1, reviewCanvas.clientWidth - reviewCanvasMargin * 2);
    const availableHeight = Math.max(1, reviewCanvas.clientHeight - reviewCanvasMargin * 2);
    const fit = Math.min(availableWidth / reviewDesignWidth, availableHeight / reviewDesignHeight);
    const scale = reviewZoom && reviewZoom.value !== "fit" ? Number(reviewZoom.value) / 100 : fit;
    const left = Math.max(reviewCanvasMargin, Math.round((reviewCanvas.clientWidth - reviewDesignWidth * scale) / 2));
    const top = Math.max(reviewCanvasMargin, Math.round((reviewCanvas.clientHeight - reviewDesignHeight * scale) / 2));
    if (reviewScrollArea) {
      const zoomed = reviewZoom?.value !== "fit";
      reviewScrollArea.style.width = zoomed ? `${Math.max(reviewCanvas.clientWidth, Math.ceil(left + reviewDesignWidth * scale + reviewCanvasMargin))}px` : "100%";
      reviewScrollArea.style.height = zoomed ? `${Math.max(reviewCanvas.clientHeight, Math.ceil(top + reviewDesignHeight * scale + reviewCanvasMargin))}px` : "100%";
    }
    reviewPrototypeFrame.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
    reviewPrototypeFrame.dataset.scale = scale.toFixed(4);
    const levels = reviewZoomLevels();
    if (reviewZoomOut) reviewZoomOut.disabled = !levels.some(level => level < scale * 100 - .05);
    if (reviewZoomIn) reviewZoomIn.disabled = !levels.some(level => level > scale * 100 + .05);
    scheduleMarkerLayout();
    scheduleAnnotationAudit();
  }

  function applyReviewZoomAt(anchor) {
    const frame = reviewPrototypeFrame.getBoundingClientRect();
    const canvas = reviewCanvas.getBoundingClientRect();
    const left = anchor?.clientX ?? (canvas.left + reviewCanvas.clientWidth / 2);
    const top = anchor?.clientY ?? (canvas.top + reviewCanvas.clientHeight / 2);
    const x = (left - frame.left) / frame.width;
    const y = (top - frame.top) / frame.height;
    layoutReviewPrototype();
    const updatedFrame = reviewPrototypeFrame.getBoundingClientRect();
    if (frame.width && frame.height) {
      reviewCanvas.scrollBy(updatedFrame.left + x * updatedFrame.width - left, updatedFrame.top + y * updatedFrame.height - top);
    }
  }

  reviewZoom?.addEventListener("change", () => {
    if (!reviewZoom.selectedOptions[0]?.hasAttribute("data-wheel-zoom")) {
      reviewZoom.querySelector("[data-wheel-zoom]")?.remove();
    }
    applyReviewZoomAt();
  });

  function reviewZoomLevels() {
    return Array.from(reviewZoom?.querySelectorAll("option:not([data-wheel-zoom])") || [], option => Number(option.value)).filter(Number.isFinite);
  }

  function stepReviewZoom(direction) {
    const current = Number(reviewPrototypeFrame.dataset.scale) * 100;
    const levels = reviewZoomLevels();
    const next = direction > 0
      ? levels.find(level => level > current + .05)
      : levels.findLast(level => level < current - .05);
    if (next === undefined) return;
    reviewZoom.querySelector("[data-wheel-zoom]")?.remove();
    reviewZoom.value = String(next);
    applyReviewZoomAt();
  }

  reviewZoomOut?.addEventListener("click", () => stepReviewZoom(-1));
  reviewZoomIn?.addEventListener("click", () => stepReviewZoom(1));

  function isOnReviewCanvas(event) {
    if (reviewCanvas.contains(event.target)) return true;
    if (!event.target.closest?.(".protoWeb-marker, .proto-editor-marker")) return false;
    const { left, top, right, bottom } = reviewCanvas.getBoundingClientRect();
    return event.clientX >= left && event.clientX < right && event.clientY >= top && event.clientY < bottom;
  }

  window.addEventListener("wheel", event => {
    if (!event.ctrlKey || !event.deltaY || !isReviewMode() || !reviewZoom) return;
    if (!isOnReviewCanvas(event)) return;
    event.preventDefault();
    const current = Number(reviewPrototypeFrame.dataset.scale) * 100;
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? reviewCanvas.clientHeight : 1;
    const delta = Math.max(-120, Math.min(120, event.deltaY * unit));
    const percent = Number(Math.max(10, Math.min(200, current * Math.pow(1.2, -delta / 100))).toFixed(2));
    if (percent === current) return;
    reviewZoom.querySelector("[data-wheel-zoom]")?.remove();
    if (!reviewZoomLevels().includes(percent)) {
      const option = new Option(`${Math.round(percent)}%`, String(percent));
      option.dataset.wheelZoom = "";
      reviewZoom.add(option);
    }
    reviewZoom.value = String(percent);
    applyReviewZoomAt(event);
  }, { passive: false, capture: true });

  let spaceHeld = false;
  let reviewPan;
  let suppressPanClick = false;
  const textEntry = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']";
  const syncPanCursor = () => {
    reviewCanvas.style.cursor = reviewPan ? "grabbing" : spaceHeld ? "grab" : "";
  };
  function stopReviewPan() {
    if (!reviewPan) return;
    const { pointerId } = reviewPan;
    reviewPan = null;
    if (reviewCanvas.hasPointerCapture(pointerId)) reviewCanvas.releasePointerCapture(pointerId);
    syncPanCursor();
  }
  function releaseSpace() {
    spaceHeld = false;
    syncPanCursor();
  }
  window.addEventListener("keydown", event => {
    if (event.code !== "Space" || !isReviewMode() || event.ctrlKey || event.metaKey || event.altKey ||
      event.target.closest?.(textEntry) || event.target.closest?.("[role='dialog'].proto-editor-dialog")) return;
    if (reviewCanvas.matches(":hover")) event.preventDefault();
    spaceHeld = true;
    syncPanCursor();
  }, true);
  window.addEventListener("keyup", event => {
    if (event.code === "Space") releaseSpace();
  }, true);
  window.addEventListener("blur", () => {
    releaseSpace();
    stopReviewPan();
  });
  window.addEventListener("pointerdown", event => {
    suppressPanClick = false;
    if (!isReviewMode() || !spaceHeld || event.button !== 0 || reviewPan) return;
    if (!isOnReviewCanvas(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    reviewPan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      left: reviewCanvas.scrollLeft, top: reviewCanvas.scrollTop };
    suppressPanClick = true;
    reviewCanvas.setPointerCapture(event.pointerId);
    syncPanCursor();
  }, true);
  reviewCanvas.addEventListener("pointermove", event => {
    if (event.pointerId !== reviewPan?.pointerId) return;
    reviewCanvas.scrollTo(reviewPan.left + reviewPan.x - event.clientX, reviewPan.top + reviewPan.y - event.clientY);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    reviewCanvas.addEventListener(type, event => {
      if (event.pointerId === reviewPan?.pointerId) stopReviewPan();
    });
  }
  window.addEventListener("click", event => {
    if (!suppressPanClick || !event.detail) return;
    suppressPanClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  function scheduleReviewLayout() {
    if (!isReviewMode() || reviewLayoutFrame) return;
    reviewLayoutFrame = requestAnimationFrame(layoutReviewPrototype);
  }

  function makeReviewSplitterDraggable(splitter, side) {
    if (!splitter) return;
    let dragState = null;
    splitter.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      dragState = { pointerId: event.pointerId, startX: event.clientX, startWidth: getReviewSideWidth(side) };
      splitter.setPointerCapture(event.pointerId);
      splitter.classList.add("is-dragging");
      reviewWorkspace.classList.add("is-resizing");
      event.preventDefault();
    });
    splitter.addEventListener("pointermove", event => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      const delta = event.clientX - dragState.startX;
      setReviewSideWidth(side, dragState.startWidth + (side === "left" ? delta : -delta));
      scheduleReviewLayout();
    });
    const endDrag = event => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      dragState = null;
      splitter.classList.remove("is-dragging");
      reviewWorkspace.classList.remove("is-resizing");
      saveReviewPreferences();
      scheduleReviewLayout();
    };
    splitter.addEventListener("pointerup", endDrag);
    splitter.addEventListener("pointercancel", endDrag);
  }

  function renderReviewDocsNav() {
    reviewDocsNav.replaceChildren();
    globalSections.forEach(section => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = section.title;
      button.classList.toggle("is-active", section.id === currentGlobalSectionId);
      button.addEventListener("click", () => renderReviewSection(section.id));
      reviewDocsNav.appendChild(button);
    });
  }

  async function renderReviewSection(id) {
    const section = globalSections.find(item => item.id === id) || globalSections[0];
    if (!section) {
      reviewDocsNav.replaceChildren();
      reviewDocsBody.innerHTML = '<div class="protoWeb-review-empty">暂无原型说明</div>';
      return;
    }
    currentGlobalSectionId = section.id;
    renderReviewDocsNav();
    reviewDocsBody.scrollTop = 0;
    await renderRichContent(reviewDocsBody, section);
  }

  function getReviewScopeLabel(context) {
    if (context.title) return context.title;
    const scopeNode = context.node;
    const direct = scopes.find(scope => scope.id === context.scope)?.title
      || routeElements(`[data-proto-route="${CSS.escape(context.scope)}"]`)[0]?.textContent?.trim();
    if (!scopeNode) return direct || context.scope.replace(/^(page|drawer|modal|dialog):/, "");
    const activeNav = document.querySelector("[data-proto-page].active, [data-page-link].active, .nav-leaf.active, .menu-item.active");
    return scopeNode.dataset.protoWebTitle || scopeNode.dataset.title || direct || activeNav?.textContent?.trim() || context.scope.replace(/^(page|drawer|modal|dialog):/, "");
  }

  function syncReviewToggle() {
    if (!reviewNoteToggle) return;
    reviewNoteToggle.setAttribute("aria-checked", String(enabled));
    reviewNoteToggle.setAttribute("aria-label", enabled ? "隐藏页面标注" : "显示页面标注");
  }

  function setReviewActiveNote(noteId) {
    reviewActiveNoteId = noteId;
    reviewNoteList.querySelectorAll(".protoWeb-review-note-card").forEach(card => card.classList.toggle("is-active", card.dataset.noteId === noteId));
    markerLayer.querySelectorAll(".protoWeb-marker").forEach(marker => marker.classList.toggle("is-active", marker.dataset.annotationId === noteId));
  }

  function scrollReviewCardIntoView(noteId) {
    const card = Array.from(reviewNoteList.querySelectorAll(".protoWeb-review-note-card")).find(item => item.dataset.noteId === noteId);
    if (!card) return;
    const listRect = reviewNoteList.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const top = cardRect.top - listRect.top + reviewNoteList.scrollTop - (reviewNoteList.clientHeight - cardRect.height) / 2;
    reviewNoteList.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    card.focus({ preventScroll: true });
  }

  function highlightReviewTarget(target) {
    document.querySelectorAll(".protoWeb-review-target-highlight").forEach(node => node.classList.remove("protoWeb-review-target-highlight"));
    target.classList.add("protoWeb-review-target-highlight");
    window.setTimeout(() => target.classList.remove("protoWeb-review-target-highlight"), 1200);
  }

  function routeElements(selector, base = document) {
    if (typeof selector !== "string" || !selector) return [];
    try {
      return Array.from(base.querySelectorAll(selector)).filter(node =>
        (!root.contains(node) || reviewPrototypeFrame.contains(node))
        && isElementRenderable(node, document.body)
        && !node.matches(":disabled,[aria-disabled='true']"));
    } catch {
      return [];
    }
  }

  function noteTargetInContext(note) {
    const context = getScopeContext();
    if (context.scope !== note.scope && !(note.scope === "page:*" && context.scope.startsWith("page:"))) return null;
    const first = Array.isArray(note.route) ? note.route[0] : note.route;
    const page = typeof first === "string" && first.match(/^\[data-proto-route="(page:[^"]+)"\]$/)?.[1];
    if (page && !routeElements(`[data-proto-scope="${CSS.escape(page)}"]`).length) return null;
    const target = findTarget(note, context);
    return isElementRenderable(target, context.node) ? target : null;
  }

  function closeActiveOverlay(context) {
    const panel = context.node.closest(tdesignPanelSelector + ",dialog,[role='dialog'],[data-proto-layer]") || context.node;
    const close = routeElements("[data-proto-close],.t-dialog__close,.t-drawer__close-btn,[aria-label='关闭'],[aria-label='Close']", panel)[0];
    if (close) {
      close.click();
      return true;
    }
    if (panel.matches("dialog[open]")) {
      panel.requestClose ? panel.requestClose() : panel.close();
      return true;
    }
    return false;
  }

  async function locateBusinessNote(note) {
    const version = ++locateVersion;
    const waitFor = async (read, milliseconds = 1200) => {
      const deadline = performance.now() + milliseconds;
      while (version === locateVersion) {
        const value = read();
        if (value || performance.now() >= deadline) return value;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      return null;
    };
    const target = noteTargetInContext(note);
    if (target) return target;
    const custom = scopes.find(item => item.id === note.scope);
    const route = Array.isArray(note.route) ? note.route.slice() : typeof note.route === "string" ? [note.route] : [];
    const page = note.scope.startsWith("page:") ? note.scope.split(":")[1] : "";
    if (!route.length) {
      const scope = custom?.parentScope || note.scope;
      const scopeSelector = `[data-proto-route="${CSS.escape(scope)}"]`;
      if (custom?.route) {
        if (custom.parentScope) route.push(scopeSelector);
        route.push(custom.route);
      } else if (page) {
        const key = CSS.escape(page);
        route.push(`${scopeSelector},[data-page-link="${key}"],[data-page="${key}"],[data-route="${key}"],[data-proto-page="${key}"]`);
      } else {
        route.push(scopeSelector);
      }
    }
    // A nested route can start from the overlay already on screen.
    let context = getScopeContext();
    let start = 0;
    for (let depth = 0; depth < 8 && !context.scope.startsWith("page:") && version === locateVersion; depth += 1) {
      start = route.findLastIndex(selector => routeElements(selector, context.node).length);
      if (start >= 0) break;
      if (!closeActiveOverlay(context)) return null;
      const previous = context;
      context = await waitFor(() => {
        const next = getScopeContext();
        return next.node !== previous.node ? next : null;
      });
      if (!context) return null;
      const revealed = noteTargetInContext(note);
      if (revealed) return revealed;
      start = 0;
    }
    for (let index = start; index < route.length && version === locateVersion; index += 1) {
      const selector = route[index];
      const step = await waitFor(() => routeElements(selector)[0], 650);
      if (version !== locateVersion) return null;
      if (step) {
        const destination = step.dataset.protoRoute;
        if (!destination || destination !== getScopeContext().scope || index === route.length - 1) {
          step.click();
          document.dispatchEvent(new Event("prototype-annotation:scopechange"));
          if (destination?.startsWith("page:") && index < route.length - 1) {
            const pageScope = await waitFor(() => routeElements(`[data-proto-scope="${CSS.escape(destination)}"]`)[0]);
            if (!pageScope) return null;
          }
        }
      } else if (index === 0 && page && !custom) {
        const navigate = [window.navigate, window.showPage, window.switchPage, window.openPage].find(handler => typeof handler === "function");
        if (!navigate) return null;
        try {
          navigate.call(window, page);
        } catch {
          return null;
        }
      } else {
        return null;
      }
    }
    return waitFor(() => noteTargetInContext(note));
  }

  function scrollBusinessTarget(note, target) {
    if (note.scroll !== false && target.getAttribute("data-proto-scroll") !== "none") {
      target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
  }

  async function locateReviewTarget(note) {
    const pending = locateBusinessNote(note);
    const version = locateVersion;
    if (reviewLocateStatus) reviewLocateStatus.hidden = true;
    const target = await pending;
    if (version !== locateVersion) return;
    if (!target) {
      if (reviewLocateStatus) {
        reviewLocateStatus.textContent = "未找到该标注的页面入口或可见目标";
        reviewLocateStatus.hidden = false;
      }
      return;
    }
    setReviewActiveNote(note.id);
    scrollBusinessTarget(note, target);
    highlightReviewTarget(target);
  }

  async function renderReviewNoteList(context = getScopeContext(), notes = getRenderableScopeNotes(context), signature = "") {
    const renderVersion = ++reviewRenderVersion;
    reviewScopeLabel.textContent = getReviewScopeLabel(context);
    reviewNoteCount.textContent = `${notes.length} 条`;
    syncReviewToggle();
    if (!notes.length) {
      if (renderVersion === reviewRenderVersion) {
        reviewNoteList.innerHTML = `<div class="protoWeb-review-empty">${reviewRange === "all" ? "暂无标注" : "当前页面暂无标注"}</div>`;
        reviewContextSignature = signature;
      }
      return;
    }
    const listRoot = document.createElement("div");
    reviewNoteList.replaceChildren(listRoot);
    for (const [index, note] of notes.entries()) {
      if (renderVersion !== reviewRenderVersion) return;
      const card = document.createElement("article");
      card.className = "protoWeb-review-note-card";
      card.dataset.noteId = note.id;
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `定位标注 ${index + 1}：${note.title}`);
      const number = document.createElement("span");
      number.className = "protoWeb-review-note-index";
      number.textContent = String(index + 1);
      const heading = document.createElement("h3");
      heading.textContent = note.title;
      const body = document.createElement("div");
      body.className = "protoWeb-content";
      card.append(number, heading);
      if (reviewRange === "all") {
        const label = document.createElement("p");
        label.className = "protoWeb-review-note-scope";
        label.textContent = note.scope === "page:*" ? "通用标注" : getReviewScopeLabel({ scope: note.scope, node: null });
        card.append(label);
      }
      card.append(body);
      const locate = () => locateReviewTarget(note);
      card.addEventListener("click", locate);
      card.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          locate();
        }
      });
      listRoot.appendChild(card);
      await renderRichContent(body, note);
    }
    if (renderVersion !== reviewRenderVersion) return;
    reviewContextSignature = signature;
    setReviewActiveNote(notes.some(note => note.id === reviewActiveNoteId) ? reviewActiveNoteId : "");
  }

  function syncReviewContext() {
    if (!isReviewMode()) return;
    const context = getScopeContext();
    const notes = reviewRange === "all" ? annotations : getRenderableScopeNotes(context);
    reviewScopeLabel.textContent = getReviewScopeLabel(context);
    if (!notes.some(note => note.id === reviewActiveNoteId)) reviewActiveNoteId = "";
    const signature = `${reviewRange}|${reviewRange === "all" ? "" : context.scope}|${notes.map(note => note.id).join(",")}`;
    if (signature !== reviewContextSignature && signature !== reviewPendingSignature) {
      reviewPendingSignature = signature;
      renderReviewNoteList(context, notes, signature)
        .catch(error => console.error("三栏审阅标注列表渲染失败", error))
        .finally(() => {
          if (reviewPendingSignature === signature) reviewPendingSignature = "";
        });
    } else {
      setReviewActiveNote(reviewActiveNoteId);
    }
    scheduleReviewLayout();
  }

  reviewRangeControl?.addEventListener("click", event => {
    const button = event.target.closest("button[data-range]");
    if (!button || button.dataset.range === reviewRange) return;
    reviewRange = button.dataset.range;
    reviewRangeControl.querySelectorAll("button").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    reviewNoteList.scrollTop = 0;
    if (reviewLocateStatus) reviewLocateStatus.hidden = true;
    syncReviewContext();
  });

  function scheduleReviewSync() {
    if (!isReviewMode() || reviewSyncFrame) return;
    reviewSyncFrame = requestAnimationFrame(() => {
      reviewSyncFrame = 0;
      syncReviewContext();
    });
  }

  function enterReviewMode() {
    if (isReviewMode()) return;
    reviewContextSignature = "";
    reviewPendingSignature = "";
    captureLauncherPlacement();
    moveBusinessIntoReviewFrame();
    applyReviewPreferences();
    reviewWorkspace.hidden = false;
    document.body.classList.add("protoWeb-review-mode");
    closeMenu();
    closePanel();
    docsBackdrop.classList.remove("is-open");
    enabled = true;
    launcher.classList.add("is-active");
    pageToggle.setAttribute("aria-checked", "true");
    syncReviewToggle();
    renderReviewSection(currentGlobalSectionId).catch(error => console.error("三栏审阅原型说明渲染失败", error));
    requestAnimationFrame(() => {
      layoutReviewPrototype();
      syncReviewContext();
    });
  }

  function exitReviewMode() {
    if (!isReviewMode()) return;
    releaseSpace();
    stopReviewPan();
    reviewRenderVersion += 1;
    reviewContextSignature = "";
    reviewPendingSignature = "";
    document.body.classList.remove("protoWeb-review-mode");
    restoreBusinessFromReviewFrame();
    restoreLauncherPlacement();
    reviewWorkspace.hidden = true;
    document.querySelectorAll(".protoWeb-review-target-highlight").forEach(node => node.classList.remove("protoWeb-review-target-highlight"));
    ensureAnnotationLayer(true);
    requestAnimationFrame(() => {
      clampLauncher();
      renderMarkers();
      scheduleAnnotationAudit();
    });
  }

  function syncContext() {
    ensureAnnotationLayer(false);
    const context = getScopeContext();
    const contextNotes = getRenderableScopeNotes(context);
    if (currentNoteId) {
      if (contextNotes.some(note => note.id === currentNoteId)) {
        currentPanelNotes = contextNotes;
        currentPanelScope = context.scope;
        panelScopeMismatchSince = 0;
      } else if (!panelScopeMismatchSince) {
        panelScopeMismatchSince = performance.now();
      } else if (performance.now() - panelScopeMismatchSince >= 280) {
        closePanel();
      }
    }
    scheduleMarkerLayout();
    scheduleReviewSync();
    scheduleAnnotationAudit();
  }

  function runContextRefresh() {
    contextRefreshFrame = 0;
    syncContext();
    if (performance.now() < contextRefreshUntil) {
      contextRefreshFrame = requestAnimationFrame(runContextRefresh);
    }
  }

  function scheduleContextRefresh(settle = false) {
    if (settle === true) {
      contextRefreshUntil = Math.max(contextRefreshUntil, performance.now() + 900);
    }
    if (!contextRefreshFrame) contextRefreshFrame = requestAnimationFrame(runContextRefresh);
  }

  function makeDraggable(handle, target, onEnd) {
    let dragState = null;
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.target.closest("button")) return;
      const rect = target.getBoundingClientRect();
      dragState = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height
      };
      target.style.left = `${rect.left}px`;
      target.style.top = `${rect.top}px`;
      handle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    handle.addEventListener("pointermove", event => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      const margin = 12;
      const left = Math.min(Math.max(margin, dragState.left + event.clientX - dragState.startX), window.innerWidth - dragState.width - margin);
      const top = Math.min(Math.max(margin, dragState.top + event.clientY - dragState.startY), window.innerHeight - dragState.height - margin);
      target.style.left = `${left}px`;
      target.style.top = `${top}px`;
    });
    const endDrag = event => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      dragState = null;
      onEnd?.();
    };
    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("pointercancel", endDrag);
  }

  function makeResizable() {
    document.querySelectorAll(".protoWeb-resize-handle").forEach(handle => {
      let resizeState = null;
      handle.addEventListener("pointerdown", event => {
        if (event.button !== 0 || panel.classList.contains("is-collapsed")) return;
        const rect = panel.getBoundingClientRect();
        resizeState = {
          pointerId: event.pointerId,
          direction: handle.dataset.direction,
          startX: event.clientX,
          startY: event.clientY,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        };
        handle.setPointerCapture(event.pointerId);
        event.preventDefault();
        event.stopPropagation();
      });
      handle.addEventListener("pointermove", event => {
        if (!resizeState || event.pointerId !== resizeState.pointerId) return;
        const margin = 12;
        const minWidth = 320;
        const minHeight = 220;
        const dx = event.clientX - resizeState.startX;
        const dy = event.clientY - resizeState.startY;
        let left = resizeState.left;
        let top = resizeState.top;
        let width = resizeState.width;
        let height = resizeState.height;
        const direction = resizeState.direction;

        if (direction.includes("e")) width = Math.min(Math.max(minWidth, resizeState.width + dx), window.innerWidth - margin - resizeState.left);
        if (direction.includes("w")) {
          width = Math.min(Math.max(minWidth, resizeState.width - dx), resizeState.right - margin);
          left = resizeState.right - width;
        }
        if (direction.includes("s")) height = Math.min(Math.max(minHeight, resizeState.height + dy), window.innerHeight - margin - resizeState.top);
        if (direction.includes("n")) {
          height = Math.min(Math.max(minHeight, resizeState.height - dy), resizeState.bottom - margin);
          top = resizeState.bottom - height;
        }

        panel.style.left = `${left}px`;
        panel.style.top = `${top}px`;
        panel.style.width = `${width}px`;
        panel.style.height = `${height}px`;
        restoredPanelSize = { width, height };
      });
      const endResize = event => {
        if (!resizeState || event.pointerId !== resizeState.pointerId) return;
        resizeState = null;
        clampPanel();
        savePreferences();
      };
      handle.addEventListener("pointerup", endResize);
      handle.addEventListener("pointercancel", endResize);
    });
  }

  let launcherDrag = null;
  let suppressLauncherClick = false;
  launcher.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    const rect = launcher.getBoundingClientRect();
    launcherDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
      moved: false
    };
    launcher.style.left = `${rect.left}px`;
    launcher.style.top = `${rect.top}px`;
    launcher.style.right = "auto";
    launcher.style.bottom = "auto";
    launcher.setPointerCapture(event.pointerId);
  });
  launcher.addEventListener("pointermove", event => {
    if (!launcherDrag || event.pointerId !== launcherDrag.pointerId) return;
    const dx = event.clientX - launcherDrag.startX;
    const dy = event.clientY - launcherDrag.startY;
    if (Math.hypot(dx, dy) > 5) launcherDrag.moved = true;
    launcher.style.left = `${Math.min(Math.max(8, launcherDrag.left + dx), window.innerWidth - launcher.offsetWidth - 8)}px`;
    launcher.style.top = `${Math.min(Math.max(8, launcherDrag.top + dy), window.innerHeight - launcher.offsetHeight - 8)}px`;
    positionMenu();
  });
  launcher.addEventListener("pointerup", event => {
    if (!launcherDrag || event.pointerId !== launcherDrag.pointerId) return;
    suppressLauncherClick = launcherDrag.moved;
    launcherDrag = null;
    savePreferences();
  });
  launcher.addEventListener("click", event => {
    if (suppressLauncherClick) {
      suppressLauncherClick = false;
      event.preventDefault();
      return;
    }
    toggleMenu();
  });

  makeDraggable(panelHeader, panel, () => {
    clampPanel();
    savePreferences();
  });
  makeResizable();

  pageToggle.addEventListener("click", event => {
    event.stopPropagation();
    toggleAnnotations();
  });
  menuFloatModeButton.addEventListener("click", closeMenu);
  openReviewButton.addEventListener("click", enterReviewMode);
  reviewFloatModeButton.addEventListener("click", exitReviewMode);
  reviewColumnsModeButton.addEventListener("click", () => {});
  reviewCollapseLeftButton.addEventListener("click", () => setReviewSideCollapsed("left", true));
  reviewExpandLeftButton.addEventListener("click", () => setReviewSideCollapsed("left", false));
  reviewCollapseRightButton.addEventListener("click", () => setReviewSideCollapsed("right", true));
  reviewExpandRightButton.addEventListener("click", () => setReviewSideCollapsed("right", false));
  reviewNoteToggle.addEventListener("click", event => {
    event.stopPropagation();
    toggleAnnotations();
    scheduleReviewSync();
  });
  openDocsButton.addEventListener("click", openGlobalDocs);
  closeButton.addEventListener("click", closePanel);
  docsCloseButton.addEventListener("click", closeGlobalDocs);
  docsBackdrop.addEventListener("click", event => {
    if (event.target === docsBackdrop) closeGlobalDocs();
  });
  collapseButton.addEventListener("click", () => {
    const willCollapse = !panel.classList.contains("is-collapsed");
    if (willCollapse) {
      const rect = panel.getBoundingClientRect();
      restoredPanelSize = { width: Math.max(320, rect.width), height: Math.max(220, rect.height) };
      panel.classList.add("is-collapsed");
      panel.style.width = `${Math.min(360, restoredPanelSize.width)}px`;
      collapseButton.textContent = "+";
      collapseButton.title = "展开标注窗口";
    } else {
      panel.classList.remove("is-collapsed");
      panel.style.width = `${restoredPanelSize.width}px`;
      panel.style.height = `${restoredPanelSize.height}px`;
      collapseButton.textContent = "−";
      collapseButton.title = "收起标注窗口";
      requestAnimationFrame(clampPanel);
    }
    savePreferences();
  });
  prevButton.addEventListener("click", () => movePanel(-1));
  nextButton.addEventListener("click", () => movePanel(1));

  document.addEventListener("click", event => {
    rememberImplicitOverlayScope(event.target);
    if (!menu.contains(event.target) && !launcher.contains(event.target)) closeMenu();
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (docsBackdrop.classList.contains("is-open")) closeGlobalDocs();
    else if (menu.classList.contains("is-open")) closeMenu();
    else if (panel.classList.contains("is-open")) closePanel();
  });
  document.addEventListener("scroll", scheduleMarkerLayout, true);
  document.addEventListener("prototype-annotation:scopechange", () => scheduleContextRefresh(true));
  const handleHostMotion = event => {
    if (root.contains(event.target)) return;
    scheduleContextRefresh(true);
  };
  document.addEventListener("animationstart", handleHostMotion, true);
  document.addEventListener("animationend", handleHostMotion, true);
  document.addEventListener("animationcancel", handleHostMotion, true);
  document.addEventListener("transitionrun", handleHostMotion, true);
  document.addEventListener("transitionend", handleHostMotion, true);
  document.addEventListener("transitioncancel", handleHostMotion, true);
  window.addEventListener("resize", () => {
    clampLauncher();
    clampPanel();
    positionMenu();
    scheduleContextRefresh(true);
    scheduleReviewLayout();
    scheduleAnnotationAudit();
  });

  const scopeObserver = new MutationObserver(records => {
    if (records.every(record => (record.target === root || root.contains(record.target)) && !reviewPrototypeFrame.contains(record.target))) return;
    scheduleContextRefresh(true);
  });
  scopeObserver.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "hidden", "style", "aria-hidden", "data-proto-scope", "data-proto-layer"]
  });

  function inspectCurrentScopeAnnotations() {
    const context = getScopeContext();
    const configured = getScopeNotes(context.scope);
    const invalidTargetIds = [];
    const hiddenTargetIds = [];
    const undersizedTargetIds = [];
    const clippedTargetIds = [];
    const points = [];
    configured.forEach(note => {
      const target = findTarget(note, context);
      if (!target) {
        invalidTargetIds.push(note.id);
        return;
      }
      if (!isElementRenderable(target, context.node)) {
        hiddenTargetIds.push(note.id);
        return;
      }
      if (isElementUndersized(target)) undersizedTargetIds.push(note.id);
      const clipped = getClippedTargetRect(target);
      if (!clipped) {
        clippedTargetIds.push(note.id);
        return;
      }
      const x = Math.min(1, Math.max(0, Number(note.x)));
      const y = Math.min(1, Math.max(0, Number(note.y)));
      points.push({
        id: note.id,
        x: Math.max(clipped.visible.left, Math.min(clipped.visible.right, clipped.original.left + clipped.original.width * x)),
        y: Math.max(clipped.visible.top, Math.min(clipped.visible.bottom, clipped.original.top + clipped.original.height * y))
      });
    });
    const overlaps = [];
    for (let index = 0; index < points.length; index += 1) {
      for (let next = index + 1; next < points.length; next += 1) {
        if (Math.hypot(points[index].x - points[next].x, points[index].y - points[next].y) < 28) {
          overlaps.push([points[index].id, points[next].id]);
        }
      }
    }
    return {
      scope: context.scope,
      configuredCount: configured.length,
      renderableCount: configured.length - invalidTargetIds.length - hiddenTargetIds.length,
      visibleMarkerCount: points.length,
      invalidTargetIds,
      hiddenTargetIds,
      undersizedTargetIds,
      clippedTargetIds,
      overlapPairs: overlaps,
      outOfViewportIds: points.filter(point => point.x < 0 || point.y < 0 || point.x > window.innerWidth || point.y > window.innerHeight).map(point => point.id)
    };
  }

  window.__prototypeWebDiagnostics = {
    context: getScopeContext,
    locateNote: locateBusinessNote,
    scrollTarget: scrollBusinessTarget,
    markerPosition(target, x, y) {
      const clipped = getClippedTargetRect(target);
      return clipped ? markerPosition(clipped, x, y) : null;
    },
    setScopes(value) {
      scopes = Array.isArray(value) ? value : [];
      scheduleContextRefresh(true);
    },
    layout: scheduleReviewLayout,
    inspect() {
      return {
        layerMode: root.dataset.protoWebLayerMode || "unknown",
        rootZIndex: getComputedStyle(root).zIndex,
        host: inspectHostLayers(),
        launcher: getLauncherHitAudit(),
        scope: getScopeContext().scope,
        annotationCount: getRenderableScopeNotes().length,
        annotationIds: getRenderableScopeNotes().map(note => note.id),
        annotationAudit: inspectCurrentScopeAnnotations(),
        review: {
          active: isReviewMode(),
          designWidth: reviewDesignWidth,
          designHeight: reviewDesignHeight,
          scale: Number(reviewPrototypeFrame.dataset.scale || 0),
          leftWidth: getReviewSideWidth("left"),
          rightWidth: getReviewSideWidth("right"),
          leftCollapsed: reviewWorkspace.classList.contains("is-left-collapsed"),
          rightCollapsed: reviewWorkspace.classList.contains("is-right-collapsed")
        }
      };
    },
    repair() {
      ensureAnnotationLayer(true);
      clampLauncher();
      scheduleMarkerLayout();
      scheduleAnnotationAudit();
    }
  };

  makeReviewSplitterDraggable(reviewLeftSplitter, "left");
  makeReviewSplitterDraggable(reviewRightSplitter, "right");
  if (window.ResizeObserver) new ResizeObserver(scheduleReviewLayout).observe(reviewCanvas);

  ensureAnnotationLayer(false);
  restorePreferences();
  requestAnimationFrame(() => {
    clampLauncher();
    renderMarkers();
    scheduleAnnotationAudit();
  });
})();
