# herdr-app-mods

[English](README.md) | **简体中文**

给 [Herdr](https://herdr.dev) 桌面 app 做的一套定制：侧栏按会话标题、按机器显示每个 Agent 在干什么，各处的状态图标保持一致。

适用于后端是 herdr-core 的 GUI 版，不适用于 herdr TUI。这不是 Herdr 官方项目。

![装上这些 mod 后的 Herdr 窗口：侧栏里有空间、机器标签、置顶的 Agent 和 Agents 列表，顶部标签栏带状态图标](docs/screenshots/overview.png)

## 有什么

- **Agents 列表显示会话标题**，不再显示文件夹名，可以按空间分组，也可以按优先级排。
- **一排机器标签**，Spaces 和 Agents 两个列表共用，每台机器显示需要你、已完成、运行中的 Agent 数量。
- **每个空间后面显示 Agent 数量**：每种 Agent 一个图标加数量（Claude Code 2 个、Codex 1 个），颜色取其中最紧急的状态。
- **状态图标各处一致**：侧栏、标签栏、窗格标题、搜索框。
- **字符转圈**（`⣾⣽⣻⢿⡿⣟⣯⣷`），代替旋转的圆环。
- **搜索框能按 Agent 标题搜**，没命名的标签页也找得到。
- **Ghostty 配色、字体和我的快捷键**，都可以不装。

## 安装

```sh
git clone https://github.com/kingcanfish/herdr-app-mods.git
cd herdr-app-mods
./install.sh                # mod、布局、主题、快捷键和外观设置
./install.sh --no-settings  # 同上，但不改 settings.json
```

- 安装到 `~/.config/herdr-app`，设了 `$HERDR_APP_HOME` 就装到那里。安装前请先打开一次 Herdr，确保这个文件夹已经存在。
- 被覆盖的文件会先备份到这个文件夹的 `backups/herdr-app-mods-<时间>/` 里。
- 安装完会自动切换到 `my-main` 布局。想换回官方布局，在命令面板的 Switch layout 里选 `main`。
- 布局文件里写了 `"theme": "ghostty"`，会盖掉之前在 Herdr 主题选择器里选的主题。之后再在那里选别的主题，就以新选的为准。
- 没装 Maple Mono NF CN 的话，Herdr 会改用 JetBrains Mono。

## 侧栏

<img src="docs/screenshots/sidebar.png" alt="侧栏：带 Agent 数量和分支的空间、机器标签、置顶的 Agent、Priority 视图下的 Agents 列表" width="380" align="right">

从上到下：

1. **顶部。** 放大镜打开搜索框，齿轮打开 Settings。侧栏底部去掉了。
2. **Spaces**，只显示选中机器的空间。
3. **机器标签**，两个列表共用。
4. **置顶的 Agent**，不管在哪台机器。
5. **Agents**，只显示选中机器的 Agent。

截图里是 Priority 视图。两个列表的外框跟机器同色：本机蓝色、远程机器紫色、断开时灰色。

<br clear="right">

### Spaces（`spaces-fold`）

- 每个空间名字后面按 Agent 种类显示图标和数量，颜色取其中最紧急的状态。
- 不是 main/master 的分支名和领先/落后提交数，放在名字下面的第二行。
- 只显示选中机器的空间。列表的滚动条只在滚动时出现。
- 关掉一台机器最下面的空间时，回到同一台机器上面那个空间，而不是跳到下一台机器的第一个空间。
- `Cmd+W`、`Cmd+Ctrl+W`（绑到 `tabs-spin.close-pane` / `tabs-spin.close-space`）是先切过去再关，画面不闪。其他关法（终端里 `exit`、右键菜单）是关掉后马上切回来。

### 机器标签

连上本机以外的机器后，机器变成一排标签：Local 在前，远程机器在后。这排标签由 `agents-title` 画，占了原来 Agents 标题的位置。

- 每个标签有机器图标和连接状态圆点，显示这台机器上需要你（`!`）、已完成（`✓`）、运行中（`⣾`）的 Agent 数量。右边放不下时，数量放到名字下面。
- 悬停提示里有机器状态和空间数。
- 点标签只切换显示哪台机器的空间和 Agent，不切换当前空间。
- 当前空间换到另一台机器时，标签自动跟过去。
- `Cmd+Shift+←/→` 切到上一台/下一台机器，并跳到那台机器上次用的空间。
- 标签栏末尾是 `+`（在选中的机器上新建空间）和排序按钮。

### Agents（`agents-title`）

- **显示标题，不显示文件夹。** 每行是 Agent 的会话标题，比如 Claude Code 的终端标题。
- **默认按空间分组。** 空间内先按状态排（需要你 > 已完成 > 运行中 > 空闲），同一状态下最近有变化的排在前面。空间的顺序不变。
- **Priority 视图**（排序按钮里切换）：每行只显示标题，不带空间名，标题不会被截断。
- **置顶的 Agent** 不管在哪台机器，都放在机器标签下方单独的一块里，并标出机器。分组视图下，标题后面还会用暗色加上空间名。
- **Other machines。** 其他机器上需要你或已完成的 Agent 留在列表的「Other machines」里，并标出是哪台机器，不用切过去也能看到动静。点其中一个，两边的机器标签会一起切过去。

## 状态图标各处一致

每种状态有自己的形状，不只靠颜色区分。

![顶部标签栏：已完成的标签是绿色勾，需要你的标签是红色 !，运行中的标签是盲文字符转圈](docs/screenshots/tabs.png)

| 状态 | Agents 列表 | 标签栏 | 窗格标题 | Spaces 图标栏 | 搜索框 |
|---|---|---|---|---|---|
| 需要你 | `Needs you` 标签 / `!` | `!` 标签 | `Needs you` 标签 | `!` | `!` |
| 已完成 | 绿色勾，**标题加粗** | 绿色勾 | 绿色 `Done` 标签 | `✓` | 绿色勾 |
| 运行中 | `⣾` 盲文转圈 | `⣾` 盲文转圈 | `⣾` 盲文转圈 | – | `⣾` 盲文转圈 |
| 空闲 | 暗色空心圈 | – | – | `·` | `○` |

- 看过一个 Agent 之后，Herdr 会把它从已完成变成空闲，所以绿色勾和加粗的标题会自己消失。
- 转圈用的是 8 点盲文，Maple Mono NF CN 16px 加粗。它用 Herdr 原生的 `.frames()`（每帧 90ms），不占定时器。

## 搜索框（`picker-title`）

<img src="docs/screenshots/picker.png" alt="搜索框按 Agent 标题列出标签页，按空间分组，带状态和 Agent 种类" width="620">

没命名的标签页和顶部标签栏一样显示 Agent 标题，不再显示编号，也能按标题搜索。`Cmd+Shift+P`、`Cmd+Shift+W` 或侧栏顶部的放大镜都能打开。

## 快捷键（`keys.example.json`）

这是我的完整快捷键。安装时按键逐条合并进 `keys.json`，这里没列的快捷键保持不变。

| 按键 | 作用 |
|---|---|
| `Cmd+P` | 命令面板 |
| `Cmd+Shift+P`、`Cmd+Shift+W` | 搜索框（`picker-title`） |
| `Cmd+↑/↓` | 上一个 / 下一个空间 |
| `Cmd+←/→` | 上一个 / 下一个标签 |
| `Cmd+Shift+←/→` | 上一台 / 下一台机器（`spaces-fold`） |
| `Cmd+[ / ]` | 左边 / 右边的窗格 |
| `Cmd+Shift+[ / ]` | 上面 / 下面的窗格 |
| `Cmd+W` | 关闭窗格 |
| `Cmd+Ctrl+W` | 关闭空间 |
| `Cmd+R` / `Cmd+Shift+R` | 重命名标签 / 空间 |

Add machine 在命令面板里：`Cmd+P` 搜 "Add machine"。

## 仓库里有什么

| 路径 | 内容 |
|---|---|
| `mods/agents-title/` | Agents 列表的副本，改动见上文。机器标签也由它画。 |
| `mods/spaces-fold/` | Spaces 列表的副本，改动见上文。 |
| `mods/picker-title/` | 搜索框的副本，能按 Agent 标题搜。 |
| `mods/workspace-chrome-title/` | 侧栏顶部的副本。放大镜按钮打开 `picker-title`；Settings 是它旁边的齿轮，带有新版本可更新的小圆点（窄图标栏模式下在 » 上面）。 |
| `mods/tabs-spin/`、`mods/pane-spin/` | 顶部标签栏和窗格标题栏的副本，用同一套状态图标和转圈。 |
| `layouts/my-main.json` | 官方 `main` 布局的副本，使用上面这些 mod 和 `ghostty` 主题。 |
| `themes/ghostty.json` | Ghostty 默认配色（背景 `#282c34` 和 16 个 ANSI 色），并固定了状态颜色：运行中蓝 `#7aa6da`、完成绿 `#b9ca4a`、需要你红 `#d54e53`。 |
| `settings.example.json` | 合并进 `settings.json` 的外观设置：主题，终端字体 Maple Mono NF CN 13px，界面字体苹方（PingFang SC），字重 300（Herdr 渲染比 Ghostty 偏粗），开启编程连字。 |
| `keys.example.json` | 上面的快捷键。 |

## Herdr 更新后

这些 mod 是从 Herdr **0.1.18** 的官方 `agents`、`spaces`、`picker`、`workspace-chrome`、`tabs`、`pane` 复制来改的，Herdr 更新后它们不会跟着更新。如果侧栏显示出了问题，需要重新复制官方 mod，再把改动加回去。改动的地方在 `main.js` 里都标了以 mod 名开头的注释（`agents-title:`、`spaces-fold:`、`picker-title:`、`workspace-chrome-title:`），用 `rg 'agents-title:'` 就能找到。

```sh
herdr-app do mod.clone '{"name":"agents","as":"agents-title"}'
herdr-app do mod.clone '{"name":"spaces","as":"spaces-fold"}'
herdr-app do mod.clone '{"name":"picker","as":"picker-title"}'
herdr-app do mod.clone '{"name":"workspace-chrome","as":"workspace-chrome-title"}'
herdr-app do mod.clone '{"name":"tabs","as":"tabs-spin"}'
herdr-app do mod.clone '{"name":"pane","as":"pane-spin"}'
herdr-app check ~/.config/herdr-app/mods/agents-title
```

## 许可证

Apache License 2.0，与 Herdr 相同，这些文件是从 Herdr 自带的 mod 改来的。改了什么见 [NOTICE](NOTICE)。
