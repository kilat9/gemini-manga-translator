// ==========================================
// 1. SMART PRE-FILL & AUTO-DETECT
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  let autoTrigger = false;
  
  if (urlParams.has('base')) {
    document.getElementById('baseUrl').value = urlParams.get('base');
    autoTrigger = true; 
  }
  if (urlParams.has('ext')) {
    document.getElementById('ext').value = urlParams.get('ext');
  }
  if (urlParams.has('title')) {
    document.getElementById('chapterName').value = urlParams.get('title');
  }

  // Auto-click the detect button if we successfully grabbed a URL
  if (autoTrigger) {
    setTimeout(() => {
      const detectBtn = document.getElementById('autoDetectBtn');
      if (detectBtn) detectBtn.click();
    }, 100); // Slight delay ensures the UI is fully loaded first
  }
});

// ==========================================
// 2. API KEY MANAGEMENT
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
  // Load the key if it already exists
  const storedData = await chrome.storage.local.get('geminiApiKey');
  if (storedData.geminiApiKey) {
    document.getElementById('apiKeyInput').value = storedData.geminiApiKey;
  }
});

// Save the key when the button is clicked
document.getElementById('saveKeyBtn').addEventListener('click', async () => {
  const key = document.getElementById('apiKeyInput').value.trim();
  if (key) {
    await chrome.storage.local.set({ geminiApiKey: key });
    const status = document.getElementById('keyStatus');
    status.textContent = "✓ Saved!";
    setTimeout(() => status.textContent = "", 3000);
  } else {
    alert("Please enter a valid API key.");
  }
});

document.getElementById('autoDetectBtn').addEventListener('click', async () => {
  let baseUrl = document.getElementById('baseUrl').value.trim();
  const ext = document.getElementById('ext').value.trim();
  if (!baseUrl) return alert("Base URL required!");
  if (!baseUrl.endsWith('/')) baseUrl += '/';
  
  const check = (url) => new Promise(r => {
    const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = url;
  });

  let low = 1, high = 200, max = 1;
  while (low <= high) {
    let mid = Math.floor((low + high) / 2);
    if (await check(`${baseUrl}${mid}${ext}`)) { max = mid; low = mid + 1; }
    else high = mid - 1;
  }
  document.getElementById('endPage').value = max;
});

document.getElementById('startBatchBtn').addEventListener('click', async () => {
  const folderName = document.getElementById('folderName').value.trim() || "Manga";
  const chapterName = document.getElementById('chapterName').value.trim() || "Untitled";
  // ... the rest of the variables (baseUrl, startPage, etc.)
  let baseUrl = document.getElementById('baseUrl').value.trim();
  const startPage = parseInt(document.getElementById('startPage').value) || 1;
  const endPage = parseInt(document.getElementById('endPage').value);
  const ext = document.getElementById('ext').value.trim();

  const statusDiv = document.getElementById('status');
  const progressBar = document.getElementById('progressBar');
  const percentText = document.getElementById('percentText');
  const progressContainer = document.getElementById('progressContainer');
  const btn = document.getElementById('startBatchBtn');
  const keyData = await chrome.storage.local.get('geminiApiKey');
  if (!keyData.geminiApiKey) {
    alert("⚠️ Please enter and save your Gemini API Key at the top before starting a batch!");
    return;
  }

  if (!baseUrl || !endPage || startPage > endPage) {
    alert("Please ensure valid Base URL and Page Range.");
    return;
  }
  if (!baseUrl.endsWith('/')) baseUrl += '/';

  btn.disabled = true;
  progressContainer.style.display = 'block';
  progressBar.style.width = '0%';
  percentText.innerText = '0%';
  statusDiv.innerHTML = `<b>🚀 Processing ${chapterName} (Pages ${startPage}-${endPage})...</b><br>`;

  // ⏱️ 1. START THE CLOCK
  const startTime = performance.now();

  let savedProgress = await chrome.storage.local.get([chapterName]);
  let allResults = savedProgress[chapterName] || [];

  let pagesToProcess = [];
  for (let i = startPage; i <= endPage; i++) {
    const expectedUrl = `${baseUrl}${i}${ext}`;
    const isCached = allResults.some(r => r.page === i && r.success && r.url === expectedUrl);

    if (!isCached) {
      pagesToProcess.push(i);
    } else {
      statusDiv.innerHTML += `⚡ Page ${i} loaded from cache.<br>`;
    }
  }

  const CONCURRENCY_LIMIT = 6; // Max pages to translate at the exact same time
  const MAX_RETRIES = 2;
  const totalTarget = endPage - startPage + 1;

  let currentProgress = allResults.filter(r => r.page >= startPage && r.page <= endPage).length;

  // --- THE SLIDING WINDOW ENGINE ---
  const activeTasks = new Set();

  for (const pageNum of pagesToProcess) {
    // 1. Create a self-contained translation task
    const task = (async () => {
      const imageUrl = `${baseUrl}${pageNum}${ext}`;
      let attempt = 0;
      let success = false;
      let resData = null;

      while (attempt <= MAX_RETRIES && !success) {
        try {
          const res = await chrome.runtime.sendMessage({ action: "translateImage", imageUrl: imageUrl });
          if (res && res.success) {
            success = true;
            resData = res.translationData;
          } else {
            attempt++;
            if (attempt <= MAX_RETRIES) statusDiv.innerHTML += `⚠️ Page ${pageNum} timeout. Retrying (${attempt}/${MAX_RETRIES})...<br>`;
          }
        } catch (e) {
          attempt++;
        }
      }

      allResults = allResults.filter(r => r.page !== pageNum);
      allResults.push({ page: pageNum, url: imageUrl, success: success, data: resData });
      await chrome.storage.local.set({ [chapterName]: allResults });

      currentProgress++;
      const pct = Math.round((currentProgress / totalTarget) * 100);
      progressBar.style.width = pct + '%';
      percentText.innerText = pct + '%';

      statusDiv.innerHTML += success ? `✅ Page ${pageNum} translated<br>` : `❌ Page ${pageNum} completely failed<br>`;
      statusDiv.scrollTop = statusDiv.scrollHeight;
    })();

    // 2. Add it to our active queue
    activeTasks.add(task);

    // 3. The exact millisecond it finishes, remove it from the queue
    task.finally(() => activeTasks.delete(task));

    // 4. If our queue is full, wait for ANY single task to finish before moving on
    if (activeTasks.size >= CONCURRENCY_LIMIT) {
      await Promise.race(activeTasks);
    }
  }

  // Wait for the final few pages to finish wrapping up
  await Promise.all(activeTasks);

  let finalRunResults = allResults.filter(r => r.page >= startPage && r.page <= endPage);
  finalRunResults.sort((a, b) => a.page - b.page);

  saveFinalReader(finalRunResults, chapterName, folderName);

  // ⏱️ 2. STOP THE CLOCK & CALCULATE TIME
  const endTime = performance.now();
  const totalSeconds = ((endTime - startTime) / 1000).toFixed(1);

  let timeString = `${totalSeconds} seconds`;
  if (totalSeconds > 60) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = (totalSeconds % 60).toFixed(0);
    timeString = `${mins}m ${secs}s`;
  }

  btn.disabled = false;
  statusDiv.innerHTML += `<br><b>🎉 DONE! Chapter saved in ${timeString}.</b>`;
  statusDiv.scrollTop = statusDiv.scrollHeight;
});

// --- TIGHT & BOLD LAYOUT ENGINE (No Changes Needed Here) ---
function saveFinalReader(results, name, folder) {
  let htmlBody = "";
  
  // The invisible handles we inject into every bubble
  const resizers = `<div class="resizer nw"></div><div class="resizer n"></div><div class="resizer ne"></div><div class="resizer e"></div><div class="resizer se"></div><div class="resizer s"></div><div class="resizer sw"></div><div class="resizer w"></div>`;

  results.forEach(res => {
    htmlBody += `<div class="page-container"><img class="manga-img" src="${res.url}">`;
    
    if (res.success && Array.isArray(res.data)) {
      const cleanData = res.data.filter((item, index) => {
        if (!item || !item.box || item.box.length < 4) return false;
        return !res.data.some((other, otherIndex) => {
          if (index === otherIndex || !other || !other.box || other.box.length < 4) return false;
          const [y1, x1, y2, x2] = item.box; const [oy1, ox1, oy2, ox2] = other.box;
          const intersectX = Math.max(0, Math.min(x2, ox2) - Math.max(x1, ox1));
          const intersectY = Math.max(0, Math.min(y2, oy2) - Math.max(y1, oy1));
          const overlapArea = intersectX * intersectY;
          const myArea = (x2 - x1) * (y2 - y1);
          if (myArea > 0 && (overlapArea / myArea) > 0.6) {
            if (item.type === other.type || (item.type === 'bubble' && other.type === 'floating')) {
              const myText = item.englishTranslation || item.translation || item.text || "";
              const otherText = other.englishTranslation || other.translation || other.text || "";
              return myText.length < otherText.length;
            }
          }
          return false;
        });
      });

      cleanData.forEach(item => {
        const [ymin, xmin, ymax, xmax] = item.box.map(Math.floor);
        let h = (ymax - ymin) / 10; let w = (xmax - xmin) / 10;
        let top = ymin / 10; let left = xmin / 10;

        const translatedText = item.englishTranslation || item.translation || item.text || item.english || "⚠️ Missed";
        
        let isVertical = item.type === 'vertical' || (item.type !== 'bubble' && h > w * 2.5 && (left < 6 || left + w > 94));
        let isTitle = item.type === 'title' || (!isVertical && item.type !== 'bubble' && (w > 35 || h > 35)); 
        const isSFX = item.type === 'sfx' || (!isVertical && item.type !== 'bubble' && translatedText.length < 8);
        const isEdge = (left < 10 || left + w > 90) && item.type !== 'bubble' && !isTitle && !isVertical && w < 15;

        let padY = 1; let padX = 1.5;
        h += padY * 2; w += padX * 2; top -= padY; left -= padX;

        if (isVertical) { w += Math.max(3, w * 0.4); left -= Math.max(1.5, w * 0.2); } 
        else if (isEdge) { w = Math.max(12, Math.min(w, 22)); if (left > 50) left = 98 - w; if (left <= 50) left = 2; } 
        else if (item.type === 'bubble') {
          if (h > w * 1.1) { let diff = Math.min(Math.max(w, h * 0.85) - w, 4); w += diff; left -= (diff / 2); }
        } else if (isTitle || item.type === 'floating') {
          if (h > w * 1.2) { let targetWidth = Math.max(w + 8, h * 0.80); w = targetWidth; left -= ((targetWidth - w) / 2); }
        }

        if (w < 4) { w = 6; left -= 1; }
        if (h < 3) { h = 4; top -= 1; }

        let fontSize = Math.max(11, Math.min(20, w * 1.5)); 
        if (translatedText.length > 35) fontSize = Math.max(10, Math.min(14, w * 1.3)); 
        if (isTitle) fontSize = Math.max(14, Math.min(24, w * 1.1)); 
        if (isVertical) fontSize = Math.max(12, Math.min(16, w * 1.5));

        let typeClass = 'type-bubble main-t';
        if (isTitle) typeClass = 'type-title';
        else if (isVertical) typeClass = 'type-vertical';
        else if (isSFX) typeClass = 'type-sfx';
        else if (isEdge) typeClass = 'type-edge';
        else if (item.type === 'floating') typeClass = 'type-float main-t';

        const fontMap = {
          'regular': "'Comic Neue', cursive",
          'bold': "'Bangers', cursive",
          'handwritten': "'Caveat', cursive",
          'serif': "'Crimson Text', serif"
        };
        const activeFont = fontMap[item.fontStyle] || fontMap['regular'];

        htmlBody += `<div class="overlay ${typeClass}" style="top:${top}%; left:${left}%; width:${w}%; height:${h}%; font-size:${fontSize}px; font-family:${activeFont};">` +
          resizers + `<div class="eraser"></div><div class="content"><span>${translatedText}</span></div></div>`;
      });
    }
    htmlBody += `</div>`;
  });

  const finalHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${name}</title>
    <link href="https://fonts.googleapis.com/css2?family=Bangers&family=Caveat:wght@700&family=Comic+Neue:wght@700&family=Crimson+Text:ital,wght@0,700;1,700&display=swap" rel="stylesheet">
    <style>
      body { background: #121212; text-align: center; margin: 0; padding: 75px 20px 140px 20px; font-family: 'Comic Neue', cursive; overflow-x: hidden; }
      #controls { position: fixed; top: 0; left: 0; right: 0; background: #222; padding: 12px; z-index: 9999; display: flex; justify-content: center; gap: 15px; color: white; border-bottom: 2px solid #4285f4; font-family: 'Segoe UI', sans-serif; }
      button { padding: 8px 15px; cursor: pointer; border-radius: 4px; border: none; font-weight: bold; background: #444; color: white; transition: 0.2s; }
      button:hover { filter: brightness(1.2); }
      button.on { background: #34a853; }
      #bt3 { background: #fbbc05; color: black; }

      .page-container { position: relative; display: block; margin: 0 auto 40px; max-width: 850px; background: white; box-shadow: 0 4px 15px rgba(0,0,0,0.5); }
      .manga-img { display: block; width: 100%; height: auto; margin: 0; padding: 0; user-select: none; pointer-events: none; }
      
      .overlay { position: absolute; display: flex; align-items: center; justify-content: center; transition: opacity 0.2s; }
      .content { position: relative; z-index: 2; display: flex; align-items: center; justify-content: center; text-align: center; font-weight: 800; line-height: 1.1; color: black; width: 100%; height: 100%; pointer-events: none; }
      .content span { max-width: 95%; max-height: 95%; word-wrap: break-word; overflow-y: auto; padding: 2px; }
      .content span::-webkit-scrollbar { display: none; }

      .eraser { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; background: #fff; pointer-events: none; }
      .type-bubble .eraser { border-radius: 50%; box-shadow: 0 0 4px 2px #fff; }
      .type-float .eraser { border-radius: 8px; box-shadow: 0 0 4px 2px #fff; }
      .type-float .content span { background: transparent; padding: 0; }
      .type-sfx .eraser, .type-edge .eraser, .type-title .eraser, .type-vertical .eraser { display: none; } 

      .type-vertical { opacity: 0; z-index: 100; }
      .type-vertical .content { height: 100%; width: 100%; color: white; background: rgba(0,0,0,0.85); border-radius: 6px; border: 1px solid #555; }
      .type-title { opacity: 0; z-index: 100; }
      .type-title .content { height: 100%; width: 100%; color: #fff; background: rgba(0,0,0,0.85); border-radius: 8px; border: 1px solid #555; }
      .type-edge { opacity: 0; z-index: 100; }
      .type-edge .content { height: 100%; width: 100%; color: white; background: rgba(0,0,0,0.85); border-left: 3px solid #ffeb3b; }
      .type-sfx { opacity: 0; z-index: 100; }
      .type-sfx .content span { color: #ffeb3b; text-shadow: 2px 2px 4px #000; font-style: italic; background: rgba(0,0,0,0.6); }

      .type-vertical:hover, .type-vertical.edit-active, 
      .type-title:hover, .type-title.edit-active, 
      .type-edge:hover, .type-edge.edit-active, 
      .type-sfx:hover, .type-sfx.edit-active { opacity: 1; }

      body.h-mode .main-t { opacity: 0; }
      body.h-mode .main-t:hover, body.h-mode .main-t.edit-active { opacity: 1; }
      body.hide-all .overlay { display: none !important; }

      /* Visual Toolbox & Resizer Handles */
      body.edit-mode .overlay { cursor: grab; outline: 2px dashed rgba(66,133,244,0.4); pointer-events: auto !important; opacity: 1 !important; }
      body.edit-mode .overlay:active { cursor: grabbing; }
      body.edit-mode .overlay.edit-active { outline: 3px solid #4285f4; box-shadow: 0 0 15px rgba(66,133,244,0.8); z-index: 9999 !important; background: rgba(66,133,244,0.15); }
      body.edit-mode .page-container { cursor: crosshair; }
      
      .resizer { position: absolute; width: 12px; height: 12px; background: white; border: 2px solid #4285f4; border-radius: 50%; display: none; z-index: 10; }
      body.edit-mode .overlay.edit-active .resizer { display: block; }
      
      .resizer.nw { top: -6px; left: -6px; cursor: nwse-resize; }
      .resizer.n  { top: -6px; left: calc(50% - 6px); cursor: ns-resize; }
      .resizer.ne { top: -6px; right: -6px; cursor: nesw-resize; }
      .resizer.e  { top: calc(50% - 6px); right: -6px; cursor: ew-resize; }
      .resizer.se { bottom: -6px; right: -6px; cursor: nwse-resize; }
      .resizer.s  { bottom: -6px; left: calc(50% - 6px); cursor: ns-resize; }
      .resizer.sw { bottom: -6px; left: -6px; cursor: nesw-resize; }
      .resizer.w  { top: calc(50% - 6px); left: -6px; cursor: ew-resize; }

      #editToolbox {
        position: fixed; bottom: 15px; left: 50%; transform: translateX(-50%);
        background: #1e1e1e; border: 2px solid #4285f4; border-radius: 12px;
        padding: 12px 20px; display: none; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap; max-width: 800px;
        z-index: 10000; box-shadow: 0 10px 30px rgba(0,0,0,0.8); font-family: 'Segoe UI', sans-serif;
      }
      .tb-group { display: flex; align-items: center; gap: 6px; border-right: 1px solid #444; padding-right: 12px; }
      .tb-group:last-child { border-right: none; padding-right: 0; }
      .tb-label { color: #aaa; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; margin-right: 2px; font-weight: bold; }
      .tb-btn { background: #333; border: 1px solid #555; color: white; width: 32px; height: 32px; border-radius: 6px; font-weight: bold; font-size: 15px; display: flex; align-items: center; justify-content: center; padding: 0; }
      .tb-btn:hover { background: #4285f4; border-color: #4285f4; }
      .tb-btn:active { transform: scale(0.95); }
      .tb-input { background: #333; border: 1px solid #555; color: white; border-radius: 4px; padding: 6px; font-family: inherit; font-size: 13px; outline: none; }
      .tb-input:focus { border-color: #4285f4; }
      .tb-color { padding: 0; height: 30px; width: 34px; cursor: pointer; border: 1px solid #555; border-radius: 4px; background: #333; }
      .tb-hint { flex-basis: 100%; text-align: center; color: #888; font-size: 11px; margin-top: 2px; font-weight: bold; }
    </style>
  </head>
  <body>
    <div id="controls">
      <strong>${name}</strong>
      <button id="bt1" onclick="t1()">👁 Toggle All</button>
      <button id="bt2" onclick="t2()">🖱 Hover Mode</button>
      <button id="btEdit" onclick="toggleEditMode()" title="Double-click to add. Drag handles to resize!">🔧 Edit Mode</button>
      <button id="bt3" onclick="saveEdits()">💾 Save Layout</button>
    </div>

    <div id="editToolbox">
      <div class="tb-group">
        <span class="tb-label">Text</span>
        <textarea id="tbText" class="tb-input" style="width: 180px; height: 18px; resize: none;"></textarea>
      </div>
      <div class="tb-group">
        <span class="tb-label">Type</span>
        <select id="tbType" class="tb-input" style="width: 90px;">
          <option value="type-bubble">Bubble</option>
          <option value="type-float">Floating</option>
          <option value="type-vertical">Vertical</option>
          <option value="type-title">Title</option>
          <option value="type-edge">Edge</option>
          <option value="type-sfx">SFX</option>
        </select>
      </div>
      <div class="tb-group">
        <span class="tb-label">Font</span>
        <select id="tbFont" class="tb-input" style="width: 90px;">
          <option value="'Comic Neue', cursive">Regular</option>
          <option value="'Bangers', cursive">Impact</option>
          <option value="'Caveat', cursive">Handwritten</option>
          <option value="'Crimson Text', serif">Serif</option>
        </select>
      </div>
      <div class="tb-group">
        <span class="tb-label">Color</span>
        <input type="color" id="tbColor" class="tb-color" value="#000000">
      </div>
      
      <div style="margin-left: auto; display: flex; gap: 8px;">
        <button class="tb-btn" style="background:#ea4335; border-color:#ea4335;" onclick="deleteActiveBubble()" title="Delete Bubble">🗑️</button>
        <button class="tb-btn" style="background:#555; border-color:#555;" onclick="closeToolbox()" title="Close Toolbox">✖</button>
      </div>

      <div style="flex-basis: 100%; height: 0;"></div> 
      
      <div class="tb-group" style="border-right: none;">
        <span class="tb-label">Font Size</span>
        <button class="tb-btn" onclick="mod('fontSize', -0.5)">A-</button>
        <button class="tb-btn" onclick="mod('fontSize', 0.5)">A+</button>
      </div>
      
      <div class="tb-hint">💡 Pro Tip: Grab the blue corner points to resize, drag the center to move, press 'Delete' to erase!</div>
    </div>

    ${htmlBody}
    
    <script>
      function t1(){ document.body.classList.toggle('hide-all'); document.getElementById('bt1').classList.toggle('on'); }
      function t2(){ document.body.classList.toggle('h-mode'); document.getElementById('bt2').classList.toggle('on'); }
      
      let editMode = false;
      let activeEl = null;
      const toolbox = document.getElementById('editToolbox');
      
      // Drag & Resize State Variables
      let isDragging = false;
      let isResizing = false;
      let resizeDir = '';
      let dragStartX, dragStartY, initialTop, initialLeft, initialWidth, initialHeight, activeContainer;
      let hasDragged = false; 

      const tbText = document.getElementById('tbText');
      const tbType = document.getElementById('tbType');
      const tbColor = document.getElementById('tbColor');
      const tbFont = document.getElementById('tbFont');

      function toggleEditMode() {
        editMode = !editMode;
        document.body.classList.toggle('edit-mode', editMode);
        document.getElementById('btEdit').classList.toggle('on', editMode);
        if(!editMode) closeToolbox();
      }

      function closeToolbox() {
        if(activeEl) {
            activeEl.classList.remove('edit-active');
            activeEl.style.transition = ''; 
        }
        activeEl = null;
        toolbox.style.display = 'none';
      }

      function deleteActiveBubble() {
        if (activeEl) {
          activeEl.remove();
          closeToolbox();
        }
      }

      document.addEventListener('keydown', (e) => {
        if (!editMode || !activeEl) return;
        if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
        if (e.key === 'Delete') {
          deleteActiveBubble();
        }
      });

      function selectAndBindDrag(el) {
        el.addEventListener('mousedown', (e) => {
          if(!editMode) return;
          e.preventDefault(); 
          e.stopPropagation();

          if(activeEl !== el) {
            if(activeEl) activeEl.classList.remove('edit-active');
            activeEl = el;
            activeEl.classList.add('edit-active');
            
            const spanEl = activeEl.querySelector('.content span');
            tbText.value = spanEl.innerText;
            const types = ['type-bubble', 'type-float', 'type-vertical', 'type-title', 'type-edge', 'type-sfx'];
            tbType.value = types.find(t => activeEl.classList.contains(t)) || 'type-bubble';
            const rgbColor = spanEl.style.color || window.getComputedStyle(spanEl).color;
            tbColor.value = rgbToHex(rgbColor) || '#000000';
            tbFont.value = (activeEl.style.fontFamily || "'Comic Neue', cursive").replace(/"/g, "'");

            toolbox.style.display = 'flex'; 
          }

          hasDragged = false;
          dragStartX = e.clientX;
          dragStartY = e.clientY;
          initialLeft = parseFloat(activeEl.style.left) || 0;
          initialTop = parseFloat(activeEl.style.top) || 0;
          initialWidth = parseFloat(activeEl.style.width) || 0;
          initialHeight = parseFloat(activeEl.style.height) || 0;
          activeContainer = activeEl.closest('.page-container');
          
          activeEl.style.transition = 'none';

          // Check if we clicked a handle or the box body
          if (e.target.classList.contains('resizer')) {
            isResizing = true;
            resizeDir = e.target.classList[1]; // grabs 'nw', 'se', etc.
          } else {
            isDragging = true;
          }
        });
      }

      document.querySelectorAll('.overlay').forEach(selectAndBindDrag);

      document.addEventListener('mousemove', (e) => {
        if(!activeEl || !activeContainer) return;
        if(!isDragging && !isResizing) return;
        
        hasDragged = true;

        const deltaX = e.clientX - dragStartX;
        const deltaY = e.clientY - dragStartY;

        const rect = activeContainer.getBoundingClientRect();
        const percentX = (deltaX / rect.width) * 100;
        const percentY = (deltaY / rect.height) * 100;

        if (isResizing) {
          let newLeft = initialLeft, newTop = initialTop;
          let newWidth = initialWidth, newHeight = initialHeight;

          if (resizeDir.includes('w')) { newLeft += percentX; newWidth -= percentX; }
          if (resizeDir.includes('e')) { newWidth += percentX; }
          if (resizeDir.includes('n')) { newTop += percentY; newHeight -= percentY; }
          if (resizeDir.includes('s')) { newHeight += percentY; }

          // Prevent boxes from collapsing inside out
          if (newWidth > 1) {
            activeEl.style.left = newLeft + '%';
            activeEl.style.width = newWidth + '%';
          }
          if (newHeight > 1) {
            activeEl.style.top = newTop + '%';
            activeEl.style.height = newHeight + '%';
          }
        } else if (isDragging) {
          activeEl.style.left = (initialLeft + percentX) + '%';
          activeEl.style.top = (initialTop + percentY) + '%';
        }
      });

      document.addEventListener('mouseup', () => {
        if((isDragging || isResizing) && activeEl) {
          isDragging = false;
          isResizing = false;
          activeEl.style.transition = 'opacity 0.2s';
        }
      });

      document.querySelectorAll('.page-container').forEach(container => {
        container.addEventListener('dblclick', (e) => {
          if(!editMode) return;
          if(e.target.closest('.overlay')) return;

          const rect = container.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 100;
          const y = ((e.clientY - rect.top) / rect.height) * 100;

          const newBubble = document.createElement('div');
          newBubble.className = 'overlay type-bubble main-t';
          newBubble.style.top = (y - 3) + '%';
          newBubble.style.left = (x - 8) + '%';
          newBubble.style.width = '16%';
          newBubble.style.height = '6%';
          newBubble.style.fontSize = '16px';
          newBubble.style.fontFamily = "'Comic Neue', cursive";
          
          const resizersHTML = \`<div class="resizer nw"></div><div class="resizer n"></div><div class="resizer ne"></div><div class="resizer e"></div><div class="resizer se"></div><div class="resizer s"></div><div class="resizer sw"></div><div class="resizer w"></div>\`;
          
          newBubble.innerHTML = resizersHTML + '<div class="eraser"></div><div class="content"><span style="color: #000000;">New Text</span></div>';
          
          container.appendChild(newBubble);
          selectAndBindDrag(newBubble);
          
          const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
          newBubble.dispatchEvent(event);
          document.dispatchEvent(new MouseEvent('mouseup')); 
        });
      });

      function rgbToHex(rgb) {
        let a = rgb.split("(")[1]?.split(")")[0].split(",");
        if(!a) return '#000000';
        return "#" + a.map(x => {
          x = parseInt(x).toString(16);
          return (x.length === 1) ? "0"+x : x;
        }).join("");
      }

      tbText.addEventListener('input', (e) => {
        if(activeEl) activeEl.querySelector('.content span').innerText = e.target.value;
      });

      tbType.addEventListener('change', (e) => {
        if(!activeEl) return;
        const types = ['type-bubble', 'type-float', 'type-vertical', 'type-title', 'type-edge', 'type-sfx'];
        activeEl.classList.remove(...types, 'main-t');
        activeEl.classList.add(e.target.value);
        if(['type-bubble', 'type-float'].includes(e.target.value)) activeEl.classList.add('main-t');
      });

      tbColor.addEventListener('input', (e) => {
        if(activeEl) activeEl.querySelector('.content span').style.color = e.target.value;
      });

      tbFont.addEventListener('change', (e) => {
        if(activeEl) activeEl.style.fontFamily = e.target.value;
      });

      document.body.addEventListener('click', (e) => {
        if(hasDragged) {
          hasDragged = false; 
          return;
        }
        if(editMode && !e.target.closest('.overlay') && !e.target.closest('#editToolbox') && !e.target.closest('#controls')) {
          closeToolbox();
        }
      });

      function mod(prop, amt) {
        if(!activeEl) return;
        let val = parseFloat(activeEl.style[prop]);
        activeEl.style[prop] = (val + amt) + (prop === 'fontSize' ? 'px' : '%');
      }

      async function saveEdits() {
        closeToolbox();
        if(editMode) toggleEditMode();
        
        document.body.classList.remove('edit-mode');
        
        const docClone = document.documentElement.cloneNode(true);
        const htmlContent = "<!DOCTYPE html>\\n" + docClone.outerHTML;
        
        try {
          if (window.showSaveFilePicker) {
            const handle = await window.showSaveFilePicker({
              suggestedName: document.title + '.html',
              types: [{ description: 'HTML Document', accept: { 'text/html': ['.html'] } }]
            });
            
            const writable = await handle.createWritable();
            await writable.write(htmlContent);
            await writable.close();
            
            const saveBtn = document.getElementById('bt3');
            const originalText = saveBtn.innerText;
            saveBtn.innerText = '✅ Saved!';
            saveBtn.style.background = '#34a853';
            saveBtn.style.color = 'white';
            
            setTimeout(() => {
              saveBtn.innerText = originalText;
              saveBtn.style.background = '#fbbc05';
              saveBtn.style.color = 'black';
            }, 2000);
            
          } else {
            const blob = new Blob([htmlContent], {type: 'text/html'});
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = document.title + '.html'; 
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          }
        } catch (err) {
          console.log("Save cancelled.");
        }
      }
    </script>
  </body></html>`;

  const blob = new Blob([finalHtml], { type: "text/html" });
  chrome.downloads.download({ url: URL.createObjectURL(blob), filename: `${folder}/${name}.html`, saveAs: false });
}

// --- CLEAR CACHE SYSTEM ---
document.getElementById('clearCacheBtn').addEventListener('click', async () => {
  const chapterName = document.getElementById('chapterName').value.trim();
  const statusDiv = document.getElementById('status');

  if (!chapterName) {
    alert("Please enter a Chapter Name first so I know which memory to wipe!");
    return;
  }

  // A quick safety check so you don't accidentally delete a 50-page run!
  const isConfirmed = confirm(`Are you sure you want to delete the saved progress for "${chapterName}"?`);

  if (isConfirmed) {
    // This tells Chrome to completely erase the data linked to this specific chapter
    await chrome.storage.local.remove(chapterName);

    // Give visual feedback in the status window
    if (statusDiv) {
      statusDiv.innerHTML += `<br><b>🗑️ Memory completely wiped for "${chapterName}". Ready for a fresh test run!</b><br>`;
      statusDiv.scrollTop = statusDiv.scrollHeight;
    } else {
      alert(`Cache cleared for ${chapterName}!`);
    }
  }
});