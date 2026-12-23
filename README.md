# 一首歌學會跳舞

網頁體感跳舞教學。純靜態網頁，不需編譯；Phaser 3.90 與 MediaPipe Tasks Vision 1.5.0 由 CDN 載入。

- 啟動：`npm start`，打開 http://localhost:8795
- 測試：`npm test`
- 手機鏡頭或聲音有問題時：網址加 `?debug=1` 顯示狀態
- iPhone 不使用語音朗讀（一開口就會卡住鏡頭），改用提示音與文字；電腦上加 `?ios=1` 可模擬
- 沒有鏡頭時測流程：網址加 `?sim=good`、`?sim=half` 或 `?sim=idle`
- 上線：把 `index.html`、`style.css`、`js/` 放到任何 HTTPS 靜態空間（鏡頭只能在 HTTPS 或 localhost 使用）

| 想改什麼 | 檔案 |
| --- | --- |
| 舞步、整首編排、速度 | `js/moves.js` |
| 〈アイドル〉的姿勢與手勢時間表 | `js/idol.js` |
| 〈アイドル〉示範小人的動作（從影片逐格量出的關節方向，不含影像；數字不要手改） | `js/idol-motion.js` |
| 示範小人的長相與手勢畫法 | `js/figure.js` |
| 〈アイドル〉分段學習的節拍（學習時不放影片） | `js/clock.js` |
| YouTube 播放 | `js/video.js` |
| 音樂 | `js/song.js` |
| 語音 | `js/voice.js`（使用手機內建語音） |
| 評分鬆緊、及格線 | `js/scoring.js` |
| 教學流程與文字 | `js/main.js` |
| 舞台畫面 | `js/stage.js` |

## YouTube 歌曲

〈アイドル〉由 YouTube 官方播放器嵌入播放，本專案不含音檔或影片。播放器不可被遮住，畫面不可小於 200×200。
商用或正式推廣前，音樂與編舞都要另外取得授權。

## 隱私

影像只在瀏覽器裡處理。MediaPipe 1.5.0 預設會把效能與使用量統計傳給 Google，官方要求先取得使用者同意；
辨識在背景執行緒 `js/pose-worker.js` 進行，以 blob 啟動才會沿用頁面 CSP。
`index.html` 的 Content-Security-Policy 用 `connect-src` 擋掉了這個連線。放寬該設定前，請先加上告知與同意。

選 YouTube 歌曲時才會載入 YouTube（使用 youtube-nocookie.com）。

## 發佈

每次發佈把 `version.json` 的 `version` 和 `js/main.js` 的 `VERSION` 一起加 1（`npm test` 會檢查），玩家打開時會自動換成新版。
