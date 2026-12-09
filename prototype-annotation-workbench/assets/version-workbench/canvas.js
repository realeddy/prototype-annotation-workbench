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
const selectedBlocks = new Set();
const undoHistory = [];
const maximumUndoSteps = 50;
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

function captureUndoState() {
  return {
    boards: boards.map(board => ({
      board,
      values: { title: board.title, x: board.x, y: board.y, imageScale: board.imageScale }
    })),
    links: links.map(link => ({ ...link })),
    cardPositions: Object.fromEntries(Object.entries(cardPositions).map(([key, point]) => [key, { ...point }])),
    comments: comments.map(comment => ({ ...comment })),
    hiddenNotes: hiddenNotes.map(pair => [...pair])
  };
}

function recordUndoStep() {
  undoHistory.push(captureUndoState());
  if (undoHistory.length > maximumUndoSteps) undoHistory.shift();
}

function undoLastStep() {
  const previous = undoHistory.pop();
  if (!previous) return;
  boards.splice(0, boards.length, ...previous.boards.map(entry => {
    Object.assign(entry.board, entry.values);
    return entry.board;
  }));
  links.splice(0, links.length, ...previous.links.map(link => ({ ...link })));
  comments.splice(0, comments.length, ...previous.comments.map(comment => ({ ...comment })));
  hiddenNotes.splice(0, hiddenNotes.length, ...previous.hiddenNotes.map(pair => [...pair]));
  for (const key of Object.keys(cardPositions)) delete cardPositions[key];
  Object.assign(cardPositions, previous.cardPositions);
  build();
  select();
  markDirty();
  updateDraftStatus("已撤销 · 保存草稿");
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
  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target.closest("a, .canvas-image-resize-handle, .canvas-note-resize-handle")) return;
    if (event.ctrlKey || event.metaKey) { event.preventDefault(); toggleSelectedBlock(block); return; }
    event.preventDefault();
    if (!selectedBlocks.has(block)) select(block); else { selection = block; refreshActions(); }
    handle.focus({ preventScroll: true });
    const origins = [...selectedBlocks].map(item => ({ item, x: item.point.x || 0, y: item.point.y || 0 }));
    const minX = Math.min(...origins.map(origin => origin.x));
    const minY = Math.min(...origins.map(origin => origin.y));
    let delta = { x: 0, y: 0 };
    for (const origin of origins) origin.item.node.classList.add("is-dragging");
    trackPointer(event, (dx, dy) => {
      delta = { x: Math.max(-minX, dx), y: Math.max(-minY, dy) };
      for (const origin of origins) origin.item.node.style.transform = "translate(" + delta.x + "px, " + delta.y + "px)";
    }, cancelled => {
      for (const origin of origins) { origin.item.node.style.removeProperty("transform"); origin.item.node.classList.remove("is-dragging"); }
      if (cancelled || (!delta.x && !delta.y)) return;
      recordUndoStep();
      for (const origin of origins) place(origin.item, { x: origin.x + delta.x, y: origin.y + delta.y });
      markDirty(); draw();
    });
  });
}

function resizeNote(block, event) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  select(block);
  const startWidth = block.node.offsetWidth;
  let width = startWidth;
  trackPointer(event, delta => {
    width = Math.max(180, Math.min(1200, startWidth + delta));
    block.node.style.width = Math.round(width) + "px";
    draw();
  }, cancelled => {
    if (cancelled || Math.round(width) === startWidth) {
      block.node.style.width = Number.isFinite(block.point.width) ? block.point.width + "px" : "";
      draw();
      return;
    }
    recordUndoStep();
    block.point.width = Math.round(width);
    cardPositions[block.key] = block.point;
    block.node.style.width = block.point.width + "px";
    draw();
    markDirty();
  });
}

function moveSelectedBlocks(dx, dy) {
  const moving = [...selectedBlocks];
  if (!moving.length) return;
  const minX = Math.min(...moving.map(item => item.point.x || 0));
  const minY = Math.min(...moving.map(item => item.point.y || 0));
  const x = Math.max(-minX, dx), y = Math.max(-minY, dy);
  if (!x && !y) return;
  recordUndoStep();
  for (const item of moving) place(item, { x: (item.point.x || 0) + x, y: (item.point.y || 0) + y });
  markDirty(); draw();
}

function toggleSelectedBlock(block) {
  if (selectedBlocks.has(block)) selectedBlocks.delete(block); else selectedBlocks.add(block);
  selection = [...selectedBlocks].at(-1);
  refreshSelection();
}

function refreshSelection() {
  for (const block of blocks.values()) {
    const selected = selectedBlocks.has(block);
    block.node.classList.toggle("selected", selected);
    block.node.classList.toggle("is-multi-selected", selected && selectedBlocks.size > 1);
    if (block.resizeHandle) block.resizeHandle.hidden = !selected || selectedBlocks.size !== 1;
  }
  drawLinks(); refreshActions();
}

function trackPointer(event, move, complete) {
  const x = event.clientX;
  const y = event.clientY;
  const { pointerId } = event;
  const capture = event.target.closest(".canvas-board, .canvas-note") || scroll;
  capture.setPointerCapture(pointerId);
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
    capture.removeEventListener("lostpointercapture", finish);
    if (capture.hasPointerCapture(pointerId)) capture.releasePointerCapture(pointerId);
    complete?.(next.type !== "pointerup");
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);
  window.addEventListener("blur", finish);
  capture.addEventListener("lostpointercapture", finish);
}

const isPageBoard = board => board.scope?.startsWith("page:");
const isOverlayBoard = board => /^(modal|drawer|dialog):/.test(board.scope || "") || (!board.scope && Boolean(board.sourceRoute?.length));

function boardSize(board) {
  const pages = boards.filter(isPageBoard);
  const pageScale = 1000 / (pages.length ? Math.max(...pages.map(page => page.width)) : 2880);
  const pageBase = page => page.width * pageScale;
  const pageLimit = page => Math.min(2000, pageBase(page) * (page.imageScale ?? 1));
  const overlay = isOverlayBoard(board);
  const base = isPageBoard(board) ? pageBase(board) : overlay
    ? board.width * pageScale * .8 : Math.min(720, board.width, 560 * board.width / board.height);
  if (!overlay) return { base, limit: 2000 };
  const pageWidth = pages.length ? Math.min(...pages.map(pageLimit)) : 1000;
  const pageHeight = pages.length ? Math.min(...pages.map(page => pageLimit(page) * page.height / page.width)) : 625;
  const limit = .85 * Math.min(pageWidth, pageHeight * board.width / board.height);
  return { base, limit };
}

function boardWidth(board) {
  const { base, limit } = boardSize(board);
  return Math.max(1, Math.round(Math.min(limit, base * (board.imageScale ?? 1))));
}

function buildBoard(board) {
  const node = element("article", "canvas-board");
  const handle = element("h2", "", board.title);
  const image = element("img");
  image.src = board.image; image.alt = board.title; image.width = board.width; image.height = board.height; image.draggable = false;
  node.dataset.boardId = board.id; node.style.width = boardWidth(board) + "px";
  node.append(handle, image);
  const block = { type: "board", key: board.id, point: board, node, image, board };
  if (edit) {
    const resize = button("↘", () => {});
    resize.className = "canvas-image-resize-handle";
    resize.setAttribute("aria-label", "拖动缩放图片"); resize.title = "拖动以调整图片大小"; resize.hidden = true;
    resize.addEventListener("pointerdown", event => resizeBoard(block, event));
    node.append(resize); block.resizeHandle = resize;
  }
  bindSelection(block, node);
  return block;
}

function buildCard(board, note, local = false) {
  const key = JSON.stringify([board.id, note.id]);
  const node = element("article", "canvas-note");
  node.dataset.noteId = note.id;
  const body = element("div", "canvas-note-body");
  if (note.format === "html") body.append(cleanCanvasContent(note.body));
  else body.textContent = note.body;
  node.append(element("strong", "", note.title), body);
  const point = Object.hasOwn(cardPositions, key) ? cardPositions[key] : {};
  if (Number.isFinite(point.width)) node.style.width = Math.max(180, Math.min(1200, point.width)) + "px";
  const block = { type: "note", key, point, node, note, board, local };
  if (edit) {
    const resize = button("↘", () => {});
    resize.className = "canvas-note-resize-handle";
    resize.setAttribute("aria-label", "拖动调整批注框宽度");
    resize.title = "拖动以调整批注框宽度";
    resize.hidden = true;
    resize.addEventListener("pointerdown", event => resizeNote(block, event));
    node.append(resize);
    block.resizeHandle = resize;
  }
  bindSelection(block, node);
  if (edit) node.addEventListener("dblclick", event => {
    if (!event.target.closest("a")) editComment(block);
  });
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
      place(block, { x: Math.max(0, block.point.x), y: Math.max(0, block.point.y) });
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
      .map(note => buildCard(board, local.find(item => item.id === note.id) || note, localIds.has(note.id)));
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
  if (event.button === 0 && edit && event.target.closest(".canvas-board, .canvas-note, .canvas-edge-hit, .canvas-edge-point")) return;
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
  for(const block of selectedBlocks)block.node.classList.remove("selected");
  selectedBlocks.clear();selection=item;
  if(item?.node&&item.type!=="link")selectedBlocks.add(item);
  refreshSelection();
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
  if (selectedBlocks.size > 1) { actions.append(button("删除所选（" + selectedBlocks.size + "）", removeSelection, "danger")); return; }
  actions.append(button("新增图片", () => filePicker.click()));
  if (boards.length) actions.append(button("新增批注", addComment));
  if (boards.length > 1) actions.append(button("新增导线", addLink));
  if (selection?.type === "board") {
    const board = selection.board;
    actions.append(button("修改标题", () => {
      openForm("修改画板标题", [{ name: "title", label: "画板标题", value: board.title, maxLength: 100 }], fields => {
        if (!fields.title.trim()) throw new Error("请输入画板标题");
        recordUndoStep(); board.title = fields.title.trim(); markDirty(); build(); select(boardBlocks.get(board.id));
      });
    }), button("删除画板", removeSelection, "danger"));
  } else if (selection?.type === "link") actions.append(button("删除导线", removeSelection, "danger"));
  else if (selection?.type === "note") actions.append(button("编辑批注", () => editComment(selection)), button("删除批注", removeSelection, "danger"));
}

function removeBoard(board) {
  boards.splice(boards.indexOf(board), 1);
  for (let i=links.length-1;i>=0;i--) if(links[i].from===board.id||links[i].to===board.id) links.splice(i,1);
  for (let i=comments.length-1;i>=0;i--) if(comments[i].boardId===board.id) comments.splice(i,1);
  for (let i=hiddenNotes.length-1;i>=0;i--) if(hiddenNotes[i][0]===board.id) hiddenNotes.splice(i,1);
  for (const key of Object.keys(cardPositions)) if(JSON.parse(key)[0]===board.id) delete cardPositions[key];
}

function removeNote(block) {
  if(block.local) { const index=comments.findIndex(note=>note.id===block.note.id); if(index>=0) comments.splice(index,1); }
  if(notes.some(note=>note.id===block.note.id)&&!hiddenNotes.some(([boardId,noteId])=>boardId===block.board.id&&noteId===block.note.id)) hiddenNotes.push([block.board.id,block.note.id]);
  delete cardPositions[block.key];
}

function removeSelection() {
  const items=[...selectedBlocks], current=selection;
  if(!items.length&&!current)return;
  const many=items.length>1;
  const name=many?"所选 "+items.length+" 项":current?.type==="board"?current.board.title:current?.type==="note"?current.note.title:"导线";
  openForm("删除"+name+"？",[],()=>{
    recordUndoStep();
    if(many) for(const item of items){if(item.type==="board")removeBoard(item.board);else if(item.type==="note")removeNote(item);}
    else if(current.type==="board")removeBoard(current.board);
    else if(current.type==="note")removeNote(current);
    else links.splice(links.indexOf(current.link),1);
    select(); markDirty(); build();
  },"删除");
}

function resizeBoard(block,event) {
  if (event.button !== 0) return;
  event.preventDefault();event.stopPropagation();select(block);
  const {base,limit}=boardSize(block.board), startWidth=block.image.offsetWidth;
  const minimum=Math.min(limit,Math.max(48,base*.2));let width=startWidth;
  trackPointer(event,dx=>{width=Math.max(minimum,Math.min(limit,startWidth+dx));block.node.style.width=Math.round(width)+"px";draw();},cancelled=>{
    if (cancelled || Math.round(width) === startWidth) {
      block.node.style.width = startWidth + "px";
      draw();
      return;
    }
    recordUndoStep();
    block.board.imageScale=width/base;block.node.style.width=boardWidth(block.board)+"px";draw();markDirty();
  });
}

function addComment() {
  return editComment();
}

async function editComment(current) {
  const original = current?.note;
  const options = boards.map(board => ({ label: board.title, value: board.id }));
  const fields = original ? [] : [{ name: "boardId", label: "画板", options, value: selection?.board?.id || boards[0].id }];
  const editor = await makeCanvasCommentField(original);
  fields.push({ name: "title", label: "标题", maxLength: 120, value: original?.title }, { create: editor });
  openForm(original ? "编辑批注" : "新增批注", fields, ({ boardId, title, body, format }) => {
    if (!title.trim() || !body.trim()) throw new Error("请输入批注标题和正文");
    if (body.length > 24000) throw new Error("批注正文过长");
    if (original && title.trim() === original.title && body === original.body && format === (original.format || "markdown")) return;
    const note = { id: original?.id || crypto.randomUUID(), boardId: current?.board.id || boardId, title: title.trim(), body, format };
    const existing = comments.findIndex(item => item.id === note.id);
    recordUndoStep();
    if (existing < 0) comments.push(note);
    else comments[existing] = note;
    build();
    const card = [...blocks.values()].find(block => block.note === note);
    select(card);
    card.node.focus({ preventScroll: true });
    markDirty();
  }, original ? "保存" : "新增").classList.add("canvas-comment-dialog");
}

function addLink() {
  const options = boards.map(board => ({ label: board.title, value: board.id }));
  openForm("新增导线", [
    { name: "from", label: "来源画板", options, value: selection?.board?.id },
    { name: "to", label: "目标画板", options }
  ], ({ from, to }) => {
    if (from === to) throw new Error("请选择两个不同的画板");
    const link = { id: crypto.randomUUID(), from, to, fromX: 1, fromY: .5, toX: 0, toY: .5 };
    recordUndoStep();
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

document.addEventListener("keydown", event => {
  if (!edit || event.target.closest("input,textarea,select,[contenteditable=true],dialog[open]")) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
    event.preventDefault();
    undoLastStep();
    return;
  }
  const vectors={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if (vectors[event.key] && selectedBlocks.size) { event.preventDefault(); moveSelectedBlocks(vectors[event.key][0]*10,vectors[event.key][1]*10); }
  else if (["Delete","Backspace"].includes(event.key) && selectedBlocks.size) { event.preventDefault(); removeSelection(); }
  else if (event.key==="Escape" && selectedBlocks.size) { select(); }
});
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
    recordUndoStep();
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
const shortcutsButton = document.getElementById("canvas-shortcuts-open");
if (shortcutsButton) {
  shortcutsButton.hidden = !edit;
  shortcutsButton.addEventListener("click", () => document.getElementById("canvas-shortcuts-dialog").showModal());
  document.getElementById("canvas-shortcuts-close")?.addEventListener("click", () => document.getElementById("canvas-shortcuts-dialog").close());
}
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
