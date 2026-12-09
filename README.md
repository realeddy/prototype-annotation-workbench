# HTML原型标注工作台

为现有 Web 或移动端 HTML 原型添加业务标注和原型说明，并把交互演示、流程画布和历史版本放在同一个评审入口。

## 核心价值

- **给 AI 生成的页面自动加标注**。把 AI 生成的 HTML 原型交给工作台，AI 会结合页面和需求生成业务标注。Web 原型可手动切换浮动标注和三栏审阅，移动端原型随视口自动切换。
- **在画布上看清操作路径**。把页面、弹窗和抽屉排在同一张画布上，用连线标出从哪个按钮进入下一步，旁边附上对应标注。
- **把每次迭代的版本存起来**。从版本汇总查看版本号、标题和更新时间，随时打开旧版追溯改动。

## 功能展示

### 查看标注

AI 可以为原型自动生成业务标注。进入编辑模式后，也可以手动新增或修改标注。开启浮动标注后，点击页面上的圆点可以查看对应说明，点击标注列表中的条目可以自动定位到目标页面、弹层或控件。

![浮动标注模式下，点击原型页面上的编号查看业务说明](./docs/images/sales-floating.webp)

### 三栏审阅

Web 原型和在电脑上打开的移动端原型都可以在右侧切换「当前页面」和「全部页面」标注。左侧看整体原型说明，中间操作原型，点击右侧标注可定位到对应页面或弹层。

![三栏审阅中的原型说明、可操作的原型和标注列表](./docs/images/sales-review.webp)

### 原型画布

页面、弹窗和抽屉各是一张画板，连线从实际操作入口指向下一步。研发沿线就能看清点哪个按钮、会打开什么，以及每一步适用的业务规则。

![原型画布中的页面和抽屉、操作连线及对应标注卡片](./docs/images/sales-canvas.webp)

### 版本管理

每次迭代可以保存为一个版本，在同一页查看版本号、标题和最近编辑时间。点击版本即可回看当时的演示和已生成的画布，方便追溯改动。

![版本汇总页列出多个迭代版本，每个版本显示编号、标题和更新时间](./docs/images/sales-versions.webp)

## 工作方式

1. **添加标注**。提供已有的 HTML 原型和业务材料，工作台把规则与页面、抽屉或弹窗绑定，并将展示资源嵌入 HTML。
2. **保存版本**。明确发出「保存版本」指令后，生成版本汇总和交互演示。新版本提供版本号和标题。
3. **生成画布**。演示定稿后，可单独发出「生成画布」指令，采集页面及弹层为 WebP 画板，并关联对应批注。
4. **编辑并发布**。发出「进入编辑模式」打开 localhost 工作台。编辑完成后发出「保存标注」，将改动应用到版本。分享时将该版演示、画布与版本汇总放在同一目录。

## 安装

运行脚本需要 Node.js 18 或更新版本。在 Codex 中安装时，可以把当前 GitHub 仓库链接和以下指令一起发给 Codex。

```text
从 https://github.com/realeddy/prototype-annotation-workbench 安装 prototype-annotation-workbench 目录中的 Skill。
```

也可以克隆仓库，在仓库根目录运行以下命令。安装后在 Codex 中通过 `$prototype-annotation-workbench` 调用。

PowerShell

```powershell
New-Item -ItemType Directory -Force "$HOME\.codex\skills" | Out-Null
Copy-Item -Recurse ./prototype-annotation-workbench "$HOME\.codex\skills\"
```

macOS / Linux

```bash
mkdir -p ~/.codex/skills
cp -R ./prototype-annotation-workbench ~/.codex/skills/
```

## 在 Codex 中使用

将目标 HTML 路径和已有需求说明发给 Codex。标注内容以已确认的业务规则为依据。

| 场景 | 示例指令 |
| --- | --- |
| 添加标注 | `使用 $prototype-annotation-workbench，为 prototype.html 添加业务标注和原型说明` |
| 保存版本 | `保存版本 v0.1.0，标题为订单评审` |
| 生成画布 | `为 v0.1.0 生成画布` |
| 开始编辑 | `进入编辑模式` |
| 应用并退出 | `保存标注，退出编辑模式` |

版本管理、画布截图和覆盖规则见 [版本工作台指南](./prototype-annotation-workbench/references/version-workbench-guide.md)。

## 复现离线样例

样例是使用虚构数据的「销售数据看板」。左侧切换「销售看板」和「我的客户」。销售看板可以切换统计周期，我的客户支持搜索、按状态筛选和查看客户详情。在仓库根目录运行以下命令，适用于 PowerShell、macOS 和 Linux。

```bash
node -e "require('node:fs').copyFileSync('docs/examples/sales-dashboard.html', 'sales-demo.html')"
node prototype-annotation-workbench/scripts/inject-web-annotations.mjs sales-demo.html docs/examples/sales-dashboard-annotations.json
node prototype-annotation-workbench/scripts/version-workbench.mjs save ./sales-review --version v0.1.0 --title "销售数据看板" --demo sales-demo.html
node prototype-annotation-workbench/scripts/version-workbench.mjs generate-canvas ./sales-review --version v0.1.0 --canvas docs/examples/sales-dashboard-canvas.json
```

打开 `sales-review/index.html`。在演示中打开标注菜单，进入「三栏审阅 → 全部页面」，点击「累计成交额只统计当前客户」，可跳转到「我的客户」并打开客户详情。画布展示看板、客户列表和详情抽屉。体验本地编辑时，运行以下命令并打开输出的编辑地址。

```bash
node prototype-annotation-workbench/scripts/version-workbench.mjs serve ./sales-review --version v0.1.0
```

## 更新记录

### 2026-12-09 · 画布编辑

- 单选画板后，拖右下角手柄等比调尺寸。抽屉和弹窗按相对尺寸显示，最大尺寸受页面画板限制。
- 双击批注可修改标题和富文本正文。拖右下角手柄可调宽，周围卡片保持原位。
- 按住 `Ctrl` 单击可混选画板和批注，随后可以一起移动或删除。`Ctrl + Z` 撤销本次会话的修改。右下角「快捷键」可查看操作。
- 画布编辑自动保存草稿。回到 Codex 发出「保存画布」后写入正式版本，关联批注随版本更新。

### 2026-12-09 · 旧版 Web 原型兼容

- 保存 Web 版本时一起更新审阅界面、样式和脚本，保留原有标注。后续生成画布或改版本标题时，沿用该版本已保存的审阅组件。
- 旧版原型将作用域标在页标题上时，可在该页业务容器内定位表格、工具栏等标注目标。弹窗和抽屉内的标注仍在各自容器中定位。
- GitHub Actions 增加旧版 HTML 离线回归，检查滚轮缩放、全部页面标注、跨页与嵌套弹窗定位，以及附加画布和改名后的组件保留。

### 2026-12-08 · 画布编辑与审阅快捷键

- **批注卡片叠放**。手动拖动时，卡片可以盖在画板或其他卡片上，松手后保留落点。草稿重新打开和导出离线 HTML 后也会保留叠放位置。显示层级从底到顶为画板、批注卡片、导线。
- **选中与删除**。单击画板图片、标题或批注卡片，松手后仍保持选中，顶部的删除按钮可以直接点击。拖动批注时，卡片会持续跟随鼠标。
- **缩放与平移**。原型画布支持 `Ctrl + 滚轮`，以鼠标位置为中心缩放。Web 演示的标注编辑和三栏审阅也支持这个快捷键，并可按住 `空格 + 鼠标左键` 拖动中间预览区，上下左右平移。

已有版本可重新保存，更新离线 HTML 内嵌的工作台代码。

## 开发验证

```bash
node prototype-annotation-workbench/scripts/test-skill.mjs
```

## 开源许可

本工作台基于 [Prototype Annotation](https://github.com/lin96008-maxlin/prototype-annotation) 改造，保留上游 [MIT 许可证](./LICENSE)。Marked 和 Mermaid 的许可见 [第三方声明](./THIRD_PARTY_NOTICES.md)。
