# HTML原型标注工作台

为现有 Web 或移动端 HTML 原型添加业务标注和原型说明，并把交互演示、流程画布和历史版本放在同一个评审入口。

## 核心价值

- **操作时就能看到业务规则**。把指标口径、权限、校验和状态条件绑定到具体控件。评审者可以一边操作原型，一边核对规则。
- **从一条批注直达现场**。三栏审阅可以浏览全部页面的标注，点击后进入相应页面或打开抽屉、弹窗。画布用截图、导线和批注展示操作前后的变化。
- **同一条批注可以在演示和画布中维护**。演示页面和画板用稳定的作用域关联，改标题后仍能同步。每次正式保存都有版本号和最近编辑时间。
- **评审人员双击即可打开**。版本汇总、演示和画布分别是自包含 HTML，放在同一目录即可在断网时打开和切换。

## 功能展示

以下截图均来自使用虚构数据的「销售数据看板」样例。

### 三栏审阅

左侧看原型说明，中间操作销售看板，右侧核对统计周期、销售额和区域贡献。中间可按比例缩放，放大后可横向和纵向滚动。

![销售数据看板的三栏审阅，左侧是评审范围，中间是销售指标与趋势图，右侧是业务标注](./docs/images/sales-review.webp)

### 定位客户详情

切到「全部页面」，点击「累计成交额只统计当前客户」，演示会进入「我的客户」并打开详情抽屉。回到「当前页面」可以专注查看抽屉里的规则。

![点击客户累计成交额的批注后，客户详情抽屉在演示中打开](./docs/images/sales-customer-annotation.webp)

### 原型画布

销售看板和我的客户分行呈现。从客户列表的「查看」入口向右连到详情抽屉，相关标注在各自画板旁。

![原型画布上的销售看板、客户列表、详情抽屉及其导线和标注](./docs/images/sales-canvas.webp)

### 本地编辑

进入编辑模式后，可以在三栏工作台修改原型说明、标注正文和定位。画布编辑支持调整画板与导线，也可新增、删除批注。

![本地编辑工作台中打开客户累计成交额标注的富文本编辑窗口](./docs/images/sales-edit.webp)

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
| 检查标注 | `检查 prototype.html 的标注内容、作用域和定位` |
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

## 开发验证

```bash
node prototype-annotation-workbench/scripts/test-skill.mjs
```

## 开源许可

本工作台基于 [Prototype Annotation](https://github.com/lin96008-maxlin/prototype-annotation) 改造，保留上游 [MIT 许可证](./LICENSE)。Marked 和 Mermaid 的许可见 [第三方声明](./THIRD_PARTY_NOTICES.md)。
