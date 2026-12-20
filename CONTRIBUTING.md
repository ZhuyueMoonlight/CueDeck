# 贡献指南

欢迎为 CueDeck 提 Issue、反馈问题或提交改进建议 🙂
项目原站：<https://github.com/ZhuyueMoonlight/CueDeck>

## 反馈问题
- 说明使用的版本、Windows 版本与复现步骤
- 附上「设置 → 日志」中的相关片段或截图（注意隐去账号 Cookie 等隐私信息）
- 涉及网易云 / B 站接口的失效，请一并说明具体来源链接

## 本地开发
```bash
npm install
npm start
```
主进程在 `main.js`，渲染层在 `src/app.js`，投屏窗口分别是
`src/stage.*` 与 `src/mv.*`；数据保存在 `data/cuedeck-data.json`。

提交前请确认：
- 不提交 `node_modules/`、`data/` 与任何个人数据或 Cookie
- 「关于软件」页文案集中在 `src/app.js` 的 `ABOUT_INFO` 常量
- 新增功能同步更新 `README.md`、`docs/使用说明.md` 与 `CHANGELOG.md`

## 许可
贡献内容默认按仓库的 [MIT License](LICENSE) 授权。

---

由 Neal 使用 WorkBuddy 制作 · QQ: 3970754622
