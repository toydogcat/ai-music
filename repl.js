import { initStrudel, evaluate, hush } from '@strudel/web';
import { EditorView, basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { keymap } from '@codemirror/view';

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
        doc: "// 歡迎來到 Strudel REPL\n// 按 Ctrl + Enter 執行代碼\n\nsamples('github:strudel-music/strudel-samples/master/gm/strudel.json')\n\nsetcps(.5)\n\nn(\"c3 e3 g3\").s(\"gm_epiano1\").play()",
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
        // Use the github: prefix which handles CORS correctly both locally and on GitHub Pages
        await evaluate("samples('github:strudel-music/strudel-samples/master/gm/strudel.json')");
        log("REPL Ready. GM Soundbank Loaded.");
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
    // Note: To perfectly hook into Strudel's audio, we'd need to intercept its AudioContext.
    // For a simple local version, we can try to create an analyser if we have access to the stream.
    // Since Strudel is modular, this can be complex. For now, we'll implement a dummy animation
    // that responds to the "fact" that it's playing, or try to get the real data if possible.
    
    const ctx = visualizer.getContext('2d');
    const width = visualizer.width;
    const height = visualizer.height;
    
    function draw() {
        if (!isPlaying) {
            ctx.clearRect(0, 0, width, height);
            return;
        }
        
        requestAnimationFrame(draw);
        
        ctx.fillStyle = 'rgba(10, 10, 12, 0.2)';
        ctx.fillRect(0, 0, width, height);
        
        ctx.beginPath();
        ctx.strokeStyle = '#00f2ff';
        ctx.lineWidth = 2;
        
        for(let i=0; i<width; i+=5) {
            const h = Math.random() * height;
            ctx.moveTo(i, height/2 - h/2);
            ctx.lineTo(i, height/2 + h/2);
        }
        ctx.stroke();
    }
    
    draw();
}

// Initialize on load
window.addEventListener('DOMContentLoaded', init);
