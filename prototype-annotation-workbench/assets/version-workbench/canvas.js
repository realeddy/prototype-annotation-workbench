const scroll = document.getElementById("canvas-scroll");
const space = document.getElementById("canvas-space");
const plane = document.getElementById("canvas-plane");
const objects = document.getElementById("canvas-objects");
const edges = document.getElementById("canvas-edges");
const actions = document.getElementById("canvas-actions");
const boards = workbench.boards;
const links = workbench.links;
const notes = workbench.notes || [];
const comments = workbench.comments || [];
const hiddenNotes = workbench.hiddenNotes || [];
const cardPositions = workbench.cardPositions || {};
const blocks = new Map();
const boardBlocks = new Map();
const start = 28;
const gap = 22;
let selection;
let zoom = 1;
let bounds = { width: 0, height: 0 };
let dirty = false;
let saveTimer;
let saving;

function blockRect(block, point = block.point) {
  return { x: point.x, y: point.y, w: block.node.offsetWidth, h: block.node.offsetHeight };
}

function overlap(a, b) {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x &&
    a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

function canPlace(block, point, peers = blocks.values()) {
  const rect = blockRect(block, point);
  return rect.x >= 0 && rect.y >= 0 && ![...peers].some(peer => peer !== block && overlap(rect, blockRect(peer)));
}

function place(block, point) {
  block.point.x = Math.round(point.x);
  block.point.y = Math.round(point.y);
  block.node.style.left = block.point.x + "px";
  block.node.style.top = block.point.y + "px";
}

function placeWithoutOverlap(block, point, placed) {
  const next = { x: Math.max(0, point.x), y: Math.max(0, point.y) };
  while (!canPlace(block, next, placed)) {
    const box = blockRect(block, next);
    const conflicts = placed.filter(peer => overlap(box, blockRect(peer)));
    next.y = Math.max(...conflicts.map(peer => peer.point.y + peer.node.offsetHeight)) + gap;
  }
  place(block, next);
  placed.push(block);
}

function bindSelection(block, handle) {
  if (!edit) return;
  handle.tabIndex = 0;
  handle.addEventListener("focus", () => select(block));
  handle.addEventListener("keydown", event => {
    const vectors = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const vector = vectors[event.key];
    if (!vector) return;
    event.preventDefault();
    moveBlock(block, block.point.x + vector[0] * 10, block.point.y + vector[1] * 10);
  });
  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    if (selection !== block) select(block);
    const left = block.point.x;
    const top = block.point.y;
    if (block.type === "board") {
      trackPointer(event, (dx, dy) => moveBlock(block, left + dx, top + dy));
      return;
    }
    let destination = block.point;
    block.node.classList.add("is-dragging");
    trackPointer(event, (dx, dy) => {
      destination = { x: Math.max(0, Math.round(left + dx)), y: Math.max(0, Math.round(top + dy)) };
      block.node.style.transform = `translate(${destination.x - left}px, ${destination.y - top}px)`;
    }, cancelled => {
      block.node.style.removeProperty("transform");
      block.node.classList.remove("is-dragging");
      if (!cancelled) moveBlock(block, destination.x, destination.y);
    });
  });
}

function trackPointer(event, move, complete) {
  const x = event.clientX;
  const y = event.clientY;
  const { pointerId } = event;
  scroll.setPointerCapture(pointerId);
  document.body.classList.add("canvas-moving");
  const onMove = next => {
    if (next.pointerId === pointerId) move((next.clientX - x) / zoom, (next.clientY - y) / zoom, next);
  };
  const finish = next => {
    if (next.type !== "blur" && next.pointerId !== pointerId) return;
    if (complete && next.type === "pointerup") onMove(next);
    document.body.classList.remove("canvas-moving");
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
    window.removeEventListener("blur", finish);
    scroll.removeEventListener("lostpointercapture", finish);
    if (scroll.hasPointerCapture(pointerId)) scroll.releasePointerCapture(pointerId);
    complete?.(next.type !== "pointerup");
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);
  window.addEventListener("blur", finish);
  scroll.addEventListener("lostpointercapture", finish);
}

function moveBlock(block, x, y) {
  const next = { x: Math.round(x), y: Math.round(y) };
  if (block.type === "note") {
    next.x = Math.max(0, next.x);
    next.y = Math.max(0, next.y);
  } else if (!canPlace(block, next, boardBlocks.values())) {
    return;
  }
  if (block.point.x === next.x && block.point.y === next.y) return;
  place(block, next);
  markDirty();
  draw();
}

function boardWidth(board) {
  return Math.max(1, Math.round(Math.min(920, board.width, 720 * board.width / board.height)));
}

function buildBoard(board) {
  const node = element("article", "canvas-board");
  const handle = element("h2", "", board.title);
  const image = element("img");
  image.src = board.image;
  image.alt = board.title;
  image.width = board.width;
  image.height = board.height;
  image.draggable = false;
  node.dataset.boardId = board.id;
  node.style.width = boardWidth(board) + "px";
  node.append(handle, image);
  const block = { type: "board", key: board.id, point: board, node, image, board };
  bindSelection(block, handle);
  if (edit) image.addEventListener("click", () => select(block));
  return block;
}

function cardBody(note) {
  if (note.format !== "html") return note.body;
  const template = document.createElement("template");
  template.innerHTML = note.body || "";
  const blocks = "p,div,li,blockquote,pre,tr,h1,h2,h3,h4,h5,h6";
  const parts = [];
  function collect(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.matches("script,style,template,noscript")) return;
      if (node.matches("br")) parts.push("\n");
      const block = node.matches(blocks);
      if (block) parts.push("\n");
      node.childNodes.forEach(collect);
      if (block) parts.push("\n");
    }
  }
  template.content.childNodes.forEach(collect);
  return parts.join("").replace(/\n[ \t]*\n+/g, "\n").trim();
}

function buildCard(board, note, local = false) {
  const key = JSON.stringify([board.id, note.id]);
  const node = element("article", "canvas-note");
  node.dataset.noteId = note.id;
  node.append(element("strong", "", note.title), element("p", "", cardBody(note)));
  const point = Object.hasOwn(cardPositions, key) ? cardPositions[key] : {};
  const block = { type: "note", key, point, node, note, board, local };
  bindSelection(block, node);
  return block;
}

function flowColumns(groups) {
  const adjacency = new Map(groups.map(({ board }) => [board.id, { incoming: [], outgoing: [] }]));
  for (const { from, to } of links) {
    adjacency.get(from)?.outgoing.push(to);
    adjacency.get(to)?.incoming.push(from);
  }
  const remaining = new Set(adjacency.keys());
  const result = [];
  for (const root of groups) {
    if (!remaining.delete(root.board.id)) continue;
    const component = [root.board.id];
    for (const id of component) {
      const { incoming, outgoing } = adjacency.get(id);
      for (const adjacent of [...incoming, ...outgoing]) {
        if (remaining.delete(adjacent)) component.push(adjacent);
      }
    }
    const pending = new Set(component);
    const depth = new Map();
    const columns = [];
    // Prefer all predecessors so shared destinations sit to the right of every branch.
    while (pending.size) {
      const ready = component.filter(id => pending.has(id) && adjacency.get(id).incoming.every(from => !pending.has(from)));
      const layer = ready.length ? ready : [pending.values().next().value];
      for (const id of layer) {
        const column = Math.max(0, ...adjacency.get(id).incoming.map(from => (depth.get(from) ?? -1) + 1));
        (columns[column] ??= []).push(id);
        depth.set(id, column);
        pending.delete(id);
      }
    }
    result.push(columns);
  }
  return result;
}

function positionFlow(groups) {
  const byId = new Map(groups.map(group => [group.board.id, group]));
  const placed = [];
  for (const { block, cards } of groups) {
    if (Number.isFinite(block.point.x) && Number.isFinite(block.point.y)) {
      const peers = placed.filter(peer => peer.type === "board");
      placeWithoutOverlap(block, block.point, peers);
      placed.push(block);
    }
    for (const card of cards) {
      if (Number.isFinite(card.point.x) && Number.isFinite(card.point.y)) {
        place(card, { x: Math.max(0, card.point.x), y: Math.max(0, card.point.y) });
        placed.push(card);
      }
    }
  }
  let top = start;
  for (const columns of flowColumns(groups)) {
    let left = start;
    let moduleBottom = top;
    for (const column of columns) {
      let next = top;
      let right = left;
      for (const id of column) {
        const { block, cards } = byId.get(id);
        if (!placed.includes(block)) placeWithoutOverlap(block, { x: left, y: next }, placed);
        let cardTop = block.point.y;
        let groupBottom = block.point.y + block.node.offsetHeight;
        const cardLeft = block.point.x + block.node.offsetWidth + gap;
        right = Math.max(right, cardLeft);
        for (const card of cards) {
          if (!placed.includes(card)) placeWithoutOverlap(card, { x: cardLeft, y: cardTop }, placed);
          cardTop = card.point.y + card.node.offsetHeight + gap;
          groupBottom = Math.max(groupBottom, cardTop - gap);
          right = Math.max(right, card.point.x + card.node.offsetWidth);
        }
        next = Math.max(next, groupBottom + 56);
      }
      moduleBottom = Math.max(moduleBottom, next);
      left = right + 108;
    }
    top = moduleBottom + 48;
  }
}

function build() {
  objects.replaceChildren();
  blocks.clear();
  boardBlocks.clear();
  const groups = boards.map(board => {
    const block = buildBoard(board);
    const local = comments.filter(note => note.boardId === board.id);
    const localIds = new Set(local.map(note => note.id));
    const boardPage = workbench.boardPages?.[board.id];
    const cards = notes
      .filter(note => board.scope && note.scope === board.scope &&
        (!note.page || !boardPage || note.page === boardPage) &&
        !hiddenNotes.some(([boardId, noteId]) => boardId === board.id && noteId === note.id))
      .map(note => buildCard(board, note, localIds.has(note.id)));
    const displayed = new Set(cards.map(card => card.note.id));
    cards.push(...local.filter(note => !displayed.has(note.id)).map(note => buildCard(board, note, true)));
    objects.append(block.node, ...cards.map(card => card.node));
    for (const item of [block, ...cards]) blocks.set(item.node, item);
    for (const card of cards) cardPositions[card.key] = card.point;
    boardBlocks.set(board.id, block);
    return { board, block, cards };
  });
  positionFlow(groups);
  document.getElementById("canvas-empty").hidden = boards.length > 0;
  document.documentElement.dataset.workbenchStatus = "ready";
  draw();
}

function svg(tag, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function imageRect(board) {
  const block = boardBlocks.get(board);
  return { x: block.point.x, y: block.point.y + block.image.offsetTop, w: block.image.offsetWidth, h: block.image.offsetHeight };
}

function anchor(rect, x, y) {
  return [rect.x + rect.w * x, rect.y + rect.h * y];
}

function drawLinks() {
  for (const group of edges.querySelectorAll("g")) group.remove();
  for (const link of links) {
    const [x0, y0] = anchor(imageRect(link.from), link.fromX, link.fromY);
    const [x1, y1] = anchor(imageRect(link.to), link.toX, link.toY);
    const direction = Math.sign(x1 - x0) || 1;
    const bend = Math.max(50, Math.abs(x1 - x0) * .46);
    const path = "M " + x0 + " " + y0 + " C " + (x0 + bend * direction) + " " + y0 + ", " + (x1 - bend * direction) + " " + y1 + ", " + x1 + " " + y1;
    const active = selection?.link === link;
    const group = svg("g", { "data-link-id": link.id });
    const title = svg("title", {});
    title.textContent = boardBlocks.get(link.from).board.title + " → " + boardBlocks.get(link.to).board.title;
    group.append(title, svg("path", { d: path, class: "canvas-edge" + (active ? " selected" : "") }),
      svg("circle", { cx: x0, cy: y0, r: 4, class: "canvas-edge-origin" }));
    if (edit) {
      const hit = svg("path", { d: path, class: "canvas-edge-hit" });
      hit.addEventListener("pointerdown", () => select({ type: "link", link }));
      group.append(hit);
      if (active) {
        addAnchorHandle(group, link, "from", x0, y0);
        addAnchorHandle(group, link, "to", x1, y1);
      }
    }
    edges.append(group);
  }
}

function addAnchorHandle(group, link, end, x, y) {
  const handle = svg("circle", { cx: x, cy: y, r: 8, class: "canvas-edge-point" });
  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    trackPointer(event, (dx, dy, pointer) => {
      const planeRect = plane.getBoundingClientRect();
      const point = { x: (pointer.clientX - planeRect.left) / zoom, y: (pointer.clientY - planeRect.top) / zoom };
      const opposite = end === "from" ? link.to : link.from;
      const hovered = boards.find(board => {
        if (board.id === opposite) return false;
        const rect = imageRect(board.id);
        return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
      });
      if (hovered) link[end] = hovered.id;
      const rect = imageRect(link[end]);
      link[end + "X"] = Math.min(1, Math.max(0, (point.x - rect.x) / rect.w));
      link[end + "Y"] = Math.min(1, Math.max(0, (point.y - rect.y) / rect.h));
      markDirty();
      drawLinks();
    });
  });
  group.append(handle);
}

function draw() {
  bounds = { width: 2 * start, height: 2 * start };
  for (const block of blocks.values()) {
    const rect = blockRect(block);
    bounds.width = Math.max(bounds.width, rect.x + rect.w + start);
    bounds.height = Math.max(bounds.height, rect.y + rect.h + start);
  }
  edges.setAttribute("width", bounds.width);
  edges.setAttribute("height", bounds.height);
  drawLinks();
  applyZoom();
}

function applyZoom() {
  plane.style.transform = "scale(" + zoom + ")";
  space.style.width = Math.ceil(bounds.width * zoom) + "px";
  space.style.height = Math.ceil(bounds.height * zoom) + "px";
  document.getElementById("zoom-value").value = Math.round(zoom * 100) + "%";
  document.getElementById("zoom-out").disabled = zoom <= .2;
  document.getElementById("zoom-in").disabled = zoom >= 2.5;
}

scroll.addEventListener("wheel", event => {
  if (event.ctrlKey && event.deltaY) {
    event.preventDefault();
    const rect = scroll.getBoundingClientRect();
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? scroll.clientHeight : 1;
    const delta = Math.max(-120, Math.min(120, event.deltaY * unit));
    setZoom(zoom * Math.pow(1.2, -delta / 100), event.clientX - rect.left, event.clientY - rect.top);
    return;
  }
  if (!event.shiftKey || event.ctrlKey || event.deltaX !== 0 || !event.deltaY) return;
  const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? scroll.clientWidth : 1;
  scroll.scrollLeft += event.deltaY * unit;
  event.preventDefault();
}, { passive: false });

scroll.addEventListener("pointerdown", event => {
  // Pointer capture can retarget an object's click to the scroll container on release.
  if (edit && event.button === 0 && (event.target === scroll || event.target === space)) select();
  if (event.pointerType !== "mouse" || ![0, 1].includes(event.button)) return;
  if (event.button === 0 && edit && event.target.closest(".canvas-board h2, .canvas-note, .canvas-edge-hit, .canvas-edge-point")) return;
  const { pointerId, clientX, clientY } = event;
  const left = scroll.scrollLeft;
  const top = scroll.scrollTop;
  const move = pointer => {
    if (pointer.pointerId !== pointerId) return;
    scroll.scrollTo(left + clientX - pointer.clientX, top + clientY - pointer.clientY);
  };
  const stop = pointer => {
    if (pointer.pointerId !== pointerId) return;
    scroll.classList.remove("canvas-panning");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
  };
  if (event.button === 1) event.preventDefault();
  scroll.classList.add("canvas-panning");
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
});

function setZoom(value, anchorX = scroll.clientWidth / 2, anchorY = scroll.clientHeight / 2) {
  const contentX = (scroll.scrollLeft + anchorX) / zoom;
  const contentY = (scroll.scrollTop + anchorY) / zoom;
  zoom = Math.max(.2, Math.min(2.5, value));
  applyZoom();
  scroll.scrollLeft = contentX * zoom - anchorX;
  scroll.scrollTop = contentY * zoom - anchorY;
}

function select(item) {
  if (selection?.node) selection.node.classList.remove("selected");
  selection = item;
  if (selection?.node) selection.node.classList.add("selected");
  drawLinks();
  refreshActions();
}

function markDirty() {
  dirty = true;
  updateDraftStatus("草稿待保存");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => flushDraft().catch(() => {}), 300);
}

function refreshActions() {
  if (!edit) return;
  actions.replaceChildren();
  actions.append(button("新增图片", () => filePicker.click()));
  if (boards.length) actions.append(button("新增批注", addComment));
  if (boards.length > 1) actions.append(button("新增导线", addLink));
  if (selection?.type === "board") {
    const board = selection.board;
    actions.append(button("修改标题", () => {
      openForm("修改画板标题", [{ name: "title", label: "画板标题", value: board.title, maxLength: 100 }], fields => {
        if (!fields.title.trim()) throw new Error("请输入画板标题");
        board.title = fields.title.trim();
        markDirty();
        build();
        select(boardBlocks.get(board.id));
      });
    }), button("删除画板", () => removeSelection(), "danger"));
  } else if (selection?.type === "link") {
    actions.append(button("删除导线", () => removeSelection(), "danger"));
  } else if (selection?.type === "note") {
    actions.append(button("删除批注", () => removeSelection(), "danger"));
  }
}

function removeSelection() {
  const current = selection;
  const name = current.type === "board" ? current.board.title : current.type === "note" ? current.note.title : "导线";
  openForm("删除" + name + "？", [], () => {
    if (current.type === "board") {
      boards.splice(boards.indexOf(current.board), 1);
      const boardId = current.board.id;
      for (let index = links.length - 1; index >= 0; index -= 1) {
        if (links[index].from === boardId || links[index].to === boardId) links.splice(index, 1);
      }
      for (let index = comments.length - 1; index >= 0; index -= 1) {
        if (comments[index].boardId === boardId) comments.splice(index, 1);
      }
      for (let index = hiddenNotes.length - 1; index >= 0; index -= 1) {
        if (hiddenNotes[index][0] === boardId) hiddenNotes.splice(index, 1);
      }
      for (const key of Object.keys(cardPositions)) {
        if (JSON.parse(key)[0] === boardId) delete cardPositions[key];
      }
    } else if (current.type === "note") {
      if (current.local) comments.splice(comments.findIndex(note => note.id === current.note.id), 1);
      else hiddenNotes.push([current.board.id, current.note.id]);
      delete cardPositions[current.key];
    } else {
      links.splice(links.indexOf(current.link), 1);
    }
    select();
    markDirty();
    build();
  }, "删除");
}

function addComment() {
  const options = boards.map(board => ({ label: board.title, value: board.id }));
  openForm("新增批注", [
    { name: "boardId", label: "画板", options, value: selection?.board?.id || boards[0].id },
    { name: "title", label: "标题", maxLength: 120 },
    { name: "body", label: "正文", maxLength: 4000 }
  ], ({ boardId, title, body }) => {
    if (!title.trim() || !body.trim()) throw new Error("请输入批注标题和正文");
    const note = { id: crypto.randomUUID(), boardId, title: title.trim(), body: body.trim() };
    comments.push(note);
    build();
    const card = [...blocks.values()].find(block => block.note === note);
    select(card);
    card.node.focus();
    markDirty();
  }, "新增");
}

function addLink() {
  const options = boards.map(board => ({ label: board.title, value: board.id }));
  openForm("新增导线", [
    { name: "from", label: "来源画板", options, value: selection?.board?.id },
    { name: "to", label: "目标画板", options }
  ], ({ from, to }) => {
    if (from === to) throw new Error("请选择两个不同的画板");
    const link = { id: crypto.randomUUID(), from, to, fromX: 1, fromY: .5, toX: 0, toY: .5 };
    links.push(link);
    markDirty();
    select({ type: "link", link });
  }, "新增");
}

async function convertImage(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/webp", .88);
    if (!image.startsWith("data:image/webp;")) throw new Error("浏览器无法转换为 WebP");
    return { image, width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

const filePicker = element("input");
filePicker.type = "file";
filePicker.accept = "image/*";
filePicker.addEventListener("change", async () => {
  const file = filePicker.files[0];
  filePicker.value = "";
  if (!file) return;
  try {
    const picture = await convertImage(file);
    const board = { id: crypto.randomUUID(), title: file.name.replace(/\.[^.]+$/, "") || "新画板", scope: "", ...picture };
    boards.push(board);
    markDirty();
    build();
    const block = boardBlocks.get(board.id);
    select(block);
    scroll.scrollTo({ left: Math.max(0, block.point.x * zoom - start), top: Math.max(0, block.point.y * zoom - start) });
  } catch (error) {
    announce(error.message || "无法读取图片", true);
  }
});

function updateDraftStatus(message) {
  document.getElementById("canvas-draft-status").textContent = message;
}

async function writeDraft() {
  updateDraftStatus("正在保存草稿");
  dirty = false;
  try {
    const result = await saveChanges("canvas-draft", {
      version: workbench.version,
      updatedAt: edit.updatedAt,
      canvas: { boards, links, cardPositions, comments, hiddenNotes }
    });
    edit.updatedAt = result.updatedAt;
  } catch (error) {
    dirty = true;
    updateDraftStatus("草稿保存失败");
    announce(error.message, true);
    throw error;
  }
}

async function flushDraft() {
  clearTimeout(saveTimer);
  while (dirty || saving) {
    saving ??= writeDraft().finally(() => { saving = undefined; });
    await saving;
  }
  updateDraftStatus("草稿已保存");
}

function bindDraftNavigation() {
  for (const link of document.querySelectorAll(".canvas-header .version-tabs a")) {
    link.addEventListener("click", async event => {
      if (!dirty && !saving || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      try {
        await flushDraft();
        location.assign(link.href);
      } catch {
        // The status stays visible so the user can retry navigating without losing the draft.
      }
    });
  }
}

document.getElementById("version-title").textContent = workbench.title;
document.getElementById("zoom-out").addEventListener("click", () => setZoom(zoom / 1.2));
document.getElementById("zoom-in").addEventListener("click", () => setZoom(zoom * 1.2));
document.getElementById("zoom-fit").addEventListener("click", () => {
  setZoom(Math.min(1, scroll.clientWidth / bounds.width, scroll.clientHeight / bounds.height));
  scroll.scrollTo(0, 0);
});
if (edit) {
  document.body.classList.add("canvas-edit");
  actions.hidden = false;
  refreshActions();
  bindDraftNavigation();
  window.addEventListener("beforeunload", event => {
    if (!dirty && !saving) return;
    event.preventDefault();
    event.returnValue = "";
  });
}
if (scroll.clientWidth < 620 && boards.length) {
  zoom = Math.min(1, Math.max(.2, (scroll.clientWidth - 2 * start) / boardWidth(boards[0])));
}
build();
