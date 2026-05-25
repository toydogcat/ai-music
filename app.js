import * as strudel from '@strudel/web';
import { registerSoundfonts, setSoundfontUrl } from '@strudel/soundfonts';

// 使用高品質且全球不降速的 JSDelivr CDN 快取 Felix Roos 音色庫，徹底解決 [getTrigger] gm_epiano1 error
setSoundfontUrl('https://cdn.jsdelivr.net/gh/felixroos/webaudiofontdata/sound/');


// Monkey Patching AudioNode for master volume control
let masterGainNode = null;
let currentGainValue = 0.8;
const originalConnect = AudioNode.prototype.connect;

AudioNode.prototype.connect = function(dest, ...args) {
  if (dest === this.context.destination && !(this.context instanceof OfflineAudioContext)) {
    if (!masterGainNode || masterGainNode.context !== this.context) {
      masterGainNode = this.context.createGain();
      masterGainNode.gain.value = currentGainValue;
      originalConnect.call(masterGainNode, this.context.destination);
    }
    originalConnect.call(this, masterGainNode, ...args);
    return masterGainNode;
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

// Volume Slider DOM & Control
const volumeSlider = document.getElementById('volume-slider');
const volumeIcon = document.getElementById('volume-icon');

if (volumeSlider) {
  volumeSlider.addEventListener('input', (e) => {
    currentGainValue = parseFloat(e.target.value);
    if (masterGainNode) {
      masterGainNode.gain.setValueAtTime(currentGainValue, masterGainNode.context.currentTime);
    }
    // Update icon based on volume level
    if (currentGainValue === 0) {
      volumeIcon.textContent = '🔇';
    } else if (currentGainValue < 0.4) {
      volumeIcon.textContent = '🔈';
    } else if (currentGainValue < 0.7) {
      volumeIcon.textContent = '🔉';
    } else {
      volumeIcon.textContent = '🔊';
    }
  });
}

// Convert Float32 PCM to Int16 PCM (required by lamejs)
function convertFloatToInt16(inFloat) {
  const sampleCt = inFloat.length;
  const outInt16 = new Int16Array(sampleCt);
  for (let i = 0; i < sampleCt; i++) {
    const s = Math.max(-1, Math.min(1, inFloat[i]));
    outInt16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return outInt16;
}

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

async function loadTrack(trackId) {
  const foundIdx = activeTracks.findIndex(t => t.id === trackId);
  if (foundIdx === -1) return;

  currentTrackIndex = foundIdx;
  const track = activeTracks[currentTrackIndex];

  playerTitle.textContent = track.title;
  playerTags.textContent = track.tags.map(tag => `#${tag}`).join(' ');

  // 更新卡片的播放狀態樣式
  document.querySelectorAll('.track-card').forEach(card => {
    card.classList.remove('playing');
  });
  const activeCard = document.getElementById(`track-card-${track.id}`);
  if (activeCard) {
    activeCard.classList.add('playing');
  }

  try {
    // 確保 Strudel 引擎已被初始化
    if (!isStrudelInitialized) {
      if (typeof window.initStrudel === 'function') {
        await window.initStrudel();
      } else if (typeof strudel.initStrudel === 'function') {
        await strudel.initStrudel();
      }
      await registerSoundfonts();
      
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

// 下載 MP3 功能 - 採用離線 OfflineAudioContext 及 lamejs 高品質極速轉檔
window.downloadTrackDirect = async function(trackId) {
  const track = activeTracks.find(t => t.id === trackId);
  if (!track) return;

  guideStatus.textContent = `⏳ 正在離線合成高品質 MP3 [${track.title}] ...`;

  try {
    // 確保 Strudel 引擎已被初始化
    if (!isStrudelInitialized) {
      if (typeof window.initStrudel === 'function') {
        await window.initStrudel();
      } else if (typeof strudel.initStrudel === 'function') {
        await strudel.initStrudel();
      }
      await registerSoundfonts();
      isStrudelInitialized = true;
    }

    // 1. 攔截 play() 以獲取 Pattern 對象，而不播放它
    let capturedPattern = null;
    const origPlay = strudel.Pattern.prototype.play;
    strudel.Pattern.prototype.play = function() {
      capturedPattern = this;
      return { stop: () => {} };
    };

    // 2. 執行代碼以捕獲 Pattern
    const execCode = prepareCode(track.code);
    const execute = new Function(execCode);
    execute();

    // 還原 play()
    strudel.Pattern.prototype.play = origPlay;

    if (!capturedPattern) {
      throw new Error("無法捕獲音樂 Pattern 結構");
    }

    // 3. 獲取當前 cps (預設 0.5)
    let currentCps = 0.5;
    const cpsMatch = track.code.match(/setcps\((.+?)\)/);
    if (cpsMatch) {
      try { currentCps = eval(cpsMatch[1]); } catch(e) {}
    }
    const cpmMatch = track.code.match(/cpm\((.+?)\)/);
    if (cpmMatch) {
      try { currentCps = eval(cpmMatch[1]) / 60; } catch(e) {}
    }

    // 4. 創建 OfflineAudioContext (雙聲道，44.1kHz，長度 8 秒)
    const sampleRate = 44100;
    const durationSeconds = 8;
    const offlineCtx = new OfflineAudioContext(2, sampleRate * durationSeconds, sampleRate);

    // 暫時將 Strudel 的 AudioContext 替換為離線上下文
    const origCtx = strudel.getAudioContext();
    strudel.setAudioContext(offlineCtx);

    // 5. 在離線上下文中播放該 Pattern
    capturedPattern.play();

    // 開始離線渲染
    const renderedBuffer = await offlineCtx.startRendering();

    // 還原原本的 AudioContext
    strudel.setAudioContext(origCtx);

    // 6. 使用 lamejs 將 AudioBuffer 編碼為真實的 MP3
    const mp3encoder = new lamejs.Mp3Encoder(2, sampleRate, 192); // 雙聲道, 44.1kHz, 192kbps
    const mp3Data = [];

    const left = convertFloatToInt16(renderedBuffer.getChannelData(0));
    const right = convertFloatToInt16(renderedBuffer.getChannelData(1));
    const sampleBlockSize = 1152;

    for (let i = 0; i < left.length; i += sampleBlockSize) {
      const leftChunk = left.subarray(i, i + sampleBlockSize);
      const rightChunk = right.subarray(i, i + sampleBlockSize);
      const mp3buf = mp3encoder.encodeBuffer(leftChunk, rightChunk);
      if (mp3buf.length > 0) {
        mp3Data.push(mp3buf);
      }
    }

    const mp3buf = mp3encoder.flush();
    if (mp3buf.length > 0) {
      mp3Data.push(mp3buf);
    }

    // 7. 下載真正的 MP3 檔案
    const blob = new Blob(mp3Data, { type: 'audio/mp3' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${track.title}.mp3`;
    a.click();
    URL.revokeObjectURL(url);

    guideStatus.textContent = `✅ [${track.title}] 高品質 MP3 離線合成並下載完成！`;

  } catch (error) {
    console.error("離線轉檔錯誤:", error);
    guideStatus.textContent = `❌ 轉檔錯誤: ${error.message}`;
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
    // 移除所有卡片的播放狀態樣式
    document.querySelectorAll('.track-card').forEach(card => {
      card.classList.remove('playing');
    });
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

  // 背景預先載入 Eddyflux Crate 鼓組樣品，防止第一首播放時發生 "sound not found" 的警告
  try {
    if (typeof window.samples === 'function') {
      window.samples('github:eddyflux/crate');
    }
  } catch(e) {
    console.warn("背景預載樣品失敗:", e);
  }

  // 背景預先載入 Soundfonts JS 檔案以進入瀏覽器快取，消除 first trigger 的 timing-gap 警告
  try {
    const soundfontBase = 'https://cdn.jsdelivr.net/gh/felixroos/webaudiofontdata/sound';
    const fontsToPreload = [
      '0040_FluidR3_GM_sf2_file.js',
      '0320_JCLive_sf2_file.js',
      '0040_JCLive_sf2_file.js'
    ];
    fontsToPreload.forEach(file => {
      fetch(`${soundfontBase}/${file}`).catch(() => {});
    });
  } catch(e) {
    console.warn("背景預載音色庫失敗:", e);
  }
}

initCatalog();

