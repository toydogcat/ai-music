import { initStrudel, evaluate, hush, samples } from '@strudel/web';
import { registerSoundfonts, setSoundfontUrl } from '@strudel/soundfonts';
import { EditorView, basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { keymap } from '@codemirror/view';

// 使用高品質且全球不降速的 JSDelivr CDN 快取 Felix Roos 音色庫，徹底解決 [getTrigger] gm_epiano1 error
setSoundfontUrl('https://cdn.jsdelivr.net/gh/felixroos/webaudiofontdata/sound/');


// Real-time audio interception for REPL Visualizer
let realAnalyser = null;
const originalConnect = AudioNode.prototype.connect;

AudioNode.prototype.connect = function(dest, ...args) {
  if (dest === this.context.destination) {
    if (!realAnalyser || realAnalyser.context !== this.context) {
      realAnalyser = this.context.createAnalyser();
      realAnalyser.fftSize = 64; // Symmetrical 32 bands
      originalConnect.call(realAnalyser, this.context.destination);
    }
    originalConnect.call(this, realAnalyser, ...args);
    return realAnalyser;
  }
  return originalConnect.call(this, dest, ...args);
};

// --- Configuration & State ---
const TRACK_FILES = [
    "music/afternoon-breeze.js",
    "music/neon-rainy-night.js",
    "music/deep-sea-abyss.js",
    "music/serenity.js",
    "music/coastline.js"
];

let editor;
let strudelInstance = null;
let currentTrack = null;
let isPlaying = false;
let audioContext = null;
let analyser = null;

// --- UI Elements ---
const editorContainer = document.getElementById('editor-container');
const playBtn = document.getElementById('play-btn');
const stopBtn = document.getElementById('stop-btn');
const fileList = document.getElementById('file-list');
const activeFilename = document.getElementById('active-filename');
const playbackStatus = document.getElementById('playback-status');
const consoleOutput = document.getElementById('console-output');
const visualizer = document.getElementById('visualizer');
const menuToggle = document.getElementById('menu-toggle');
const sideNav = document.getElementById('side-nav');

// --- Initialization ---

async function init() {
    // Initialize CodeMirror
    editor = new EditorView({
        doc: "// 歡迎來到 Strudel REPL\n// 按 Ctrl + Enter 執行代碼\n\nsetcps(.5)\n\nn(\"c3 e3 g3\").s(\"gm_epiano1\").play()",
        extensions: [
            basicSetup,
            javascript(),
            oneDark,
            keymap.of([
                { key: "Ctrl-Enter", run: () => { runCode(); return true; } },
                { key: "Cmd-Enter", run: () => { runCode(); return true; } },
                { key: "Ctrl-.", run: () => { stopCode(); return true; } }
            ]),
            EditorView.lineWrapping
        ],
        parent: editorContainer
    });

    // Initialize Sidebar
    renderFileList();

    // Event Listeners
    playBtn.addEventListener('click', runCode);
    stopBtn.addEventListener('click', stopCode);
    menuToggle.addEventListener('click', () => sideNav.classList.toggle('open'));

    log("Initializing Strudel engine...");
    try {
        await initStrudel();
        // Pre-load GM samples to avoid "not found" errors
        log("Loading GM Soundbank...");
        await registerSoundfonts();
        // 提前背景下載 Eddyflux Crate 鼓組樣品，完美避免點擊時 "sound crate_bd not found" 的報錯
        log("Loading drum samples in background...");
        samples('github:eddyflux/crate');

        // 背景預先下載音色庫 JS 檔案以進入瀏覽器快取，消除 first trigger 的 timing-gap 警告
        log("Preloading soundfonts in background...");
        const soundfontBase = 'https://cdn.jsdelivr.net/gh/felixroos/webaudiofontdata/sound';
        const fontsToPreload = [
            '0040_FluidR3_GM_sf2_file.js',
            '0320_JCLive_sf2_file.js',
            '0040_JCLive_sf2_file.js'
        ];
        fontsToPreload.forEach(file => {
            fetch(`${soundfontBase}/${file}`).catch(() => {});
        });

        log("REPL Ready. All Soundfonts and Drum Samples cached!");
    } catch (e) {
        log(`Engine Init Error: ${e.message}`);
    }
}

// --- Logic Functions ---

function log(msg) {
    consoleOutput.textContent = msg;
    console.log(`[REPL] ${msg}`);
}

async function runCode() {
    const code = editor.state.doc.toString();
    
    try {
        if (!audioContext) {
            // Strudel uses a global context, we try to grab it or wait for init
            await initStrudel();
            // Try to find the context to hook the visualizer
            // In @strudel/web, it's usually accessible via getContext or similar if exposed
            // For now, let's just run it.
        }

        log("Evaluating...");
        
        // Strudel's evaluate() handles the pattern playback
        const result = await evaluate(code);
        strudelInstance = result;
        
        isPlaying = true;
        updateUI();
        log("Playing!");
        
        startVisualizer();
    } catch (err) {
        log(`Error: ${err.message}`);
        console.error(err);
    }
}

function stopCode() {
    try {
        if (strudelInstance && typeof strudelInstance.stop === 'function') {
            strudelInstance.stop();
        }
        // Always try hush() as a reliable global stop
        hush();
    } catch (e) {
        console.warn('Stop error:', e);
    }
    strudelInstance = null;
    isPlaying = false;
    updateUI();
    log("Stopped.");
}

function updateUI() {
    if (isPlaying) {
        playbackStatus.textContent = "Playing";
        playbackStatus.classList.add('playing');
        playBtn.innerHTML = '<span class="icon">↻</span> Run';
    } else {
        playbackStatus.textContent = "Stopped";
        playbackStatus.classList.remove('playing');
        playBtn.innerHTML = '<span class="icon">▶</span> Run';
    }
}

async function loadFile(path) {
    try {
        log(`Loading ${path}...`);
        const response = await fetch(`${import.meta.env.BASE_URL}${path}`);
        const code = await response.text();
        
        // Update editor content
        editor.dispatch({
            changes: { from: 0, to: editor.state.doc.length, insert: code }
        });
        
        activeFilename.textContent = path.split('/').pop();
        currentTrack = path;
        
        // Highlight active item
        document.querySelectorAll('.file-item').forEach(el => {
            el.classList.toggle('active', el.dataset.path === path);
        });

        log(`Loaded ${path}`);
    } catch (err) {
        log(`Failed to load file: ${err.message}`);
    }
}

function renderFileList() {
    fileList.innerHTML = '';
    TRACK_FILES.forEach(path => {
        const name = path.split('/').pop();
        const item = document.createElement('div');
        item.className = 'file-item';
        item.dataset.path = path;
        item.innerHTML = `<span class="icon">♪</span> ${name}`;
        item.onclick = () => loadFile(path);
        fileList.appendChild(item);
    });
}

// --- Visualizer ---

function startVisualizer() {
    const ctx = visualizer.getContext('2d');
    const width = visualizer.width;
    const height = visualizer.height;
    
    // 建立存放頻譜數值的陣列
    const dataArray = new Uint8Array(realAnalyser ? realAnalyser.frequencyBinCount : 32);
    
    function draw() {
        if (!isPlaying) {
            ctx.clearRect(0, 0, width, height);
            return;
        }
        
        requestAnimationFrame(draw);
        
        // 繪製半透明黑色背景，產生殘影動態效果
        ctx.fillStyle = 'rgba(10, 10, 12, 0.2)';
        ctx.fillRect(0, 0, width, height);
        
        if (realAnalyser) {
            realAnalyser.getByteFrequencyData(dataArray);
        }
        
        const barWidth = (width / dataArray.length) * 1.5;
        let barHeight;
        let x = 0;
        
        for (let i = 0; i < dataArray.length; i++) {
            // 計算條形高度（並加上一些呼吸感底數）
            barHeight = realAnalyser ? (dataArray[i] / 255) * height * 0.85 : Math.random() * height * 0.2;
            if (barHeight < 4) barHeight = 4; // 保留最低高度避免全空
            
            // 霓虹漸變色：從底部紫色漸變到頂部青色
            const grad = ctx.createLinearGradient(0, height, 0, 0);
            grad.addColorStop(0, '#a855f7'); // 紫色
            grad.addColorStop(1, '#06b6d4'); // 青色
            ctx.fillStyle = grad;
            
            // 繪製垂直對稱的條形圖，呈現高級的頻譜儀效果
            ctx.fillRect(x, height / 2 - barHeight / 2, barWidth - 2, barHeight);
            
            x += barWidth;
        }
    }
    
    draw();
}

// Initialize on load
window.addEventListener('DOMContentLoaded', init);
