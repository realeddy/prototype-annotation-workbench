import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { createRequire } from "node:module";
import { attributeValuesOnMarkedElements } from "./annotation-quality.mjs";
import { UI_START, refreshWebAnnotationFramework, webHostHtml } from "./web-annotation-framework.mjs";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(scripts, "../assets");
const templates = path.join(assets, "version-workbench");
const indexName = "index.html";
const dataId = "versionWorkbenchData";
const noteId = "prototypeAnnotationData";
const navPattern = /<!-- version-workbench:start -->[\s\S]*?<!-- version-workbench:end -->\r?\n?/g;
const versionPattern = /^[a-z0-9][a-z0-9._-]{0,47}$/i;
const maximumBytes = 80 * 1024 * 1024;
const serverRevision = "canvas-editing-v2";

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

const read = file => fs.readFileSync(file, "utf8");
const hash = content => createHash("sha256").update(content).digest("hex");
const json = value => JSON.stringify(value).replaceAll("<", "\\u003c");
const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const scriptPattern = id => new RegExp(`(<script\\b[^>]*\\bid=["']${id}["'][^>]*>)([\\s\\S]*?)(<\\/script>)`, "i");

function payload(html, id) {
  const match = html.match(scriptPattern(id));
  requireValue(match, `HTML 缺少 ${id} 数据`);
  return JSON.parse(match[2]);
}

function makeVersion(version, title, hasCanvas = true) {
  requireValue(typeof version === "string" && versionPattern.test(version), "版本号须由字母、数字、点、下划线或连字符组成");
  requireValue(typeof title === "string" && title.trim().length > 0 && title.trim().length <= 120, "请输入 1–120 字的版本标题");
  version = version.toLowerCase();
  return { version, title: title.trim(), updatedAt: new Date().toISOString(), demo: `${version}-demo.html`, canvas: hasCanvas ? `${version}-canvas.html` : null };
}

function readIndex(root) {
  const file = path.join(root, indexName);
  if (!fs.existsSync(file)) return { versions: [] };
  const data = payload(read(file), dataId);
  requireValue(Array.isArray(data.versions), "版本汇总文件无效");
  for (const entry of data.versions) {
    const expected = makeVersion(entry.version, entry.title, entry.canvas !== null);
    requireValue(expected.version === entry.version && expected.demo === entry.demo && expected.canvas === entry.canvas, "版本文件链接无效");
  }
  return data;
}

function readVersion(root, version) {
  const entry = readIndex(root).versions.find(item => item.version === version);
  requireValue(entry, "找不到该版本");
  return {
    entry,
    demo: read(path.join(root, entry.demo)),
    canvas: entry.canvas ? payload(read(path.join(root, entry.canvas)), dataId) : null
  };
}

const require = createRequire(import.meta.url);
const canvasPlainTags = /^(?:p|div|br|b|strong|i|em|s|strike|del|u|table|thead|tbody|tfoot|tr|td|th|ul|ol|li|blockquote|code|pre|h[1-6]|hr)$/;
function validCanvasRichText(html) {
  const remaining = html.replace(/<[^<>]*>/g, tag => {
    const element = tag.match(/^<\/?([a-z0-9]+)>$/)?.[1];
    if (element && (canvasPlainTags.test(element) || /^(a|font)$/.test(element))) return "";
    if (/^<font(?: color="#[\da-f]{6}")?(?: size="[1-7]")?>$/i.test(tag)) return "";
    if (/^<a(?: href="https?:\/\/[^"<>\x00-\x20]+")?(?: target="_blank" rel="noopener noreferrer")?>$/i.test(tag)) return "";
    return tag;
  });
  return !remaining.includes("<");
}

function validateCanvasComments(comments, origin, annotations) {
  const stored = new Map((origin.comments || []).map(({ id, body, format }) => [id, { body, format }]));
  const notes = new Map(annotations.map(({ id, content, format }) => [id, { body: content, format }]));
  for (const { id, body, format = "markdown" } of comments) {
    if ([stored.get(id), notes.get(id)].some(old => old?.body === body && (old.format || "markdown") === format)) continue;
    const markup = format === "html"
      ? body
      : require(path.join(assets, "web-annotation", "marked.umd.js")).parse(body, { gfm: true, breaks: true });
    requireValue(validCanvasRichText(markup), "批注包含不支持的 HTML 格式");
  }
}

function makeCanvas(input, annotations) {
  requireValue(Array.isArray(input?.boards) && Array.isArray(input?.links), "画布必须包含画板和导线");
  const ids = new Set();
  const boards = input.boards.map(board => {
    const { id, scope, title, image, width, height, x, y, imageScale } = board;
    requireValue(imageScale === undefined || (Number.isFinite(imageScale) && imageScale > 0), "图片缩放比例无效");
    requireValue(typeof id === "string" && id && !ids.has(id), "画板 ID 不能为空或重复");
    requireValue(typeof title === "string" && title.trim(), "请输入画板标题");
    requireValue(typeof image === "string" && /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(image), "画板图片必须为内嵌 WebP");
    const bytes = Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
    requireValue(bytes.length > 16 && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP", "画板图片不是有效 WebP");
    requireValue([width, height].every(number => Number.isFinite(number) && number > 0 && number <= 16384), "画板尺寸无效");
    requireValue([x, y].every(number => number === undefined || Number.isFinite(number)), "画板位置无效");
    ids.add(id);
    const sourceRoute = Array.isArray(board.sourceRoute) && board.sourceRoute.every(step => typeof step === "string" && step)
      ? board.sourceRoute : undefined;
    return { id, scope: typeof scope === "string" ? scope : "", title: title.trim(), image, width, height, x, y, sourceRoute, imageScale };
  });
  const linkIds = new Set();
  const links = input.links.map(link => {
    const { id, from, to, fromX = 1, fromY = .5, toX = 0, toY = .5 } = link;
    requireValue(typeof id === "string" && id && !linkIds.has(id), "导线 ID 不能为空或重复");
    requireValue(from !== to && ids.has(from) && ids.has(to), "导线引用了不存在的画板");
    requireValue([fromX, fromY, toX, toY].every(number => Number.isFinite(number) && number >= 0 && number <= 1), "导线端点无效");
    linkIds.add(id);
    return { id, from, to, fromX, fromY, toX, toY };
  });
  const scopes = new Set(boards.map(board => board.scope));
  const customScopes = new Map((annotations.scopes || []).map(scope => [scope.id, scope]));
  const notes = (annotations.annotations || []).filter(note => note._editState !== "deleted").map(({ id, scope, title, content, format, route, page }) => ({
    id, scope: scopes.has(scope) ? scope : customScopes.get(scope)?.parentScope || scope, title, body: content, format,
    page: page || annotationPage(route)
  }));
  const cardPositions = Object.fromEntries(Object.entries(input.cardPositions || {}).filter(([, point]) =>
    point && Number.isFinite(point.x) && Number.isFinite(point.y)).map(([key, { x, y, width }]) => [key, {
    x, y, width: Number.isFinite(width) ? Math.max(180, Math.min(width, 1200)) : undefined
  }]));
  const comments = (input.comments || []).filter(comment => ids.has(comment.boardId)).map(({ id, boardId, title, body, format }) => {
    requireValue(typeof id === "string" && id && typeof title === "string" && title.trim() && typeof body === "string", "画布批注格式无效");
    requireValue(format === undefined || format === "markdown" || format === "html", "批注正文格式无效");
    return { id, boardId, title: title.trim(), body, format };
  });
  requireValue(new Set(comments.map(comment => comment.id)).size === comments.length, "画布批注 ID 重复");
  const noteIds = new Set(notes.map(note => note.id));
  const hiddenNotes = (input.hiddenNotes || []).filter(pair =>
    Array.isArray(pair) && pair.length === 2 && ids.has(pair[0]) && noteIds.has(pair[1]));
  const canvas = { boards, links, notes, cardPositions, comments, hiddenNotes };
  for (const board of boards) {
    if (board.scope && !board.sourceRoute) board.sourceRoute = boardRoute(canvas, board);
  }
  canvas.boardPages = Object.fromEntries(boards.map(board => [board.id, board.scope.startsWith("page:") ? board.scope : annotationPage(boardRoute(canvas, board))]).filter(([, page]) => page));
  return canvas;
}

function annotationPage(route) {
  const first = Array.isArray(route) ? route[0] : route;
  return typeof first === "string" ? first.match(/^\[data-proto-route="(page:[^"]+)"\]$/)?.[1] : undefined;
}

function boardRoute(canvas, board, seen = new Set()) {
  if (board.sourceRoute) return board.sourceRoute;
  if (seen.has(board.id) || !board.scope) return [];
  if (board.scope.startsWith("page:")) return [scopeRoute(board.scope)];
  seen.add(board.id);
  const parent = canvas.links.find(link => link.to === board.id);
  const source = parent && canvas.boards.find(item => item.id === parent.from);
  const route = source ? boardRoute(canvas, source, seen) : [];
  return [...route, scopeRoute(board.scope)];
}

function scopeRoute(scope) {
  return `[data-proto-route=${JSON.stringify(scope)}]`;
}

function linkedNotes(canvas, existingNotes = []) {
  const originals = new Map(existingNotes.map(note => [note.id, note]));
  const boards = new Map(canvas.boards.map(board => [board.id, board]));
  return (canvas.comments || []).flatMap(comment => {
    const board = boards.get(comment.boardId);
    if (!board?.scope) return [];
    const { id, title, body, format = "markdown" } = comment;
    const original = originals.get(id);
    if (original) return [{ ...original, title, content: body, format }];
    const note = {
      id, title, content: body, format, scope: board.scope,
      target: `[data-proto-scope=${JSON.stringify(board.scope)}]`, x: .02, y: .04
    };
    const route = boardRoute(canvas, board);
    if (route.length) note.route = route;
    return [note];
  });
}

function draftPath(root, version) {
  return path.join(root, ".version-workbench-drafts", `${version}.json`);
}

function readCanvasDraft(root, current) {
  const file = draftPath(root, current.entry.version);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(read(file));
}

function canvasBase(canvas) {
  const { notes, title, version, boardPages, boards, ...editable } = canvas;
  const legacyBoards = boards.map(({ sourceRoute, ...board }) => board);
  return hash(json({ boards: legacyBoards, ...editable }));
}

function checkCanvasDraft(draft, current) {
  requireValue(!draft || draft.base === canvasBase(current.canvas), "正式画布已更新，现有草稿需要重新核对");
}

function writeCanvasDraft(root, current, action) {
  const file = draftPath(root, current.entry.version);
  const previous = readCanvasDraft(root, current);
  checkCanvasDraft(previous, current);
  requireValue(action.updatedAt === (previous?.updatedAt || current.entry.updatedAt), "画布草稿已更新，请刷新后重试");
  const origin = previous?.canvas || current.canvas;
  const origins = new Map(origin.boards.map(board => [board.id, board]));
  const boards = action.canvas.boards.map(board => {
    const original = origins.get(board.id);
    return {
      ...board, scope: original?.scope || "",
      sourceRoute: original?.sourceRoute || (original?.scope ? boardRoute(origin, original) : undefined)
    };
  });
  const session = getReview(root, current, previous);
  const canvas = makeCanvas({ ...action.canvas, boards }, {
    annotations: session.workingAnnotations, scopes: session.workingScopes
  });
  validateCanvasComments(canvas.comments, origin, session.workingAnnotations);
  const updatedAt = randomUUID();
  writeDraftFile(file, { canvas, updatedAt, base: canvasBase(current.canvas) });
  return updatedAt;
}

function writeDraftFile(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  fs.writeFileSync(temporary, json(value));
  try {
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function reviewPath(root, version) {
  return path.join(root, ".version-workbench-drafts", `${version}.review.json`);
}

function readCapture(file) {
  const capture = JSON.parse(read(file));
  capture.boards = capture.boards.map(board => {
    if (board.image) return board;
    requireValue(typeof board.file === "string" && path.basename(board.file) === board.file && /\.webp$/i.test(board.file), "截图文件须位于画布 JSON 同层");
    const image = fs.readFileSync(path.join(path.dirname(file), board.file)).toString("base64");
    return { ...board, image: `data:image/webp;base64,${image}` };
  });
  capture.links = capture.links.map((link, index) => ({
    ...link, id: link.id || `edge-${index + 1}`, fromX: link.fromX ?? link.x, fromY: link.fromY ?? link.y
  }));
  return capture;
}

const navCss = `.version-tabs{all:initial;box-sizing:border-box;display:flex;flex:0 0 auto;align-items:center;gap:2px;z-index:2147483000;font:13px system-ui,sans-serif;color:#334766;pointer-events:auto}.version-tabs[open]{display:flex}.version-tabs summary{display:grid;align-content:center;justify-items:center;gap:3px;list-style:none;width:30px;height:32px;border-radius:4px;cursor:pointer}.version-tabs summary::-webkit-details-marker{display:none}.version-tabs summary i{width:13px;height:1.5px;border-radius:1px;background:currentColor}.version-tabs-links{display:inline-flex;align-items:center;gap:2px}.version-tabs a{display:inline-flex;align-items:center;min-height:30px;padding:0 7px;border-radius:4px;color:inherit;text-decoration:none;white-space:nowrap}.version-tabs a:hover,.version-tabs summary:hover{background:#EDF4FF;color:#2167D9}.version-tabs [aria-current]{color:#FFF;background:#3388FF;font-weight:600}.version-tabs [aria-current]:hover{color:#FFF;background:#2167D9}.version-tabs--demo[data-floating]{position:fixed;right:16px;top:12px;padding:3px;background:#fff;border:1px solid #DDE1EB;border-radius:6px;box-shadow:0 1px 8px #22335525}`;

function navigation(entry, page, editToken) {
  const links = editToken
    ? { index: `/edit/${editToken}/index`, demo: `/edit/${editToken}/${entry.version}/demo?protoWeb-mode=edit`, canvas: `/edit/${editToken}/${entry.version}/canvas` }
    : { index: indexName, demo: entry.demo, canvas: entry.canvas };
  const canvas = entry.canvas ? `<a href="${links.canvas}" ${page === "canvas" ? 'aria-current="page"' : ""}>画布</a>` : "";
  const shortcuts = `<nav class="version-tabs-links" aria-label="版本视图"><a href="${links.index}">版本</a><a href="${links.demo}" ${page === "demo" ? 'aria-current="page"' : ""}>演示</a>${canvas}</nav>`;
  if (page === "canvas") return `<div class="version-tabs">${shortcuts}</div>`;
  return `<details class="version-tabs version-tabs--demo" open data-floating><summary aria-label="切换版本快捷入口" title="收起或展开版本快捷入口"><i></i><i></i><i></i></summary>${shortcuts}</details>`;
}

function putAtEnd(html, tag, text) {
  const close = tag === "head"
    ? html.search(/<\/head>\s*<body\b/i)
    : html.search(/<\/body>\s*<\/html>\s*$/i);
  requireValue(close >= 0, "需要完整 HTML 文档");
  return html.slice(0, close) + text + html.slice(close);
}

function renderDemo(source, entry, token) {
  const html = source.replace(navPattern, "")
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, () => `<title>${escape(entry.title)} · 演示</title>`);
  const mountNav = `<script>
(() => {
  const nav = document.querySelector(".version-tabs--demo");
  const mount = () => {
    const toolbar = document.querySelector(".proto-editor-workspace .protoWeb-review-toolbar, #protoWebReviewWorkspace:not([hidden]) .protoWeb-review-toolbar");
    const parent = toolbar || document.body;
    if (nav.parentNode !== parent) parent.append(nav);
    nav.toggleAttribute("data-floating", !toolbar);
  };
  new MutationObserver(mount).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  mount();
})();
</script>`;
  return putAtEnd(html, "body", `<!-- version-workbench:start --><style>${navCss}</style>${navigation(entry, "demo", token)}${mountNav}<!-- version-workbench:end -->\n`);
}

function render(page, data, entry, token) {
  const css = read(path.join(templates, "workbench.css"));
  const includes = page === "canvas" ? ["common.js", "canvas-content.js", "canvas.js"] : ["common.js", "index.js"];
  const js = includes.map(file => read(path.join(templates, file))).join("\n").replace(/<\/script/gi, "<\\/script");
  const viewData = entry ? { ...data, title: entry.title, version: entry.version } : {
    versions: data.versions.map(item => token ? {
      ...item, demo: `/edit/${token}/${item.version}/demo?protoWeb-mode=edit`, canvas: item.canvas && `/edit/${token}/${item.version}/canvas`
    } : item)
  };
  const replacements = {
    TITLE: escape(entry ? `${entry.title} · 画布` : "原型版本"),
    CSS: page === "canvas" ? navCss + css : css,
    JS: js,
    DATA: json(viewData),
    CONFIG: json(token ? { api: `/api/${token}`, version: entry?.version, updatedAt: entry?.updatedAt } : null),
    NAV: entry ? navigation(entry, page, token) : ""
  };
  return read(path.join(templates, `${page}.html`)).replace(/{{([A-Z]+)}}/g, (match, key) => replacements[key] ?? match);
}

function audit(file) {
  const result = spawnSync(process.execPath, [path.join(scripts, "audit-single-html.mjs"), file], { encoding: "utf8", maxBuffer: 1024 * 1024 });
  requireValue(result.status === 0, `离线 HTML 校验失败：${path.basename(file)}\n${result.stdout || result.stderr || result.error}`);
}

function transaction(root, prepare) {
  fs.mkdirSync(root, { recursive: true });
  const lock = path.join(root, ".version-workbench-lock");
  const descriptor = fs.openSync(lock, "wx");
  let directory;
  let rollbackFailed = false;
  const applied = [];
  try {
    directory = fs.mkdtempSync(path.join(root, ".version-stage-"));
    const changes = prepare();
    for (const [name, html] of changes) {
      if (html === null) continue;
      const staged = path.join(directory, name);
      fs.writeFileSync(staged, html);
      audit(staged);
    }
    for (const [name, html] of changes) {
      const target = path.join(root, name);
      const backup = path.join(directory, `backup-${name}`);
      const hadOriginal = fs.existsSync(target);
      if (hadOriginal) fs.renameSync(target, backup);
      const change = { target, backup, hadOriginal, installed: false };
      applied.push(change);
      if (html !== null) {
        fs.renameSync(path.join(directory, name), target);
        change.installed = true;
      }
    }
  } catch (error) {
    for (const change of applied.reverse()) {
      try {
        if (change.installed) fs.unlinkSync(change.target);
        if (change.hadOriginal) fs.renameSync(change.backup, change.target);
      } catch {
        rollbackFailed = true;
      }
    }
    if (rollbackFailed) throw new Error(`${error.message}\n回滚未完成，备份位于 ${directory}`);
    throw error;
  } finally {
    try {
      if (directory && !rollbackFailed) {
        for (const name of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, name));
        fs.rmdirSync(directory);
      }
    } finally {
      fs.closeSync(descriptor);
      fs.unlinkSync(lock);
    }
  }
}

function writeVersion(root, { version, title, demo, canvas }, { newOnly = false, expected, attachCanvas = false } = {}) {
  let entry;
  transaction(root, () => {
    const data = readIndex(root);
    requireValue(typeof version === "string" && versionPattern.test(version), "版本号须由字母、数字、点、下划线或连字符组成");
    const old = data.versions.find(item => item.version === version.toLowerCase());
    requireValue(!newOnly || !old, "该版本号已存在");
    requireValue(!expected || old?.updatedAt === expected, "版本已更新，请刷新后重试");
    requireValue(!attachCanvas || (old && !old.canvas), "该版本已有画布");
    if (canvas === undefined && old?.canvas) canvas = payload(read(path.join(root, old.canvas)), dataId);
    entry = makeVersion(version, title || old?.title, Boolean(canvas));
    const annotation = payload(demo, noteId);
    requireValue(Array.isArray(annotation.annotations), "演示 HTML 的标注数据无效");
    data.versions = [entry, ...data.versions.filter(item => item.version !== entry.version)];
    const files = new Map([
      [entry.demo, renderDemo(demo, entry)],
      [indexName, render("index", data)]
    ]);
    if (entry.canvas) files.set(entry.canvas, render("canvas", makeCanvas(canvas, annotation), entry));
    return files;
  });
  return entry;
}

function deleteVersion(root, version) {
  transaction(root, () => {
    const { entry } = readVersion(root, version);
    const data = readIndex(root);
    data.versions = data.versions.filter(item => item.version !== version);
    const files = new Map([[entry.demo, null], [indexName, render("index", data)]]);
    if (entry.canvas) files.set(entry.canvas, null);
    return files;
  });
}

function makeSession(demo, version) {
  const data = payload(demo, noteId);
  const now = new Date().toISOString();
  return {
    format: "protoWeb-review-session@1", prototypeId: data.prototypeId, sessionId: randomUUID(), sourceHtml: `${version}-demo.html`,
    baseHtmlHash: hash(json(data)), baseRevision: data.version || 1, createdAt: now, updatedAt: now, status: "draft",
    operations: [], baseAnnotations: data.annotations, baseGlobalMeta: data.globalMeta || {},
    workingGlobalMeta: data.globalMeta || {}, baseGlobalSections: data.globalSections || [],
    workingGlobalSections: (data.globalSections || []).map(section => ({ ...section, _editState: "original" })),
    workingAnnotations: data.annotations.map(note => ({ ...note, _editState: "original", _contentPolicy: "direct" })),
    baseScopes: data.scopes || [], workingScopes: data.scopes || []
  };
}

function mergeSession(demo, session) {
  const data = payload(demo, noteId);
  data.annotations = session.workingAnnotations.filter(note => note._editState !== "deleted").map(note => {
    const { _editState, _contentPolicy, _aiContent, _aiFormat, _route, ...clean } = note;
    if (_contentPolicy === "ai-polish") {
      requireValue(typeof _aiContent === "string" && _aiContent.trim(), `标注「${clean.title}」仍需 AI 润色`);
      clean.content = _aiContent;
      clean.format = _aiFormat || "markdown";
    }
    return clean;
  });
  data.globalMeta = session.workingGlobalMeta;
  data.globalSections = session.workingGlobalSections.filter(section => section._editState !== "deleted").map(({ _editState, ...section }) => section);
  if (session.workingScopes?.length || data.scopes) data.scopes = session.workingScopes;
  data.version = (Number(data.version) || 1) + 1;
  return demo.replace(scriptPattern(noteId), (match, open, contents, close) => open + json(data) + close);
}

const canvasFields = [
  {
    read: note => note.title,
    restore: note => ({ title: note.title }),
    apply: note => ({ title: note.title })
  },
  {
    read: note => [note.content, note.format || "markdown"],
    restore: note => ({
      content: note.content, format: note.format,
      _contentPolicy: note._contentPolicy, _aiContent: note._aiContent, _aiFormat: note._aiFormat
    }),
    apply: note => ({
      content: note.content, format: note.format || "markdown",
      _contentPolicy: "direct", _aiContent: undefined, _aiFormat: undefined
    })
  }
];

function setSessionAnnotation(session, id, value) {
  const original = session.baseAnnotations.find(note => note.id === id);
  const index = session.workingAnnotations.findIndex(note => note.id === id);
  session.operations = session.operations.filter(operation => operation.entityType !== "annotation" || operation.id !== id);
  if (!value || (!original && value._editState === "deleted")) {
    if (!original) {
      if (index >= 0) session.workingAnnotations.splice(index, 1);
      return;
    }
    value = { ...original, _editState: "deleted" };
  }
  const { _editState, _aiContent, _aiFormat, _route, _contentPolicy = "direct", ...data } = value;
  const note = Object.fromEntries(Object.entries(data).filter(([, item]) => item !== undefined));
  let state = "original";
  if (_editState === "deleted") {
    state = "deleted";
    session.operations.push({ entityType: "annotation", action: "delete", id });
  } else if (!original || !isDeepStrictEqual(note, original) || _contentPolicy !== "direct") {
    state = original ? "modified" : "added";
    session.operations.push({ entityType: "annotation", action: original ? "update" : "add", id, value: note, contentPolicy: _contentPolicy });
  }
  const updated = { ...value, _editState: state, _contentPolicy };
  if (index >= 0) session.workingAnnotations[index] = updated;
  else session.workingAnnotations.push(updated);
}

function synchronizeCanvasNotes(session, canvas) {
  const base = new Map(session.baseAnnotations.map(note => [note.id, note]));
  const working = new Map(session.workingAnnotations.map(note => [note.id, note]));
  // Track only the fields written by the canvas so undo can preserve edits made in the demo.
  const previous = new Map(Object.entries(session.canvasNoteChanges || {}));
  const projected = new Map((canvas ? linkedNotes(canvas, session.baseAnnotations) : []).map(note => [note.id, note]));
  if (!session.canvasNoteChanges) {
    for (const id of session.canvasNoteIds || []) {
      if (working.has(id)) {
        previous.set(id, { source: projected.get(id) || working.get(id), created: !base.has(id), restore: canvasFields.map(field =>
          base.has(id) ? field.restore(base.get(id)) : null) });
      }
    }
  }
  const next = new Map();
  let changed = previous.size !== projected.size;
  for (const [id, source] of projected) {
    const prior = previous.get(id);
    const existing = working.get(id);
    const original = base.get(id);
    const restore = prior?.restore.slice() || canvasFields.map(() => null);
    const edits = {};
    const previousSource = prior?.source || original;
    for (const [index, field] of canvasFields.entries()) {
      if (previousSource && isDeepStrictEqual(field.read(source), field.read(previousSource))) continue;
      changed = true;
      if (!existing || existing._editState === "deleted") continue;
      if (!prior || !restore[index] || !isDeepStrictEqual(field.restore(existing), field.apply(prior.source))) {
        restore[index] = field.restore(existing);
      }
      Object.assign(edits, field.apply(source));
    }
    if (existing && Object.keys(edits).length) setSessionAnnotation(session, id, { ...existing, ...edits });
    else if (!prior && !existing) setSessionAnnotation(session, id, source);
    next.set(id, { source, restore, created: prior?.created ?? (!existing && !original) });
  }
  for (const [id, prior] of previous) {
    if (projected.has(id)) continue;
    changed = true;
    const existing = working.get(id);
    if (existing?._editState === "deleted" || !existing) continue;
    if (prior.created) {
      setSessionAnnotation(session, id, null);
      continue;
    }
    const edits = {};
    for (const [index, field] of canvasFields.entries()) {
      if (prior.restore[index] && isDeepStrictEqual(field.restore(existing), field.apply(prior.source))) {
        Object.assign(edits, field.restore(prior.restore[index]));
      }
    }
    if (Object.keys(edits).length) setSessionAnnotation(session, id, { ...existing, ...edits });
  }
  session.canvasNoteIds = [...projected.keys()];
  session.canvasNoteChanges = Object.fromEntries(next);
  if (changed) session.updatedAt = new Date().toISOString();
  return changed;
}

function mergeConcurrentCanvasNotes(incoming, session) {
  // The editor can save a session opened before the latest canvas autosave.
  const previous = new Map(Object.entries(incoming.canvasNoteChanges || {}));
  const latest = new Map(Object.entries(session.canvasNoteChanges || {}));
  for (const id of new Set([...previous.keys(), ...latest.keys()])) {
    const before = previous.get(id);
    const after = latest.get(id);
    if (isDeepStrictEqual(before?.source, after?.source)) continue;
    const draftNote = incoming.workingAnnotations.find(note => note.id === id);
    const currentNote = session.workingAnnotations.find(note => note.id === id);
    const original = session.baseAnnotations.find(note => note.id === id);
    if (!after && !original) {
      setSessionAnnotation(incoming, id, null);
    } else if (!original && !before && !draftNote && currentNote) {
      setSessionAnnotation(incoming, id, currentNote);
    } else if (draftNote && currentNote && draftNote._editState !== "deleted") {
      const restored = { ...draftNote };
      for (const [index, field] of canvasFields.entries()) {
        const baseline = before ? field.apply(before.source) : after?.restore[index] || (original && field.restore(original));
        if (baseline && isDeepStrictEqual(field.restore(draftNote), field.restore(baseline))) {
          Object.assign(restored, field.restore(currentNote));
        }
      }
      setSessionAnnotation(incoming, id, restored);
    }
  }
  incoming.canvasNoteIds = session.canvasNoteIds;
  incoming.canvasNoteChanges = session.canvasNoteChanges;
}

function getReview(root, current, draft = readCanvasDraft(root, current)) {
  const file = reviewPath(root, current.entry.version);
  const saved = fs.existsSync(file) ? JSON.parse(read(file)) : null;
  const fresh = makeSession(current.demo, current.entry.version);
  requireValue(!saved?.operations.length || saved.baseHtmlHash === fresh.baseHtmlHash, "正式演示已更新，现有标注草稿需要重新核对");
  const session = saved?.baseHtmlHash === fresh.baseHtmlHash ? saved : fresh;
  if (synchronizeCanvasNotes(session, draft?.canvas || current.canvas) || session !== saved) writeDraftFile(file, session);
  return session;
}

function publishDrafts(root, current, session, draft) {
  checkCanvasDraft(draft, current);
  const source = draft?.canvas || current.canvas;
  const linkedIds = new Set(session.canvasNoteIds || []);
  const canvas = source && { ...source, comments: (source.comments || []).filter(note => !linkedIds.has(note.id)) };
  const demo = session.operations.length ? mergeSession(current.demo, session) : current.demo;
  const entry = writeVersion(root, { ...current.entry, demo, canvas }, { expected: current.entry.updatedAt });
  fs.rmSync(reviewPath(root, entry.version), { force: true });
  if (readCanvasDraft(root, current)?.updatedAt === draft?.updatedAt) fs.rmSync(draftPath(root, entry.version), { force: true });
  return entry;
}

function applyPendingDrafts(root, selectedVersion) {
  const { versions } = readIndex(root);
  requireValue(!selectedVersion || versions.some(entry => entry.version === selectedVersion), "找不到该版本");
  const pending = [];
  for (const entry of versions) {
    if (selectedVersion && entry.version !== selectedVersion) continue;
    const canvasFile = draftPath(root, entry.version);
    const reviewFile = reviewPath(root, entry.version);
    const hasCanvasDraft = fs.existsSync(canvasFile);
    const review = fs.existsSync(reviewFile) ? JSON.parse(read(reviewFile)) : null;
    if (!hasCanvasDraft && !review?.operations.length) continue;
    const current = readVersion(root, entry.version);
    const draft = readCanvasDraft(root, current);
    if (!draft && review?.operations.length) {
      const official = payload(current.demo, noteId);
      if (review.baseHtmlHash !== hash(json(official))) {
        const { version: officialRevision, ...officialContent } = official;
        const { version: nextRevision, ...draftContent } = payload(mergeSession(current.demo, review), noteId);
        if (isDeepStrictEqual(officialContent, draftContent)) {
          fs.renameSync(reviewFile, `${reviewFile}.${randomUUID()}.applied`);
          continue;
        }
      }
    }
    checkCanvasDraft(draft, current);
    const session = getReview(root, current, draft);
    pending.push({ current, draft, session });
  }
  for (const { session } of pending) {
    const unfinished = session.workingAnnotations.find(note =>
      note._editState !== "deleted" && note._contentPolicy === "ai-polish" && !String(note._aiContent || "").trim());
    requireValue(!unfinished, `标注「${unfinished?.title}」仍需 AI 润色`);
  }
  return pending.map(({ current, draft, session }) => ({
    version: publishDrafts(root, current, session, draft).version,
    annotationOperations: session.operations.length,
    canvasDraft: Boolean(draft)
  }));
}

function send(response, status, body, mime = "application/json; charset=utf-8") {
  response.writeHead(status, { "Content-Type": mime, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  response.end(typeof body === "string" ? body : json(body));
}

async function bodyJson(request) {
  requireValue(request.headers["content-type"]?.startsWith("application/json"), "请求需要 application/json");
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    requireValue(size <= maximumBytes, "编辑数据过大");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function editorPage(demo, entry, token) {
  const config = {
    token, apiBase: `/api/${token}/review/${entry.version}`,
    platform: payload(demo, noteId).mobile ? "mobile" : "web",
    stableUrl: `/edit/${token}/${entry.version}/demo?protoWeb-mode=edit`
  };
  const restored = renderDemo(demo.includes(UI_START) ? refreshWebAnnotationFramework(demo) : demo, entry, token);
  const styles = `<link rel="stylesheet" href="/edit/${token}/editor.css">`;
  const scripts = `<script>window.__PROTOTYPE_ANNOTATION_EDITOR_CONFIG__=${json(config)}</script><script defer src="/edit/${token}/editor.js"></script>`;
  const actions = `<div id="version-apply-actions" hidden><button type="button" class="proto-editor-button primary" id="version-apply-notes">应用到版本</button><output id="version-apply-status" role="status"></output></div><script>
const versionActions = document.getElementById("version-apply-actions");
const attachVersionActions = () => {
  const panel = document.querySelector(".proto-editor-note-tools");
  if (!panel) return;
  panel.prepend(versionActions);
  versionActions.hidden = false;
  versionPanelObserver.disconnect();
};
const versionPanelObserver = new MutationObserver(attachVersionActions);
versionPanelObserver.observe(document.body,{subtree:true,childList:true});
attachVersionActions();
document.getElementById("version-apply-notes").onclick=async event=>{
 const button=event.currentTarget;
 const status=document.getElementById("version-apply-status");
 button.disabled=true;
 try {
   const editor=window.__protoEditorEditor;
   if (editor?.save) await editor.save();
   const response=await fetch(${json(`/api/${token}`)},{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"apply",version:${json(entry.version)}})});
   const result=await response.json();
   if(!response.ok) throw Error(result.error);
   location.reload();
 } catch(error){status.textContent=error.message;button.disabled=false;}
};
</script>`;
  return putAtEnd(putAtEnd(restored, "head", styles), "body", scripts + actions);
}

async function serve(root, options) {
  const stateFile = path.join(root, ".version-workbench-server.json");
  const version = options.version || readIndex(root).versions[0]?.version;
  const currentVersion = version && readVersion(root, version);
  const requestedViews = options.view ? [options.view] : ["index", "demo", "canvas"];
  requireValue(requestedViews.every(view => ["index", "demo", "canvas"].includes(view)), "编辑页须为 index、demo 或 canvas");
  requireValue(options.view !== "canvas" || currentVersion?.entry.canvas, "该版本尚未生成画布");
  const printUrls = ({ origin, token }) => {
    const editUrls = {};
    for (const view of requestedViews) {
      if (view === "index") editUrls.index = `${origin}/edit/${token}/index`;
      else if (version && (view !== "canvas" || currentVersion.entry.canvas)) editUrls[view] = `${origin}/edit/${token}/${version}/${view}${view === "demo" ? "?protoWeb-mode=edit" : ""}`;
    }
    console.log(JSON.stringify({ status: "ready", editUrls }, null, 2));
  };
  if (fs.existsSync(stateFile)) {
    const state = JSON.parse(read(stateFile));
    if (/^http:\/\/127\.0\.0\.1:\d+$/.test(state.origin) && /^[a-f0-9-]{36}$/.test(state.token)) {
      const response = await fetch(`${state.origin}/api/${state.token}/health`, { signal: AbortSignal.timeout(1500) }).catch(() => null);
      if (response?.ok && (await response.json()).revision === serverRevision) return printUrls(state);
    }
  }

  const previousState = fs.existsSync(stateFile) ? JSON.parse(read(stateFile)) : null;
  const reusableState = /^http:\/\/127\.0\.0\.1:\d+$/.test(previousState?.origin) && /^[a-f0-9-]{36}$/.test(previousState?.token);
  const token = reusableState ? previousState.token : randomUUID();
  const htmlMime = "text/html; charset=utf-8";
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const [area, key, route, command] = url.pathname.split("/").slice(1);
      if (!["api", "edit"].includes(area) || key !== token) return send(response, 404, { error: "编辑链接无效" });
      const method = request.method;
      if (area === "edit" && method === "GET") {
        if (route === "index") {
          return send(response, 200, render("index", readIndex(root), null, token), htmlMime);
        }
        if (route === "canvas-marked.js") {
          return send(response, 200, read(path.join(assets, "web-annotation", "marked.umd.js")), "text/javascript; charset=utf-8");
        }
        if (route === "editor.css" || route === "editor.js") {
          return send(response, 200, read(path.join(assets, "annotation-editor", `prototype-annotation-${route}`)), route.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8");
        }
        if (command === "canvas" || command === "demo") {
          const current = readVersion(root, route);
          if (command === "demo") return send(response, 200, editorPage(current.demo, current.entry, token), htmlMime);
          if (!current.entry.canvas) return send(response, 404, { error: "该版本尚未生成画布" });
          const draft = readCanvasDraft(root, current);
          checkCanvasDraft(draft, current);
          const session = getReview(root, current, draft);
          const canvas = makeCanvas(draft?.canvas || current.canvas, {
            annotations: session.workingAnnotations, scopes: session.workingScopes
          });
          const liveNotes = new Map(canvas.notes.map(note => [note.id, note]));
          const projectedIds = new Set(session.canvasNoteIds);
          canvas.comments = canvas.comments.flatMap(comment => {
            if (!projectedIds.has(comment.id)) return [comment];
            const note = liveNotes.get(comment.id);
            return note ? [{ ...comment, title: note.title, body: note.body, format: note.format }] : [];
          });
          return send(response, 200, render("canvas", canvas,
            { ...current.entry, updatedAt: draft?.updatedAt || current.entry.updatedAt }, token), htmlMime);
        }
      }
      if (area === "api" && route === "health" && method === "GET") return send(response, 200, { ok: true, revision: serverRevision });
      if (area === "api" && route === "review") {
        const endpoint = url.pathname.split("/")[5];
        const incoming = method === "PUT" ? await bodyJson(request) : null;
        const current = readVersion(root, command);
        const session = getReview(root, current);
        if (endpoint === "status" && method === "GET") {
          return send(response, 200, { sessionId: session.sessionId, updatedAt: session.updatedAt });
        }
        if (endpoint === "session" && method === "GET") return send(response, 200, session);
        if (endpoint === "session" && method === "PUT") {
          requireValue(incoming.sessionId === session.sessionId && incoming.baseHtmlHash === session.baseHtmlHash, "编辑会话已过期");
          requireValue(["workingAnnotations", "workingGlobalSections", "operations"].every(field => Array.isArray(incoming[field])), "标注草稿无效");
          mergeConcurrentCanvasNotes(incoming, session);
          incoming.updatedAt = new Date().toISOString();
          writeDraftFile(reviewPath(root, command), incoming);
          return send(response, 200, { status: "saved", sessionId: incoming.sessionId, updatedAt: incoming.updatedAt, operationCount: incoming.operations.length });
        }
      }
      if (area === "api" && !route && method === "POST") {
        const action = await bodyJson(request);
        const savedVersion = String(action.version || "").toLowerCase();
        const current = readVersion(root, action.action === "copy" ? action.source || action.fromVersion : savedVersion);
        const { entry, demo, canvas } = current;
        if (action.action === "delete") {
          deleteVersion(root, savedVersion);
          fs.rmSync(reviewPath(root, savedVersion), { force: true });
          fs.rmSync(draftPath(root, savedVersion), { force: true });
        } else if (action.action === "copy") {
          writeVersion(root, { version: savedVersion, title: action.title, demo, canvas }, { newOnly: true });
        } else if (action.action === "rename") {
          writeVersion(root, { ...entry, demo, canvas, title: makeVersion(savedVersion, action.title).title }, { expected: entry.updatedAt });
        } else if (action.action === "canvas-draft") {
          requireValue(entry.canvas, "该版本尚未生成画布");
          const updatedAt = writeCanvasDraft(root, current, action);
          getReview(root, current);
          return send(response, 200, { ok: true, updatedAt });
        } else if (action.action === "apply") {
          const draft = readCanvasDraft(root, current);
          const session = getReview(root, current, draft);
          if (session.operations.length || draft) publishDrafts(root, current, session, draft);
        } else throw new Error("未知编辑操作");
        return send(response, 200, { ok: true });
      }
      send(response, 404, { error: "找不到编辑页" });
    } catch (error) {
      if (!response.headersSent) send(response, 400, { error: error.message });
      else response.end();
    }
  });
  const preferredPort = Number(options.port) || (reusableState ? Number(new URL(previousState.origin).port) : 0);
  const listen = port => new Promise((resolve, reject) => {
    const onError = error => reject(error);
    server.once("error", onError);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", onError);
      resolve();
    });
  });
  try {
    await listen(preferredPort);
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    await listen(0);
  }
  const state = { origin: `http://127.0.0.1:${server.address().port}`, token };
  fs.writeFileSync(stateFile, json(state));
  printUrls(state);
}

const [command, output, ...args] = process.argv.slice(2);
const options = Object.fromEntries(Array.from({ length: Math.floor(args.length / 2) }, (_, index) => args.slice(index * 2, index * 2 + 2)));
try {
  requireValue(output && ["save", "generate-canvas", "serve", "apply", "apply-canvas"].includes(command), [
    "用法：",
    "  save <输出目录> --version <版本号> --title <标题> --demo <HTML> [--canvas <JSON>]",
    "  generate-canvas <输出目录> --version <版本号> --canvas <JSON>",
    "  serve <输出目录> [--version <版本号>] [--view <index|demo|canvas>]",
    "  apply <输出目录> [--version <版本号>]",
    "  apply-canvas <输出目录> --version <版本号>"
  ].join("\n"));
  const root = path.resolve(output);
  if (command === "save") {
    requireValue(options["--version"] && options["--demo"], "保存需要版本号和演示 HTML");
    const current = options["--keep-canvas"] ? readVersion(root, options["--version"]) : null;
    const source = read(options["--demo"]);
    const platforms = attributeValuesOnMarkedElements(webHostHtml(source), "data-proto-app", "data-proto-platform");
    const web = platforms.includes("web") || source.includes(UI_START);
    let demo = source;
    if (web) {
      requireValue(platforms.length === 1 && platforms[0] === "web", 'Web 演示必须有唯一的 data-proto-app 根节点且声明 data-proto-platform="web"');
      const originalData = source.match(scriptPattern(noteId))?.[0];
      demo = refreshWebAnnotationFramework(source);
      requireValue(demo.match(scriptPattern(noteId))?.[0] === originalData, "更新审阅组件时标注数据发生变化");
    }
    const entry = writeVersion(root, {
      version: options["--version"], title: options["--title"], demo,
      canvas: current?.canvas ?? (options["--canvas"] ? readCapture(options["--canvas"]) : undefined)
    }, { expected: current?.entry.updatedAt });
    console.log(JSON.stringify({ ...entry, index: path.join(root, indexName), demo: path.join(root, entry.demo), canvas: entry.canvas && path.join(root, entry.canvas) }, null, 2));
  } else if (command === "generate-canvas") {
    requireValue(options["--version"] && options["--canvas"], "生成画布需要版本号和画布 JSON");
    const current = readVersion(root, options["--version"]);
    const canvas = readCapture(options["--canvas"]);
    requireValue(canvas.boards.length, "生成画布至少需要一张画板");
    const entry = writeVersion(root, { ...current.entry, demo: current.demo, canvas }, { expected: current.entry.updatedAt, attachCanvas: true });
    console.log(JSON.stringify({ version: entry.version, boards: canvas.boards.length, canvas: path.join(root, entry.canvas) }, null, 2));
  } else if (command === "apply") {
    const saved = applyPendingDrafts(root, options["--version"]);
    console.log(JSON.stringify({ status: saved.length ? "applied" : "no-changes", saved }, null, 2));
  } else if (command === "apply-canvas") {
    const current = readVersion(root, options["--version"]);
    const draft = readCanvasDraft(root, current);
    requireValue(draft, "该版本暂无画布草稿");
    checkCanvasDraft(draft, current);
    const entry = publishDrafts(root, current, getReview(root, current, draft), draft);
    console.log(JSON.stringify(entry, null, 2));
  } else {
    requireValue(fs.existsSync(path.join(root, indexName)), "请先保存一个版本");
    await serve(root, { version: options["--version"], view: options["--view"], port: options["--port"] });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
