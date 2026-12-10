import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { chromium } = await import(process.env.PROTO_TEST_PLAYWRIGHT || "playwright");
const scripts = fileURLToPath(new URL("./", import.meta.url));
const examples = fileURLToPath(new URL("../../docs/examples/", import.meta.url));
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "prototype-canvas-qa-"));
const source = path.join(scratch, "sales-dashboard.html");
const output = path.join(scratch, "versions");
const version = "v1";
const title = "销售数据看板";
const canvasPath = path.join(output, version + "-canvas.html");
const demoPath = path.join(output, version + "-demo.html");
const indexPath = path.join(output, "index.html");
const versionArgs = [output, "--version", version];
const noteId = "sales-period-filter";
const newTitle = "销售统计规则";
const editedText = "选择统计周期后统一更新";
const linkText = "查看说明";

function command(script, args) {
  const result = spawnSync(process.execPath, [path.join(scripts, script), ...args], {
    encoding: "utf8",
    timeout: 15000
  });
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
  return result.stdout;
}

function workbench(action, ...args) {
  return JSON.parse(command("version-workbench.mjs", [action, ...versionArgs, ...args]));
}

async function waitForServer(server) {
  const stateFile = path.join(output, ".version-workbench-server.json");
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && server.exitCode === null) {
    const state = await fs.readFile(stateFile, "utf8").then(JSON.parse).catch(() => null);
    if (state) return state.origin + "/edit/" + state.token + "/" + version + "/canvas";
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  assert.fail("画布编辑服务未就绪");
}

async function openCanvas(page, url) {
  await page.goto(url);
  await page.locator("html[data-workbench-status='ready']").waitFor();
  await page.locator(".canvas-board img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
}

function board(page, id) {
  return page.locator('.canvas-board[data-board-id="' + id + '"]');
}

function note(page, id) {
  return page.locator('.canvas-note[data-note-id="' + id + '"]');
}

function box(locator) {
  return locator.evaluate(node => ({ x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight }));
}

function scrollPosition(page) {
  return page.locator("#canvas-scroll").evaluate(node => [node.scrollLeft, node.scrollTop]);
}

async function drag(page, locator, dx, dy, cancel = false) {
  await locator.scrollIntoViewIfNeeded();
  const rect = await locator.boundingBox();
  assert.ok(rect, "拖动手柄应该可见");
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  if (cancel) await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.mouse.up();
}

function offset(before, dx, dy) {
  return { ...before, x: before.x + dx, y: before.y + dy };
}

async function verifyCardLayout(page) {
  const first = note(page, noteId);
  const second = note(page, "sales-revenue-basis");
  const third = note(page, "sales-trend-basis");
  const scroll = page.locator("#canvas-scroll");
  const originalFirst = await box(first);
  const neighbors = await Promise.all([box(second), box(third)]);
  assert.equal(await first.evaluate(card => getComputedStyle(card).position), "absolute");

  await first.locator("strong").click();
  const handle = first.getByRole("button", { name: "拖动调整批注框宽度" });
  await scroll.evaluate(node => { node.scrollTop = 25; });
  const view = await scrollPosition(page);
  await drag(page, handle, 1100, 0);
  assert.equal((await box(first)).w, 1200, "批注宽度上限应为 1200px");
  assert.deepEqual(await Promise.all([box(second), box(third)]), neighbors, "调宽应保留相邻批注坐标");
  assert.deepEqual(await scrollPosition(page), view, "调宽应稳定画布视口");
  await page.keyboard.press("Control+z");
  assert.deepEqual(await box(first), originalFirst);

  await first.locator("strong").click();
  await drag(page, handle, 120, 0, true);
  assert.deepEqual(await box(first), originalFirst, "取消调宽应恢复原尺寸");
  await drag(page, handle, 100, 0);
  const resized = await box(first);
  assert.equal(resized.w, originalFirst.w + 100);

  await drag(page, second.locator("strong"), -60, -45);
  assert.deepEqual(await box(second), offset(neighbors[0], -60, -45), "首次向上拖动应停在松手位置");
  await drag(page, second.locator("strong"), -25, -30);
  assert.deepEqual(await box(second), offset(neighbors[0], -85, -75), "再次向上拖动应停在松手位置");
  assert.equal((await box(first)).w, resized.w);
  return { first: await box(first), second: await box(second) };
}

async function verifyBoardLayout(page) {
  const dashboard = board(page, "dashboard");
  const image = dashboard.locator("img");
  const before = await box(image);
  await dashboard.locator("h2").click();
  const handle = dashboard.getByRole("button", { name: "拖动缩放图片" });
  await drag(page, handle, -160, -100);
  const smaller = await box(image);
  assert.equal(smaller.w, before.w - 160);
  assert.ok(Math.abs(smaller.h - smaller.w * before.h / before.w) < 2, "画板图片应保持宽高比");
  await page.keyboard.press("Control+z");
  assert.deepEqual(await box(image), before);

  const overlay = board(page, "customer-detail");
  const overlayImage = overlay.locator("img");
  await overlay.locator("h2").click();
  await drag(page, overlay.getByRole("button", { name: "拖动缩放图片" }), 300, 0);
  const dimensions = await box(overlayImage);
  const customerPage = await box(board(page, "customers").locator("img"));
  assert.ok(dimensions.w < customerPage.w && dimensions.h < customerPage.h, "抽屉画板缩放后仍应小于所在页面");
  assert.ok(Math.abs((dimensions.h - 2) - (dimensions.w - 2) * 1800 / 860) < 2, "抽屉画板图片应保持宽高比");
}

async function overlapBoards(page) {
  const dashboard = board(page, "dashboard");
  const customers = board(page, "customers");
  const dashboardBox = await box(dashboard);
  const customersBox = await box(customers);
  await dashboard.locator("h2").click();
  await drag(page, dashboard.locator("h2"), customersBox.x - dashboardBox.x, customersBox.y - dashboardBox.y);
  const overlapping = await box(dashboard);
  assert.deepEqual(
    { x: overlapping.x, y: overlapping.y },
    { x: customersBox.x, y: customersBox.y },
    "手动拖动的画板应允许重叠"
  );
  return { dashboard: overlapping, customers: customersBox };
}

async function verifyMixedSelection(page) {
  const dashboard = board(page, "dashboard");
  const card = note(page, noteId);
  const actions = page.locator("#canvas-actions");
  const before = await Promise.all([box(dashboard), box(card)]);
  await dashboard.locator("h2").click();
  await card.locator("strong").click({ modifiers: ["Control"] });
  assert.equal(await page.locator(".is-multi-selected").count(), 2);
  assert.deepEqual(await actions.getByRole("button").allTextContents(), ["删除所选（2）"]);
  await drag(page, dashboard.locator("h2"), 55, 36);
  assert.deepEqual(await Promise.all([box(dashboard), box(card)]), before.map(item => offset(item, 55, 36)));
  await page.keyboard.press("Control+z");
  assert.deepEqual(await Promise.all([box(dashboard), box(card)]), before);
  await dashboard.locator("h2").click();
  await card.locator("strong").click({ modifiers: ["Control"] });
  await actions.getByRole("button", { name: "删除所选（2）" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "删除", exact: true }).click();
  await dashboard.waitFor({ state: "detached" });
  assert.equal(await card.count(), 0);
  await page.keyboard.press("Control+z");
  await dashboard.waitFor();
  assert.deepEqual(await Promise.all([box(dashboard), box(card)]), before);
}

async function editExistingNote(page) {
  const card = note(page, noteId);
  await card.locator("strong").dblclick();
  const dialog = page.getByRole("dialog", { name: "编辑批注" });
  await dialog.waitFor();
  assert.equal(await dialog.count(), 1, "双击只应打开一个编辑框");
  await dialog.getByRole("textbox", { name: "标题" }).fill(newTitle);
  const body = dialog.getByRole("textbox", { name: "正文" });
  await body.fill(editedText);
  await body.press("Control+a");
  for (const name of ["加粗", "下划线", "删除线"]) {
    await dialog.getByRole("button", { name }).click();
  }
  await dialog.getByRole("combobox", { name: "字号" }).selectOption("5");
  await dialog.locator('input[type="color"]').fill("#13579b");
  await body.press("Control+End");
  await dialog.getByRole("button", { name: "换行" }).click();
  await dialog.getByRole("button", { name: "插入链接" }).click();
  const linkDialog = page.getByRole("dialog", { name: "插入链接" });
  await linkDialog.getByRole("textbox", { name: "网址" }).fill("mailto:test@example.com");
  await linkDialog.getByRole("button", { name: "插入", exact: true }).click();
  assert.match(await linkDialog.getByRole("alert").textContent(), /HTTP 或 HTTPS/);
  await linkDialog.getByRole("textbox", { name: "网址" }).fill("https://example.com/sales");
  await linkDialog.getByRole("textbox", { name: "显示文字" }).fill(linkText);
  await linkDialog.getByRole("button", { name: "插入", exact: true }).click();
  await body.getByRole("link", { name: linkText }).waitFor();
  await body.press("Control+End");
  await dialog.getByRole("button", { name: "插入表格" }).click();
  const tableDialog = page.getByRole("dialog", { name: "插入表格" });
  await tableDialog.getByRole("textbox", { name: "行数" }).fill("2");
  await tableDialog.getByRole("button", { name: "插入", exact: true }).click();
  await body.getByRole("table").waitFor();
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await verifyRichNote(card);
}

async function verifyRichNote(card) {
  assert.equal(await card.locator(":scope > strong").textContent(), newTitle);
  const body = card.locator(".canvas-note-body");
  for (const selector of ["b, strong", "u", "strike, s, del", 'font[color="#13579b"]', 'font[size="5"]']) {
    assert.ok((await body.locator(selector).allTextContents()).some(text => text.trim() === editedText), selector + " 应保留已选文本格式");
  }
  assert.ok(await body.locator("br").count());
  assert.equal(await body.getByRole("link", { name: linkText }).getAttribute("href"), "https://example.com/sales");
  assert.equal(await body.locator("table td").count(), 4);
}

async function assertDraftSaved(page) {
  await page.waitForFunction(() => document.getElementById("canvas-draft-status").textContent === "草稿已保存");
}

async function snapshotFiles() {
  return Promise.all([indexPath, demoPath, canvasPath].map(file => fs.readFile(file, "utf8")));
}

async function verifyEdits(browser, url) {
  const page = await browser.newPage({ viewport: { width: 2400, height: 1000 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    const published = await snapshotFiles();
    const demoResponse = await page.request.get(url.replace(/\/canvas$/, "/demo?protoWeb-mode=edit"));
    assert.equal(demoResponse.status(), 200);
    assert.doesNotMatch(await demoResponse.text(), /version-apply-notes|应用到版本/, "演示编辑页不应提供页面内发布按钮");
    await openCanvas(page, url);
    assert.equal(await page.getByRole("button", { name: "应用到版本" }).count(), 0);
    await page.getByRole("button", { name: "快捷键" }).click();
    const shortcuts = page.getByRole("dialog", { name: "画布快捷键" });
    assert.match(await shortcuts.textContent(), /Ctrl \+ 左键/);
    await shortcuts.getByRole("button", { name: "关闭" }).click();
    await verifyBoardLayout(page);
    await page.locator("#canvas-scroll").evaluate(node => node.scrollTo(0, 0));
    const cards = await verifyCardLayout(page);
    await verifyMixedSelection(page);
    await editExistingNote(page);
    const boards = await overlapBoards(page);
    await assertDraftSaved(page);
    assert.deepEqual(await snapshotFiles(), published, "浏览器自动保存应仅写入草稿");

    await openCanvas(page, url);
    assert.deepEqual(await box(board(page, "dashboard")), boards.dashboard, "草稿重载后应保留重叠画板坐标");
    assert.deepEqual(await box(board(page, "customers")), boards.customers);
    const card = note(page, noteId);
    assert.equal((await box(card)).w, cards.first.w);
    assert.deepEqual(await box(note(page, "sales-revenue-basis")), cards.second);
    await verifyRichNote(card);
    await page.keyboard.press("Control+z");
    await verifyRichNote(card);

    const applied = workbench("apply");
    assert.equal(applied.status, "applied");
    assert.equal(applied.saved[0].version, version);
    const files = await snapshotFiles();
    assert.ok(files.every((file, index) => file !== published[index]), "明确发布后应更新汇总、演示和画布 HTML");

    // A newly loaded editor must accept another draft after publishing the previous one.
    await openCanvas(page, url);
    assert.deepEqual(await box(board(page, "dashboard")), boards.dashboard, "正式发布后应保留重叠画板坐标");
    assert.deepEqual(await box(board(page, "customers")), boards.customers);
    await verifyRichNote(card);
    await card.locator("strong").click();
    await page.keyboard.press("ArrowDown");
    await assertDraftSaved(page);
    assert.deepEqual(await snapshotFiles(), files);
    assert.deepEqual(errors, []);
    return boards;
  } finally {
    await page.close();
  }
}

async function verifyOffline(browser, boards) {
  const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await openCanvas(page, pathToFileURL(canvasPath).href);
    assert.deepEqual(await box(board(page, "dashboard")), boards.dashboard, "离线重开后应保留重叠画板坐标");
    assert.deepEqual(await box(board(page, "customers")), boards.customers);
    await verifyRichNote(note(page, noteId));
    assert.equal(await page.getByRole("button", { name: "快捷键" }).count(), 0);
    await page.getByRole("link", { name: "演示", exact: true }).click();
    const data = JSON.parse(await page.locator("#prototypeAnnotationData").textContent());
    const annotation = data.annotations.find(item => item.id === noteId);
    assert.equal(annotation.scope, "page:dashboard");
    assert.equal(annotation.target, "#sales-period");
    assert.equal(annotation.title, newTitle);
    assert.match(annotation.content, new RegExp(editedText));
    await page.locator("#protoWebLauncher").click();
    await page.locator("#protoWebOpenReview").click();
    const card = page.locator('#protoWebReviewNoteList [data-note-id="' + noteId + '"]');
    await card.waitFor();
    assert.match(await card.textContent(), new RegExp(newTitle));
    await card.click();
    await page.locator("#sales-period.protoWeb-review-target-highlight").waitFor();
  } finally {
    await context.close();
  }
}

try {
  await fs.copyFile(path.join(examples, "sales-dashboard.html"), source);
  command("inject-web-annotations.mjs", [source, path.join(examples, "sales-dashboard-annotations.json")]);
  workbench("save", "--title", title, "--demo", source, "--canvas", path.join(examples, "sales-dashboard-canvas.json"));
  const server = spawn(process.execPath, [path.join(scripts, "version-workbench.mjs"), "serve", ...versionArgs], {
    stdio: ["ignore", "ignore", "inherit"]
  });
  const exited = once(server, "exit");
  try {
    const url = await waitForServer(server);
    const browser = await chromium.launch({ executablePath: process.env.PROTO_TEST_BROWSER || undefined });
    try {
      const boards = await verifyEdits(browser, url);
      await verifyOffline(browser, boards);
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
    await exited;
  }
  console.log("画布拖动、批注编辑、草稿发布与离线联动检查通过。");
} finally {
  await fs.rm(scratch, { recursive: true, force: true });
}
