// 自動更新：GitHub Pages 會讓瀏覽器把檔案存 10 分鐘，手機會拿到舊版或新舊混在一起。
// 每次打開先問目前是第幾版；和上次不同，就把所有檔案重新抓一次再重新整理。
(async () => {
  try {
    const { version, files } = await (await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })).json();
    if (localStorage.getItem('version') === String(version)) return;
    const fresh = await Promise.all([...files, location.href].map((f) => fetch(f, { cache: 'reload' })));
    if (fresh.some((r) => !r.ok)) return;
    // 主機還沒換好新檔案就先不動，下次打開再試，避免一直重新整理
    if (!(await fresh[files.indexOf('js/main.js')].text()).includes(`const VERSION = ${version};`)) return;
    localStorage.setItem('version', version);
    if (document.getElementById('hud').hidden) location.reload(); // 已經開始玩就不打斷，下次打開生效
  } catch { /* 沒有網路或不能存設定：照常使用 */ }
})();
