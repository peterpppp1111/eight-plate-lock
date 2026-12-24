# 八板鎖

▶ **開始玩：https://peterpppp1111.github.io/eight-plate-lock/**

立體拼砌遊戲：八塊開了坑的板，四橫四直，滑入對方的坑，扣成一塊齊平的格子磚。

- **正式模式**：板是實心的。能放得下的排法有 188 種，只用直線滑動真正組得起來的只有 2 種。
- **入門模式**：板可以互相穿過，只需找出放得下的排法。

純靜態網頁，不用建置，直接開 `index.html` 就可以玩。

| 檔案 | 內容 |
| --- | --- |
| `engine.js` | 規則：板的形狀、碰撞、轉向、完成判定、解答 |
| `game.js` | 畫面和操作 |
| `vendor/three.min.js` | three.js 0.160.1（MIT） |
| `test/` | `node test/engine.test.js`；`node test/browser.test.js`（需要 Playwright） |
