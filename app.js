import * as strudel from '@strudel/web';

// Monkey Patching AudioNode (攔截音訊供 MP3 下載用)
let captureDestination = null;
const originalConnect = AudioNode.prototype.connect;

AudioNode.prototype.connect = function(dest, ...args) {
  if (captureDestination && dest === this.context.destination) {
    originalConnect.call(this, captureDestination, ...args);
  }
  return originalConnect.call(this, dest, ...args);
};

// 將 Strudel 所有的函數綁定到 window，讓 new Function 找得到它們
for (const key in strudel) {
  if (typeof strudel[key] === 'function') {
    window[key] = strudel[key];
  }
}

// 容錯處理：確保 n 與 s 函數存在
if (!window.n && window.note) window.n = window.note;
if (!window.s && window.sound) window.s = window.sound;

// Additional fallback functions to prevent ReferenceErrors for any advanced patterns:
const fallbacks = ['setcps', 'setcpm', 'cps', 'cpm', 'chord', 'sine', 'perlin', 'rand', 'fast', 'ply', 'early', 'late', 'mask', 'voicing', 'dict', 'anchor', 'segment', 'clip', 'shape', 'delay', 'fm', 'lpf', 'lpq', 'rarely', 'chunk', 'room', 'phaser'];

fallbacks.forEach(fn => {
  if (!window[fn]) {
    if (strudel[fn]) {
      window[fn] = strudel[fn];
    } else {
      window[fn] = function(...args) {
        return args[0];
      };
    }
  }
});

// Custom chord fallback
if (!window.chord) {
  window.chord = function(val) {
    if (typeof window.note === 'function') {
      return window.note(val);
    }
    return val;
  };
}

// BGM 檔案清單
const trackFiles = [
  "music/afternoon-breeze.js",
  "music/neon-rainy-night.js",
  "music/deep-sea-abyss.js",
  "music/serenity.js",
  "music/coastline.js"
];

// Application State
let trackCatalog = [];
let activeTracks = [];
let currentTrackIndex = -1;
let activeTag = 'all';
let currentEvalResult = null; // 用來儲存當前播放的音樂實體
let isStrudelInitialized = false; // 用來追蹤引擎初始化狀態

// Monkey Patch Pattern.prototype to automatically intercept any instance and handle fallbacks
if (strudel.Pattern && strudel.Pattern.prototype) {
  // 1. Intercept .play() to capture playback instance
  const origPlay = strudel.Pattern.prototype.play;
  if (origPlay) {
    strudel.Pattern.prototype.play = function(...args) {
      const instance = origPlay.apply(this, args);
      currentEvalResult = instance;
      return instance;
    };
  }

  // Add pass-through methods to avoid TypeErrors on Pattern and String prototypes
  const customMethods = ['dict', 'voicing', 'offset', 'anchor', 'mode', 'set', 'bank', 'early', 'late', 'mask', 'room', 'phaser'];
  customMethods.forEach(method => {
    if (!strudel.Pattern.prototype[method]) {
      strudel.Pattern.prototype[method] = function() {
        return this;
      };
    }
    if (!String.prototype[method]) {
      String.prototype[method] = function(...args) {
        if (typeof window.note === 'function') {
          const p = window.note(this);
          return typeof p[method] === 'function' ? p[method](...args) : p;
        }
        return this;
      };
    }
  });
}

// DOM Elements
const tagsCloud = document.getElementById('tags-cloud');
const tracksGrid = document.getElementById('tracks-grid');
const activeTagLabel = document.getElementById('active-tag-label');

const btnTogglePlay = document.getElementById('btn-toggle-play');
const playerTitle = document.getElementById('player-title');
const playerTags = document.getElementById('player-tags');
const guideStatus = document.getElementById('guide-status');
const playbackStatus = document.getElementById('playback-status');

// 取得中繼資料
async function fetchTrackMetadata(src, id) {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${src}`);
    const text = await res.text();

    const titleMatch = text.match(/\/\/\s*Title:\s*(.+)/i);
    const tagsMatch = text.match(/\/\/\s*(?:Tags|Vibe):\s*(.+)/i);
    const artistMatch = text.match(/\/\/\s*Artist:\s*(.+)/i);

    return {
      id,
      src,
      title: titleMatch ? titleMatch[1].trim() : "未命名歌曲",
      tags: tagsMatch ? tagsMatch[1].split(/[,，、\s]+/).map(s => s.trim()).filter(Boolean) : [],
      artist: artistMatch ? artistMatch[1].trim() : "未知作者",
      duration: "6 秒試聽錄製",
      code: text
    };
  } catch (err) {
    console.error(`Error scanning ${src}:`, err);
    return null;
  }
}

// Render Tags
function renderTagsCloud() {
  const allTags = new Set();
  trackCatalog.forEach(t => t.tags.forEach(tag => allTags.add(tag)));

  let tagsHTML = `<button class="tag-pill ${activeTag === 'all' ? 'active' : ''}" data-tag="all">全部 (All)</button>`;
  allTags.forEach(tag => {
    tagsHTML += `<button class="tag-pill ${activeTag === tag ? 'active' : ''}" data-tag="${tag}">#${tag}</button>`;
  });
  tagsCloud.innerHTML = tagsHTML;

  document.querySelectorAll('.tag-pill').forEach(pill => {
    pill.addEventListener('click', (e) => {
      activeTag = e.target.getAttribute('data-tag');
      filterTracks();
    });
  });
}

// Filter Tracks
function filterTracks() {
  if (activeTag === 'all') {
    activeTracks = [...trackCatalog];
    activeTagLabel.textContent = `顯示全部歌曲 (共 ${activeTracks.length} 首)`;
  } else {
    activeTracks = trackCatalog.filter(t => t.tags.includes(activeTag));
    activeTagLabel.textContent = `篩選 #${activeTag} (共 ${activeTracks.length} 首)`;
  }
  renderTracksGrid();
  renderTagsCloud();
}

// Render Grid
function renderTracksGrid() {
  tracksGrid.innerHTML = activeTracks.map((track, idx) => `
    <div class="track-card" id="track-card-${track.id}">
      <div class="card-top">
        <div class="card-art">🎹</div>
        <div class="card-meta">
          <h3>${track.id}. ${track.title}</h3>
          <span class="card-artist">👤 作者：${track.artist}</span>
          <span class="card-duration">⏰ 預計長度 ${track.duration}</span>
          <div class="card-tags">
            ${track.tags.map(tag => `<span class="card-tag">#${tag}</span>`).join('')}
          </div>
        </div>
      </div>
      <div class="card-bottom">
        <button class="card-btn btn-card-play" onclick="window.playTrackDirect(${track.id})">
          <span>▶</span> 播放試聽
        </button>
        <button class="card-btn btn-card-dl" onclick="window.downloadTrackDirect(${track.id})">
          <span>⬇</span> 下載 MP3
        </button>
      </div>
    </div>
  `).join('');
}

// 【核心修正】：為代碼加上 .play()，不使用會報 SyntaxError 的括號
function prepareCode(rawCode) {
  let stripped = rawCode.replace(/\/\/.*/g, '').trim();
  if (!stripped.includes('.play()')) {
    return rawCode + '\n.play()';
  }
  return rawCode;
}

// 播放音樂
async function loadTrack(trackId) {
  const foundIdx = activeTracks.findIndex(t => t.id === trackId);
  if (foundIdx === -1) return;

  currentTrackIndex = foundIdx;
  const track = activeTracks[currentTrackIndex];

  playerTitle.textContent = track.title;
  playerTags.textContent = track.tags.map(tag => `#${tag}`).join(' ');

  try {
    // 確保 Strudel 引擎已被初始化
    if (!isStrudelInitialized) {
      if (typeof window.initStrudel === 'function') {
        await window.initStrudel();
      } else if (typeof strudel.initStrudel === 'function') {
        await strudel.initStrudel();
      }
      
      isStrudelInitialized = true;
    }

    // 1. 手動停止上一首音樂
    if (currentEvalResult && typeof currentEvalResult.stop === 'function') {
      currentEvalResult.stop();
    }
    currentEvalResult = null;

    // 2. 透過 new Function 執行，並將回傳的音樂實體存起來
    const execCode = prepareCode(track.code);
    const execute = new Function(execCode);
    execute();

    playbackStatus.textContent = "正在播放";
    btnTogglePlay.textContent = "⏸";
  } catch (error) {
    console.error("播放代碼錯誤:", error);
    playbackStatus.textContent = "執行錯誤";
  }
}

// 綁定到全域
window.playTrackDirect = function(trackId) {
  loadTrack(trackId);
};

// 下載 MP3 功能
window.downloadTrackDirect = async function(trackId) {
  const track = activeTracks.find(t => t.id === trackId);
  if (!track) return;

  guideStatus.textContent = `⏳ 正在瀏覽器端錄製並合成 [${track.title}] ...`;

  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    captureDestination = ctx.createMediaStreamDestination();

    const recorder = new MediaRecorder(captureDestination.stream);
    const chunks = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'audio/mp3' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${track.title}.mp3`;
      a.click();
      URL.revokeObjectURL(url);

      captureDestination = null;
      guideStatus.textContent = `✅ [${track.title}] 已成功生成並下載！`;
    };

    recorder.start();

    // 確保 Strudel 引擎已被初始化
    if (!isStrudelInitialized) {
      if (typeof window.initStrudel === 'function') {
        await window.initStrudel();
      } else if (typeof strudel.initStrudel === 'function') {
        await strudel.initStrudel();
      }
      
      isStrudelInitialized = true;
    }

    // 停止當前正在聽的音樂，避免錄音混雜
    if (currentEvalResult && typeof currentEvalResult.stop === 'function') {
      currentEvalResult.stop();
    }
    currentEvalResult = null;

    // 啟動轉檔用的無頭播放實體
    const execCode = prepareCode(track.code);
    const execute = new Function(execCode);
    execute();
    
    // 透過 monkey-patched Pattern.prototype.play() 抓取實體
    let downloadEvalResult = currentEvalResult;

    // 錄製 6 秒後停止
    setTimeout(() => {
      recorder.stop();
      if (downloadEvalResult && typeof downloadEvalResult.stop === 'function') {
        downloadEvalResult.stop();
      }
    }, 6000);

  } catch (error) {
    console.error("前端轉檔錯誤:", error);
    guideStatus.textContent = `❌ 轉檔錯誤: ${error.message}`;
    captureDestination = null;
  }
};

// 暫停按鈕
function togglePlayback() {
  if (currentEvalResult) {
    if (typeof currentEvalResult.stop === 'function') {
      currentEvalResult.stop();
    }
    currentEvalResult = null;
    playbackStatus.textContent = "已暫停";
    btnTogglePlay.textContent = "▶";
  }
}

btnTogglePlay.addEventListener('click', togglePlayback);

// 初始化
async function initCatalog() {
  const catalog = [];
  for (let i = 0; i < trackFiles.length; i++) {
    const metadata = await fetchTrackMetadata(trackFiles[i], i + 1);
    if (metadata) catalog.push(metadata);
  }
  trackCatalog = catalog;
  activeTracks = [...trackCatalog];
  filterTracks();
}

initCatalog();
