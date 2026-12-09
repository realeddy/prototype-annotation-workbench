import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { inlineMermaid } from "./inline-mermaid.mjs";

const assetDir = fileURLToPath(new URL("../assets/web-annotation/", import.meta.url));
export const CSS_START = "<!-- PROTO_WEB_WEB_ANNOTATION_CSS_START -->";
const CSS_END = "<!-- PROTO_WEB_WEB_ANNOTATION_CSS_END -->";
export const UI_START = "<!-- PROTO_WEB_WEB_ANNOTATION_UI_START -->";
export const UI_END = "<!-- PROTO_WEB_WEB_ANNOTATION_UI_END -->";
const RUNTIME_START = "<!-- PROTO_WEB_WEB_ANNOTATION_RUNTIME_START -->";
const RUNTIME_END = "<!-- PROTO_WEB_WEB_ANNOTATION_RUNTIME_END -->";
const frameworkVersion = 1;

export function webHostHtml(html) {
  return [[CSS_START, CSS_END], [UI_START, UI_END], [RUNTIME_START, RUNTIME_END]]
    .reduce((source, [start, end]) => {
      const first = source.indexOf(start);
      const last = source.indexOf(end);
      return first >= 0 && last >= first ? source.slice(0, first) + source.slice(last + end.length) : source;
    }, html);
}

function replaceBlock(html, start, end, block, insertBefore) {
  const first = html.indexOf(start);
  const last = html.indexOf(end);
  if (first >= 0 || last >= 0) {
    if (first < 0 || last < first || html.indexOf(start, first + start.length) >= 0 || html.indexOf(end, last + end.length) >= 0) {
      throw new Error(`Web 标注框架区块标记不完整或重复：${start}`);
    }
    return html.slice(0, first) + block + html.slice(last + end.length);
  }
  const anchor = html.toLowerCase().lastIndexOf(insertBefore);
  if (anchor < 0) throw new Error(`HTML 缺少 ${insertBefore}`);
  return html.slice(0, anchor) + block + "\n" + html.slice(anchor);
}

const readAsset = name => fs.readFileSync(join(assetDir, name), "utf8").trim();
const escapeScriptEnd = source => source.replace(/<\/script/gi, "<\\/script");

function licenseComment(name, source) {
  return `<!-- PROTOTYPE_ANNOTATION_THIRD_PARTY_LICENSE: ${name}\n${source.replace(/--/g, "—")}\n-->`;
}

export function refreshWebAnnotationFramework(source) {
  if (/\bid=["']prototypeAnnotationRoot["']/i.test(webHostHtml(source))) {
    throw new Error("目标 HTML 含有未受管理的标注组件，请在副本上运行 Web 注入器的 --migrate-legacy 后再保存版本");
  }
  const css = readAsset("web-annotation.css");
  const shell = readAsset("web-annotation-shell.html");
  const runtime = escapeScriptEnd(readAsset("web-annotation-runtime.js"));
  const marked = escapeScriptEnd(readAsset("marked.umd.js").replace(/^\/\/# sourceMappingURL=.*$/gm, ""));
  const licenses = [
    licenseComment("Marked", readAsset("marked-LICENSE")),
    licenseComment("Mermaid", readAsset("mermaid-LICENSE"))
  ].join("\n");
  const cssBlock = `${CSS_START}\n<style id="protoWebWebAnnotationStyles">\n${css}\n</style>\n${CSS_END}`;
  const uiBlock = `${UI_START}\n<!-- PROTO_WEB_FRAMEWORK_VERSION: ${frameworkVersion} -->\n${shell}\n${UI_END}`;
  const runtimeBlock = `${RUNTIME_START}
${licenses}
<script id="protoWebMarkedVendor">${marked}</script>
${inlineMermaid(assetDir, "protoWebMermaidVendor")}
<script id="protoWebWebAnnotationRuntime">
${runtime}
</script>
${RUNTIME_END}`;
  let html = replaceBlock(source, CSS_START, CSS_END, cssBlock, "</head>");
  html = replaceBlock(html, UI_START, UI_END, uiBlock, "</body>");
  return replaceBlock(html, RUNTIME_START, RUNTIME_END, runtimeBlock, "</body>");
}
