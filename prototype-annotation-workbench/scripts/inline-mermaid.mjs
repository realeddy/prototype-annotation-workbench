import fs from "node:fs";
import { join } from "node:path";

export function inlineMermaid(directory, id) {
  const compressed = fs.readFileSync(join(directory, "mermaid.min.js.gz")).toString("base64");
  return `<script id="${id}" type="application/octet-stream">${compressed}</script>
<script>
window.__loadPrototypeMermaid = (() => {
  let loading;
  return () => window.mermaid ? Promise.resolve(window.mermaid) : (loading ??= (async () => {
    const bytes = Uint8Array.from(atob(document.getElementById("${id}").textContent.trim()), value => value.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const source = await new Response(stream).text();
    const script = document.createElement("script");
    script.textContent = source;
    document.head.append(script);
    script.remove();
    if (!window.mermaid) throw new Error("Mermaid failed to load");
    window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
    return window.mermaid;
  })());
})();
</script>`;
}
