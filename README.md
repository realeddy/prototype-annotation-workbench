# HTML原型标注工作台

在现有 Web 或移动端 HTML 原型中补充业务标注和原型说明。评审时可以边操作边看浮动标注，也可以在三栏审阅中查看全部标注，点击后打开对应页面或弹层。

- **交互演示**保留业务操作，支持三栏缩放、横向与纵向滚动，以及当前页面与全部页面标注切换。
- **版本汇总**展示版本号、标题和最近编辑时间。每版可以先保存演示，再独立生成画布。
- **原型画布**按交互路径排布 WebP 画板、导线和标注。演示和画布使用稳定的作用域标识同步批注，手动上传的独立画板也可批注。
- **本地编辑**通过 localhost 打开版本、演示和画布编辑入口。汇总、演示和画布各自是可离线打开的 HTML，分享时将三份文件放在同一目录。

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
