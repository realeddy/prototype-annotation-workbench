const canvasContentTags = new Set(
  "p div br b strong i em a font s strike del u table thead tbody tfoot tr td th ul ol li blockquote code pre h1 h2 h3 h4 h5 h6 hr".split(" ")
);

function cleanCanvasContent(html) {
  const source = document.createElement("template");
  source.innerHTML = html || "";
  const fragment = document.createDocumentFragment();
  function copy(item, parent) {
    if (item.nodeType === Node.TEXT_NODE) {
      parent.append(document.createTextNode(item.data));
      return;
    }
    if (item.nodeType !== Node.ELEMENT_NODE || item.matches("script,style,template,iframe,object,embed,svg,math,noscript")) return;
    const tag = item.localName;
    const next = canvasContentTags.has(tag) ? element(tag) : parent;
    if (next !== parent) {
      if (tag === "a") {
        try {
          const url = new URL(item.getAttribute("href"));
          if (["http:", "https:"].includes(url.protocol)) next.setAttribute("href", url.href);
        } catch {}
        next.target = "_blank";
        next.rel = "noopener noreferrer";
      }
      if (tag === "font") {
        const color = item.getAttribute("color");
        const size = item.getAttribute("size");
        if (/^#[0-9a-f]{6}$/i.test(color)) next.setAttribute("color", color);
        if (/^[1-7]$/.test(size)) next.setAttribute("size", size);
      }
      parent.append(next);
    }
    for (const child of item.childNodes) copy(child, next);
  }
  for (const item of source.content.childNodes) copy(item, fragment);
  return fragment;
}

let canvasMarkdown;
function getCanvasMarkdown() {
  canvasMarkdown ??= new Promise(resolve => {
    const script = element("script");
    script.src = edit.api.replace("/api/", "/edit/") + "/canvas-marked.js";
    script.onload = () => resolve(window.marked);
    script.onerror = () => resolve(null);
    document.head.append(script);
  });
  return canvasMarkdown;
}

async function makeCanvasCommentField(note) {
  const wrapper = element("section", "canvas-comment-field");
  const toolbar = element("div", "canvas-comment-toolbar");
  toolbar.setAttribute("role", "group");
  toolbar.setAttribute("aria-label", "批注正文格式");
  const area = element("div", "canvas-comment-editor");
  area.contentEditable = "true";
  area.setAttribute("role", "textbox");
  area.setAttribute("aria-multiline", "true");
  area.setAttribute("aria-label", "正文");
  if (note?.format === "html") area.append(cleanCanvasContent(note.body));
  else if (note?.body) {
    const markdown = await getCanvasMarkdown();
    if (markdown) area.append(cleanCanvasContent(markdown.parse(note.body, { breaks: true })));
    else area.innerText = note.body;
  }
  let range;
  let dirty = false;
  const remember = () => {
    const selection = getSelection();
    if (selection.rangeCount && area.contains(selection.anchorNode) && area.contains(selection.focusNode)) {
      range = selection.getRangeAt(0).cloneRange();
    }
  };
  const restore = () => {
    area.focus();
    const selection = getSelection();
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(area);
      range.collapse(false);
    }
    selection.removeAllRanges();
    selection.addRange(range);
  };
  const command = (name, value) => {
    restore();
    document.execCommand(name, false, value);
    dirty = true;
    remember();
  };
  const tool = (name, title, action) => {
    const control = button(name, action);
    control.title = title;
    control.setAttribute("aria-label", title);
    control.addEventListener("mousedown", event => event.preventDefault());
    toolbar.append(control);
    return control;
  };
  for (const [label, title, name] of [
    ["B", "加粗", "bold"], ["U", "下划线", "underline"], ["S", "删除线", "strikeThrough"],
    ["↵", "换行", "insertLineBreak"]
  ]) {
    tool(label, title, () => command(name)).dataset.format = name;
  }
  const color = element("input");
  color.type = "color";
  color.value = "#215aa5";
  color.title = "字体颜色";
  color.setAttribute("aria-label", "字体颜色");
  color.addEventListener("change", () => command("foreColor", color.value));
  toolbar.append(color);
  const size = element("select");
  size.title = "字号";
  size.setAttribute("aria-label", "字号");
  size.append(new Option("字号", ""), ...[10, 13, 16, 18, 24, 32, 48].map((px, index) => new Option(px + " px", index + 1)));
  size.addEventListener("change", () => {
    if (size.value) command("fontSize", size.value);
    size.value = "";
  });
  toolbar.append(size);
  tool("链接", "插入链接", () => {
    let insert;
    const label = range?.toString() || "";
    openForm("插入链接", [
      { name: "url", label: "网址", type: "url", maxLength: 1800 },
      { name: "label", label: "显示文字", value: label, required: false, maxLength: 300 }
    ], fields => {
      const url = new URL(fields.url);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("请输入 HTTP 或 HTTPS 网址");
      const link = element("a", "", fields.label.trim() || url.href);
      link.setAttribute("href", url.href);
      insert = () => command("insertHTML", link.outerHTML);
    }, "插入").addEventListener("close", () => insert ? insert() : restore(), { once: true });
  });
  tool("表格", "插入表格", () => {
    let insert;
    openForm("插入表格", [
      { name: "rows", label: "行数", value: "3", pattern: "[1-8]" },
      { name: "columns", label: "列数", value: "2", pattern: "[1-6]" }
    ], ({ rows, columns }) => {
      const table = element("table");
      for (let row = 0; row < Number(rows); row += 1) {
        const line = table.insertRow();
        for (let column = 0; column < Number(columns); column += 1) {
          line.insertCell().append(element("br"));
        }
      }
      insert = () => command("insertHTML", table.outerHTML + "<p><br></p>");
    }, "插入").addEventListener("close", () => insert ? insert() : restore(), { once: true });
  });
  area.addEventListener("input", () => { dirty = true; remember(); });
  area.addEventListener("keyup", remember);
  area.addEventListener("pointerup", remember);
  area.addEventListener("focusout", remember);
  area.addEventListener("paste", event => {
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
  });
  area.addEventListener("drop", event => event.preventDefault());
  wrapper.append(element("div", "canvas-comment-label", "正文"), toolbar, area);
  return form => {
    form.addEventListener("formdata", event => {
      const output = element("div");
      output.append(cleanCanvasContent(area.innerHTML));
      const hasContent = output.textContent.trim() || output.querySelector("table");
      event.formData.set("body", note && !dirty ? note.body : hasContent ? output.innerHTML : "");
      event.formData.set("format", note && !dirty ? note.format || "markdown" : "html");
    });
    return wrapper;
  };
}

