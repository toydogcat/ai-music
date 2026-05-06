# 🎵 Strudel 歌曲 JS 撰寫規範 (Song Specification)

本文件說明如何在 `music/` 資料夾中新增與撰寫 Strudel JavaScript 音樂代碼檔案。這套架構允許開發者只需編寫單一的 `.js` 檔案，便能將歌曲的**標籤（Tags）**、**歌名（Title）**、**作者（Artist）** 與 **音樂代碼** 完美內聚。

---

## 📄 檔案格式與規範

每首新歌必須為獨立的 `.js` 檔案，並儲存在專案的 `music/` 目錄下。

### 1. 檔案頭部（Metadata 註解區）
在 `.js` 檔案的最上方，必須以註解形式填寫歌曲資訊。
- **Title (歌名)**：歌曲的主標題。
- **Tags 或 Vibe (標籤)**：歌曲的風格或標籤，多個標籤可以使用逗號 `,`、中文頓號 `、`、空格進行分隔。
- **Artist (作者)**：歌曲創作者的名稱。

### 2. 音樂代碼區
在註解區下方直接撰寫純 **Strudel 模式程式碼**，不需包裝在任何函數中，程式載入時會自動執行這段代碼。

---

## 🎹 歌曲範例範本 (`template.js`)

你可以複製以下範本來建立全新的音樂：

```javascript
// Title: 溫暖陽光下的午後散步
// Tags: 開心, 輕快, 放鬆
// Artist: Strudel Creator

stack(
  // 輕快的鋼琴旋律
  n("c4 e4 g4 a4").s("gm_piano").jux(rev).gain(0.8),
  
  // 溫柔的白噪音背景
  s("~ hh ~ [hh hh]").gain(0.25).lpf(2500)
).cpm(90)
```

---

## 🚀 如何將新歌發佈到網頁

當你在 `music/` 新增完一首歌曲（例如 `music/new-track.js`）後，只需一個步驟：

1. 開啟專案根目錄下的 **`app.js`**。
2. 尋找頂部的 `trackFiles` 陣列，並將你的歌曲檔案相對路徑加進去：

```javascript
const trackFiles = [
  "music/afternoon-breeze.js",
  "music/neon-rainy-night.js",
  "music/deep-sea-abyss.js",
  "music/serenity.js",
  "music/new-track.js" // 👈 加上你的新歌
];
```

3. 存檔後重新整理網頁，新歌與其對應的標籤過濾器（Tags Cloud）便會自動生成！
