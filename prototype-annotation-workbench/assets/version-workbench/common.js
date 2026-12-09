const workbench = JSON.parse(document.getElementById("versionWorkbenchData").textContent);
const edit = JSON.parse(document.getElementById("versionWorkbenchConfig").textContent);
const status = document.getElementById("workbench-status");
let statusTimer;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text, action, className) {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function announce(message, error = false) {
  clearTimeout(statusTimer);
  status.textContent = message;
  status.dataset.error = String(error);
  status.hidden = false;
  statusTimer = setTimeout(() => { status.hidden = true; }, error ? 6500 : 2400);
}

async function saveChanges(action, data) {
  const response = await fetch(edit.api, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data })
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("编辑服务返回了无效结果");
  }
  if (!response.ok || result.ok === false) {
    throw new Error(result.error || "保存失败");
  }
  return result;
}

function openForm(title, fields, submit, submitLabel = "保存") {
  const dialog = element("dialog", "workbench-dialog");
  const form = element("form");
  const heading = element("h2", "", title);
  heading.id = "workbench-dialog-" + crypto.randomUUID();
  dialog.setAttribute("aria-labelledby", heading.id);
  form.append(heading);
  for (const field of fields) {
    if (field.create) {
      form.append(field.create(form));
      continue;
    }
    const label = element("label", "", field.label);
    const input = field.options ? element("select") : element("input");
    input.name = field.name;
    input.required = field.required !== false;
    if (field.options) {
      input.append(new Option("请选择", ""));
      for (const item of field.options) input.append(new Option(item.label, item.value));
    } else {
      input.type = field.type || "text";
      if (field.maxLength) input.maxLength = field.maxLength;
      if (field.pattern) input.pattern = field.pattern;
    }
    input.value = field.value || "";
    label.append(input);
    form.append(label);
  }
  const error = element("p", "dialog-error");
  error.setAttribute("role", "alert");
  const footer = element("footer");
  const cancel = button("取消", () => dialog.close());
  const confirm = element("button", "primary", submitLabel);
  confirm.type = "submit";
  footer.append(cancel, confirm);
  form.append(error, footer);
  dialog.append(form);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.addEventListener("cancel", event => {
    if (confirm.disabled) event.preventDefault();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    confirm.disabled = true;
    cancel.disabled = true;
    error.textContent = "";
    try {
      const fields = Object.fromEntries(new FormData(form));
      await submit(fields);
      dialog.close();
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      confirm.disabled = false;
      cancel.disabled = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
