import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { chromium } = await import(process.env.PROTO_TEST_PLAYWRIGHT || "playwright");
const skill = fileURLToPath(new URL("../", import.meta.url));
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "prototype-legacy-version-"));
const legacy = path.join(scratch, "legacy.html");
const output = path.join(scratch, "versions");
const version = "v1";
const demo = path.join(output, `${version}-demo.html`);
const annotationBlock = /<script id="prototypeAnnotationData" type="application\/json">([\s\S]*?)<\/script>/;
const frameworkVersion = /<!-- PROTO_WEB_FRAMEWORK_VERSION: \d+ -->/;
const savedBundleMarker = "<!-- saved review bundle -->";

function run(script, args) {
  return spawnSync(process.execPath, [path.join(skill, "scripts", script), ...args], {
    encoding: "utf8",
    timeout: 15000
  });
}

function command(script, args) {
  const result = run(script, args);
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

async function makeLegacyHtml() {
  await fs.copyFile(path.join(skill, "tests/web-annotation-fixture.html"), legacy);
  command("inject-web-annotations.mjs", [legacy]);
  const html = await fs.readFile(legacy, "utf8");
  const oldHtml = html
    .replace(/<div class="protoWeb-review-zoom-group"[\s\S]*?<\/div>/, "")
    .replace(/<div class="protoWeb-review-range"[\s\S]*?<\/div>/, "")
    .replace(/(<style id="protoWebWebAnnotationStyles">)/, "$1\n.legacy-annotation-style { color: red; }")
    .replace(/(<script id="protoWebWebAnnotationRuntime">)[\s\S]*?(<\/script>)/, '$1\nwindow.legacyAnnotationRuntime = true;\n$2')
    .replace(annotationBlock, (match, content) => {
      const data = JSON.parse(content);
      data.annotations[0] = {
        ...data.annotations[0],
        target: "#page-title",
        title: "页面标题",
        content: "这里显示页面标题。"
      };
      return match.replace(content, () => `\n${JSON.stringify(data, null, 2)}\n  `);
    })
    .replace(' data-proto-scope="page:one" data-proto-layer="0">', '><h2 data-proto-scope="page:one" data-proto-layer="0">旧版标题</h2>')
    .replace(' data-proto-scope="page:three" data-proto-layer="0" hidden>', ' hidden>')
    .replace('data-page="three"', 'data-page="three" role="tab" aria-controls="pageThree" data-proto-scope="page:three"')
    .replace("[data-proto-scope^='page:']", ".page[id]")
    .replace('id="oneFilter"', 'id="page-title"');
  assert.doesNotMatch(oldHtml, /id="protoWebReview(?:Zoom|Range)"/);
  assert.match(oldHtml, /legacy-annotation-style/);
  assert.match(oldHtml, /legacyAnnotationRuntime/);
  await fs.writeFile(legacy, oldHtml);
  const strict = run("inject-web-annotations.mjs", [legacy]);
  assert.notEqual(strict.status, 0);
  assert.match(strict.stderr, /LOW_VALUE/);
  assert.equal(await fs.readFile(legacy, "utf8"), oldHtml);
  return oldHtml;
}

async function verifyOffline(browser, title, hasCanvas) {
  const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(pathToFileURL(demo).href);
    assert.equal(await page.title(), `${title} · 演示`);
    assert.equal(await page.getByRole("link", { name: "画布", exact: true }).count(), Number(hasCanvas));
    await page.locator("#protoWebLauncher").click();
    await page.locator("#protoWebOpenReview").click();
    const zoom = page.locator("#protoWebReviewZoom");
    await zoom.selectOption("100");
    await page.locator("#protoWebReviewCanvas").hover();
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(() => Number(document.querySelector("#protoWebReviewZoom").value) > 100);
    await page.keyboard.up("Control");
    await zoom.selectOption("fit");
    const range = page.locator("#protoWebReviewRange");
    await range.getByRole("button", { name: "全部页面" }).click();
    const cards = page.locator("#protoWebReviewNoteList [data-note-id]");
    await cards.nth(6).waitFor();
    assert.equal(await cards.count(), 7);
    await cards.filter({ hasText: "详细设置继承团队范围" }).click();
    await page.locator("#innerTarget.protoWeb-review-target-highlight").waitFor();
    await cards.filter({ hasText: "页面标题" }).click();
    await page.locator("#page-title.protoWeb-review-target-highlight").waitFor();
    await cards.filter({ hasText: "页面三分类树" }).click();
    await page.locator("#threeTree.protoWeb-review-target-highlight").waitFor();
    if (hasCanvas) {
      await page.getByRole("link", { name: "画布", exact: true }).click();
      assert.equal(await page.title(), `${title} · 画布`);
      await page.locator(".canvas-board img").first().waitFor();
      const images = await page.locator(".canvas-board img").evaluateAll(async elements =>
        Promise.all(elements.map(async image => {
          await image.decode();
          return image.naturalWidth;
        })));
      assert.equal(images.length, 3);
      assert.ok(images.every(width => width > 0));
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function renameVersion(browser) {
  const server = spawn(process.execPath, [path.join(skill, "scripts/version-workbench.mjs"), "serve", output, "--version", version]);
  const exited = once(server, "exit");
  try {
    const stateFile = path.join(output, ".version-workbench-server.json");
    const deadline = Date.now() + 5000;
    let state;
    while (!state && Date.now() < deadline && server.exitCode === null) {
      state = await fs.readFile(stateFile, "utf8").then(JSON.parse).catch(() => null);
      if (!state) await new Promise(resolve => setTimeout(resolve, 40));
    }
    assert.ok(state, "编辑服务未就绪");
    const page = await browser.newPage();
    try {
      await page.goto(`${state.origin}/edit/${state.token}/index`);
      await page.getByRole("button", { name: "改名", exact: true }).click();
      await page.getByRole("textbox", { name: "版本标题" }).fill("更新后的版本");
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.getByRole("heading", { name: "更新后的版本" }).waitFor();
    } finally {
      await page.close();
    }
  } finally {
    server.kill();
    await exited;
  }
}

try {
  const original = await makeLegacyHtml();
  const rawAnnotation = original.match(annotationBlock)[0];
  const result = command("version-workbench.mjs", ["save", output, "--version", version, "--title", "旧原型", "--demo", legacy]);
  assert.ok(!result.canvas);
  assert.equal(await fs.readFile(legacy, "utf8"), original);
  const saved = await fs.readFile(demo, "utf8");
  assert.equal(saved.match(annotationBlock)[0], rawAnnotation);
  assert.match(saved, frameworkVersion);
  assert.doesNotMatch(saved, /legacy-annotation-style/);
  assert.doesNotMatch(saved, /legacyAnnotationRuntime/);
  const browser = await chromium.launch({ executablePath: process.env.PROTO_TEST_BROWSER || undefined });
  try {
    await verifyOffline(browser, "旧原型", false);
    await fs.writeFile(demo, saved.replace(frameworkVersion, versionMark => versionMark + "\n" + savedBundleMarker));
    command("version-workbench.mjs", [
      "generate-canvas", output, "--version", version, "--canvas",
      path.join(skill, "../docs/examples/sales-dashboard-canvas.json")
    ]);
    assert.ok((await fs.readFile(demo, "utf8")).includes(savedBundleMarker), "生成画布应沿用已保存的审阅组件");
    const canvas = path.join(output, `${version}-canvas.html`);
    const canvasData = /<script type="application\/json" id="versionWorkbenchData">([\s\S]*?)<\/script>/;
    const before = JSON.parse((await fs.readFile(canvas, "utf8")).match(canvasData)[1]);
    await renameVersion(browser);
    const renamed = await fs.readFile(demo, "utf8");
    assert.equal(renamed.match(annotationBlock)[0], rawAnnotation);
    assert.ok(renamed.includes(savedBundleMarker), "改名应沿用已保存的审阅组件");
    const after = JSON.parse((await fs.readFile(canvas, "utf8")).match(canvasData)[1]);
    assert.deepEqual(after.boards, before.boards);
    assert.deepEqual(after.links, before.links);
    await verifyOffline(browser, "更新后的版本", true);
  } finally {
    await browser.close();
  }
  console.log("旧版 HTML 保存、离线定位及画布保留检查通过。");
} finally {
  await fs.rm(scratch, { recursive: true, force: true });
}
