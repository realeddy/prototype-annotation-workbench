const versionGrid = document.getElementById("version-grid");
const versionEmpty = document.getElementById("version-empty");
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
});

function renderVersions() {
  const versions = [...workbench.versions].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  versionEmpty.hidden = versions.length > 0;
  versionGrid.replaceChildren();
  for (const version of versions) {
    const tile = element("li", "version-tile");
    const link = element("a", "version-open");
    link.href = version.demo;
    link.target = "_blank";
    link.rel = "noopener";
    link.innerHTML = '<svg class="version-file" aria-hidden="true" viewBox="0 0 40 48" fill="none"><path d="M7 2h16l10 10v30a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" stroke="currentColor" stroke-width="1.5"/><path d="M23 2v9a2 2 0 0 0 2 2h8M10 23h16m-16 6h16m-16 6h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    const title = element("h2", "", version.title);
    const meta = element("div", "version-meta");
    const number = element("span", "version-number", version.version);
    const date = new Date(version.updatedAt);
    const time = element("time", "", Number.isNaN(date.getTime()) ? version.updatedAt : dateFormat.format(date));
    time.dateTime = version.updatedAt;
    time.title = "最近编辑时间";
    meta.append(number, time);
    link.append(title, meta);
    tile.append(link);
    if (edit) tile.append(versionCommands(version));
    versionGrid.append(tile);
  }
  document.documentElement.dataset.workbenchStatus = "ready";
}

function versionCommands(version) {
  const commands = element("div", "version-commands");
  commands.append(
    button("复制为新版本", () => {
      openForm("新增版本", [
        { name: "version", label: "版本号", maxLength: 64 },
        { name: "title", label: "版本标题", maxLength: 120, value: version.title }
      ], fields => updateVersions("copy", { source: version.version, ...fields }), "新增");
    }),
    button("改名", () => {
      openForm("修改版本标题", [
        { name: "title", label: "版本标题", maxLength: 120, value: version.title }
      ], fields => updateVersions("rename", { version: version.version, ...fields }));
    }),
    button("删除", () => {
      openForm("删除 " + version.version + "？", [], () => updateVersions("delete", { version: version.version }), "删除");
    }, "danger")
  );
  return commands;
}

async function updateVersions(action, data) {
  const result = await saveChanges(action, data);
  if (!Array.isArray(result.versions)) {
    location.reload();
    return;
  }
  workbench.versions = result.versions;
  renderVersions();
  announce("版本已更新");
}

renderVersions();
