# data/ 运行时数据目录

本目录由 CueDeck 在首次启动时自动创建，用于存放工程与缓存，**不纳入 Git 版本管理**（个人数据与 Cookie 请勿上传）。

| 子项 | 用途 |
|---|---|
| `cuedeck-data.json` | 工程数据（曲库、时间表、事件、设置） |
| `audio-cache/` | 音频缓存 |
| `covers/` | 封面 |
| `lyrics/` | 歌词 |
| `mv-cache/` | MV 视频缓存 |
| `music/` | 便携音乐目录 |

整个 `CueDeck` 文件夹（含本目录与 `node_modules`）拷贝到另一台设备即可继续运行。
