<div align="center">

<img src="assets/icon.png" alt="CueDeck" width="88" />

# CueDeck · 节目切歌台

**把一场节目的「声音」和「画面」，交给一条时间轴。**

[![version](https://img.shields.io/badge/version-1.3.0-ffb03a?style=flat-square)](https://github.com/ZhuyueMoonlight/CueDeck/releases/tag/v1.3.0)
[![electron](https://img.shields.io/badge/Electron-33.4.11-4fd6c4?style=flat-square)](https://www.electronjs.org/)
[![platform](https://img.shields.io/badge/platform-Windows%20x64-5aa9ff?style=flat-square)](https://github.com/ZhuyueMoonlight/CueDeck)
[![license](https://img.shields.io/badge/license-MIT-57d38c?style=flat-square)](LICENSE)
[![made with](https://img.shields.io/badge/made%20with-WorkBuddy-b58bff?style=flat-square)](https://www.workbuddy.cn/)

面向 **演出 · 晚会 · 广播 · 活动现场** 的一体化
**音乐切播 + 时间轴调度 + 投屏** 控制台。

曲库、节目时间表、定时事件、全局快捷键、间奏 BGM、屏幕歌词与 MV 投屏，
全部收进同一个窗口 —— 无需后端服务，数据全部落在本地。

</div>

---

## 📑 目录

| | |
|---|---|
| [界面预览](#-界面预览) · [功能特性](#-功能特性) | [快速开始](#-快速开始) · [使用说明](#-使用说明) |
| [间奏库与定时事件](#-间奏库与定时事件) · [MV 与音源](#-mv-与音源说明) | [目录结构](#-目录结构) · [数据与备份](#-数据与设置) |
| [常见问题](#-常见问题) · [技术栈](#-技术栈) | [制作信息](#-制作信息) · [许可证](#-许可证) |

---

## 🖥 界面预览

<p align="center">
  <img src="assets/preview.png" alt="现场控制台" width="860" />
  <br /><sub>现场控制台：播放控制、当前曲目、MV 画面与后续 Cue</sub>
</p>

<details>
<summary>🔎 展开查看更多界面</summary>

<p align="center">
  <img src="assets/stage-preview.png" alt="屏幕歌词投屏窗口" width="860" />
  <br /><sub>屏幕歌词投屏窗口（多套样式与强调色）</sub>
</p>
<p align="center">
  <img src="assets/stage-page-preview.png" alt="屏幕歌词设置页" width="860" />
  <br /><sub>屏幕歌词设置页</sub>
</p>

</details>

---

## ✨ 功能特性

### 🎵 曲库
- 网易云音乐 **歌曲搜索 / 歌单导入**，搜索结果直接显示封面
- **本地文件 / 文件夹导入**，内置 `data/music` 便携音乐目录
- 会员（VIP）标签、未登录提示、无法播放曲目策略
- 音质显示与选择，批量缓存音频 / 封面 / 歌词（下载时可开关带封面）
- **多选批量**：加入时间表、重选音质、批量移除、反选等

### 📋 节目时间表
- 以 **时间轴** 展示与编辑 Cue，支持 **曲目 / 间奏 / 事件** 三类
- 拖拽排序、自动排程、到点自动开始节目、时长与触发方式编辑
- 批量设置触发方式、批量删除；每条 Cue 可单独覆盖「是否展示 MV」
- 事件 Cue 设置「延续时间」后到点自动切换下一项

### 🎚 现场控制台
- 播放 / 暂停 / 停止 / 淡出停止、上下曲切换、进度拖动与主音量、间奏音量
- 当前曲目封面、内嵌 MV 画面、快捷动作、下一个定时事件倒计时、系统状态
- **间奏或事件执行中也会在控制台显示当前状态**，不再误以为在播歌
- 停止后点 ▶ 可完整恢复播放界面、封面歌词与 MV 画面

### ⏱ 自动化
- **定时事件**：到点播放 / 暂停 / 切歌 / 打开文件 / 运行命令或快捷方式
- **全局快捷键**：软件打开时按快捷键直接播放指定曲目或执行动作
- **间奏库**：可添加多首间奏、逐首设置 A-B 裁切范围、标记默认间奏，
  结束时可选「切下一首 / 停止 / 循环」等行为，并支持 **一键删除所有间奏**

### 🖥 投屏
- **屏幕歌词窗口**：逐行高亮滚动歌词、翻译歌词、封面，**5 套展示样式 + 强调色**，
  字号 / 偏移 / 置顶 / 全屏
- **MV 播放窗口**：网易云 MV、B 站链接、视频直链或本地视频；提前缓存、
  节目级与 Cue 级展示开关
- **音源切换**：一键在「原音乐声音」与「MV 视频声音」之间切换，
  并可为 **每首曲目单独设定 MV 声音模式**；切换时保证唯一出声源，不会重叠
- 自动开 / 自动关投屏窗口，可与切歌流程联动

### 📦 便携化
- 工程、音频缓存、封面、歌词、MV 全部保存在应用目录 `data/` 下
- 路径以相对路径存储，**整个文件夹拷贝到另一台电脑即可继续运行**

---

## 🚀 快速开始

### 方式一：直接使用便携包（推荐）

**最新版 v1.3.0（纯净便携包，不含个人曲库与缓存）**：[CueDeck1.3.Clean.zip](https://github.com/ZhuyueMoonlight/CueDeck/releases/download/v1.3.0/CueDeck1.3.Clean.zip) · [更新修复说明](https://github.com/ZhuyueMoonlight/CueDeck/releases/tag/v1.3.0) · [![GitHub Release](https://img.shields.io/github/v/release/ZhuyueMoonlight/CueDeck?sort=semver)](https://github.com/ZhuyueMoonlight/CueDeck/releases)

从外链：https://files.raintree.dpdns.org/f/CueDeck2.rar?dl=1
1. 下载并解压整个 `CueDeck` 文件夹（**必须包含 `node_modules`**）到目标电脑任意位置
2. 双击 `start.bat` 启动

> **纯净包说明**：不含 `data/cuedeck-data.json` 与个人音频 / MV 缓存，首次启动会自动创建 `data/`；迁移已有曲库与缓存时，把旧目录的 `data/` 拷贝进来即可。

> **v1.3.0 更新要点**：统一节目推进时钟，修复「暂停一会儿再播放，歌曲没播完就切下一首」；暂停期间冻结计时，恢复按剩余时间继续；修复编辑 Cue「延续时间(秒)」输入框过窄，以及 duck、间奏打断、淡出停止等隐藏问题。详见 [CHANGELOG.md](CHANGELOG.md)。

> 要求 Windows x64，无需安装 Node.js 或 Electron。

### 方式二：从源码运行

```bash
# Node.js 18+ 与 npm
npm install
npm start
```

> `start.bat` 会清空 `ELECTRON_RUN_AS_NODE`、切换到应用目录并启动随包附带的
> `node_modules/electron/dist/electron.exe`；缺少运行时会给出明确提示。

### 打包为独立 exe（可选）

```bash
npm i -D electron-builder
npm run dist
```

---

## 📖 使用说明

> 更详细的操作手册见 [docs/使用说明.md](docs/使用说明.md)。

### 1️⃣ 建曲库
进入「曲库」页 → 搜索网易云歌曲 / 导入歌单，或点「导入本地」选择音频文件、文件夹。
VIP 曲目会带标签，可在「设置」填 Cookie 或手动绑定本地音频文件；
勾选多首后可用批量操作加入时间表、改音质或缓存。

### 2️⃣ 排时间表
在「节目时间表」把曲目排成 Cue，可插入 **间奏 Cue** 或 **事件 Cue**；
用「自动排程」按曲目时长生成时间，开启「时间表自动模式」即可 **到点自动开始节目**。
每条 Cue 可设置触发方式、延续时间与「是否展示 MV」覆盖；**曲目 Cue 的时长只用于排程与显示**，
是否自动切下一首由设置里的「自动续播」决定，不会按元数据时长提前切歌。

### 3️⃣ 走现场
切到「现场控制台」，用 ⏮ ▶ ⏹ ⏭ 控制播放，拖动进度条、调主音量与间奏音量；
右侧可看当前 MV、下一个定时事件与后续 Cue。间奏 / 事件执行时状态区会同步显示。

### 4️⃣ 开投屏
在「屏幕歌词」或「MV 播放」页打开独立窗口，投到副屏 / 大屏，支持全屏与置顶；
歌词页可选 5 套样式与强调色；「设置」里可勾选自动开 / 自动关窗口。

### 5️⃣ 配自动化
在「定时事件」设到点动作，在「快捷键」绑定播放指定曲目；
勾选「显示为快捷动作」可在控制台一键触发。

### 6️⃣ 设间奏
「设置 → 间奏库」可添加多首选曲、设置每首的 A-B 裁切范围并标记默认；
「默认间奏时长(秒)」为全局兜底，**每条 Cue 的「延续时间」优先**。
间奏播完行为、主音乐行为与「一键删除所有间奏」也在同一区域。

### 7️⃣ 绑 MV
「MV 播放」页点曲目的 🎬 绑定来源，可「⬇ 提前缓存」，
并为每首曲目选择「跟随全局 / 原音乐声音 / 视频声音」。

---

## 🎼 间奏库与定时事件

| 项目 | 说明 |
|---|---|
| 间奏库 | 多首间奏并存，可从曲库或本地文件添加；逐首设 A-B 裁切（如 3–12s 回绕） |
| 默认间奏 | 标记其中一首，自动应用到两首音乐之间 |
| 全局时长 | 「设置 → 默认间奏时长(秒)」；为 0 时由 Cue 的延续时间决定 |
| 优先级 | Cue 延续时间 > 间奏自身裁切 > 全局默认时长，互不冲突 |
| 暂停 / 停止 | 间奏期间暂停只作用于间奏并冻结计时器；停止会清除续播定时器 |
| 播放时钟 | 暂停、淡出停止、间奏暂停时，延续计时与时间轴自动触发一并冻结；恢复后按剩余时间继续，暂停时长不计入节目进度 |
| 事件延续时间 | 事件 Cue 设了延续时间后，到时自动切换下一项 |

---

## 🎬 MV 与音源说明

「MV 播放」页点曲目的 🎬 可绑定四种来源：

| 来源 | 输入示例 |
|---|---|
| 网易云 MV | 搜索结果、`music.163.com/mv?id=…`、纯数字 ID |
| B 站视频 | `bilibili.com/video/BV…`、`BV` 号、`av` 号、`b23.tv` 短链 |
| 视频直链 | `https://…/xxx.mp4` |
| 本地视频 | mp4 / webm / mov / mkv 文件 |

- 在线直链**带过期时间与防盗链**（B 站 CDN 需 Referer，主进程会自动注入），
  正式演出建议用「⬇ 提前缓存」把 MV 存到 `data/mv-cache/`。
- 「播放音源」可选 **原音乐声音**（MV 静音，默认）或 **MV 视频声音**
  （原音乐静音但保持后台播放以驱动画面与歌词进度同步）；
  现场控制台 MV 卡片、MV 页、设置页、投屏窗口顶栏与逐曲目设置都能切换。
- 「节目展示 MV」是节目级总开关；每条 Cue 可单独设「跟随节目 / 强制展示 / 本条不展示」。
- 切换为视频原声时会保证 **唯一出声源**，避免主窗口与投屏窗口声音重叠。

---

## 📁 目录结构

```
CueDeck/
├── main.js              # 主进程：IPC、网易云/B站接口、缓存下载、窗口与托盘、快捷键
├── preload.js           # 安全桥接，向渲染层暴露 window.api
├── start.bat            # Windows 一键启动
├── package.json
├── assets/              # 图标与界面预览图
├── docs/使用说明.md      # 详细使用手册
├── src/
│   ├── index.html       # 主界面（各视图，含「关于软件」）
│   ├── styles.css
│   ├── app.js           # 状态、播放、排程、定时事件、MV 与歌词同步
│   ├── stage.html/css/js    # 屏幕歌词投屏窗口
│   └── mv.html/css/js       # MV 投屏窗口
└── data/                # 便携数据目录（运行时生成，可整包迁移）
    ├── cuedeck-data.json    # 工程数据
    ├── audio-cache/         # 音频缓存
    ├── covers/              # 封面
    ├── lyrics/              # 歌词
    ├── mv-cache/            # MV 视频缓存
    └── music/               # 便携音乐目录
```

---

## 💾 数据与设置

- 工程数据：`data/cuedeck-data.json`，可用「设置 → 导出工程 / 导入工程」备份迁移。
- 缓存清晰度、下载是否带封面、自动歌词、显示封面、淡入淡出、自动续播、
  无法播放曲目策略、间奏行为等均在「设置」页。
- `data/music` 内的本地音乐以相对路径保存，随整包搬迁不会失效；
  绑定 `data/` 之外的文件时请留意路径。

---

## ❓ 常见问题

<details>
<summary><b>Q：VIP 歌曲不能播？</b></summary>

网易云不提供公开音乐播放 API。软件解析元数据并尝试取得直链缓存到本地；
会员 / 版权受限曲目需在设置里填账号 Cookie，或手动绑定本地音频文件。
曲库会显示 VIP 标签与未登录提示。

</details>

<details>
<summary><b>Q：MV 在线直链过几天失效？</b></summary>

正常现象，直链带签名。请提前缓存；B 站 CDN 的 Referer 防盗链已由主进程统一处理。

</details>

<details>
<summary><b>Q：快捷键不生效？</b></summary>

全局快捷键在软件打开时注册，若与系统或其他程序冲突，
可在「快捷键」页更换并点「重新注册」。

</details>

<details>
<summary><b>Q：暂停一会儿再播放，歌没播完就切下一首？</b></summary>

早期版本用墙钟计时器控制 Cue「延续时间」，暂停期间计时照走，恢复后剩余时间很快到点就切歌。
现已统一为「播放时钟」：曲目 Cue 由音频真正播完推进，间奏 / 事件 Cue 的延续计时在暂停时冻结、
恢复后按剩余时间继续；时间轴自动模式在冻结期间也不会强制切歌。

</details>

<details>
<summary><b>Q：换一台电脑怎么跑？</b></summary>

整个 `CueDeck` 文件夹（含 `node_modules` 与 `data`）拷过去，
双击 `start.bat` 即可，无需重装依赖。

</details>

<details>
<summary><b>Q：切歌后投屏窗口怎么自动收起？</b></summary>

「MV 播放 → 自动关窗口」或「设置 → 切歌自动关窗」；
与「自动开窗口」同时开启时以自动关闭为准。

</details>

---

## 🛠 技术栈

Electron 33 · Node.js · 原生 HTML / CSS / JavaScript ·
HTMLAudioElement / HTMLVideoElement · 网易云音乐 Web API · Bilibili Web API

---

## 👤 制作信息

<table align="center">
<tr><td align="right"><b>制作</b></td><td>Neal</td></tr>
<tr><td align="right"><b>QQ</b></td><td>3970754622</td></tr>
<tr><td align="right"><b>制作工具</b></td><td>WorkBuddy</td></tr>
<tr><td align="right"><b>GitHub 原站</b></td><td><a href="https://github.com/ZhuyueMoonlight/CueDeck">https://github.com/ZhuyueMoonlight/CueDeck</a></td></tr>
</table>

<p align="center">由 <b>Neal</b> 使用 <b>WorkBuddy</b> 制作 · 欢迎提 Issue 与建议</p>

---

## 📄 许可证

本项目采用 [MIT License](LICENSE)。

> 仅供个人学习与自用演出调度使用。请遵守相关音乐与视频平台的服务条款，
> 尊重作品版权；本项目不提供任何受版权保护的内容。

---

<div align="center">

**CueDeck** · 让每一首歌，都在对的时间响起 ⏱🎶

[⬆ 回到顶部](#cuedeck--节目切歌台)

</div>
