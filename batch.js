

// --- SMART PRE-FILL ---
// Catches the data sent by background.js and fills the input boxes automatically
document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  let autoTrigger = false;

  if (urlParams.has('base')) {
    document.getElementById('baseUrl').value = urlParams.get('base');
    autoTrigger = true; // We got a URL, so we are clear to auto-detect!
  }
  if (urlParams.has('ext')) {
    document.getElementById('ext').value = urlParams.get('ext');
  }
  if (urlParams.has('title')) {
    document.getElementById('chapterName').value = urlParams.get('title');
  }

  // If the base URL was successfully filled, automatically click the detect button
  if (autoTrigger) {
    document.getElementById('autoDetectBtn').click();
  }
});

// --- DYNAMIC PAGE DETECTOR ---
document.getElementById('autoDetectBtn').addEventListener('click', async () => {
  let baseUrl = document.getElementById('baseUrl').value.trim();
  const ext = document.getElementById('ext').value.trim();
  const btn = document.getElementById('autoDetectBtn');
  const input = document.getElementById('endPage'); // Updated to endPage

  if (!baseUrl) {
    alert("Please enter a Base Folder URL first!");
    return;
  }
  if (!baseUrl.endsWith('/')) baseUrl += '/';

  btn.disabled = true;
  btn.innerText = "⏳ Detecting...";
  input.value = "";

  const imageExists = (url) => new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });

  let step = 10; let current = step;
  let highestFound = 1; let maxCeiling = 100;

  while (current <= maxCeiling) {
    if (await imageExists(`${baseUrl}${current}${ext}`)) {
      highestFound = current; current += step;
    } else {
      maxCeiling = current; break;
    }
  }

  let low = highestFound; let high = maxCeiling - 1;
  let exactMax = highestFound;

  while (low <= high) {
    let mid = Math.floor((low + high) / 2);
    if (await imageExists(`${baseUrl}${mid}${ext}`)) {
      exactMax = mid; low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  input.value = exactMax;
  btn.innerText = "🔍 Auto-Detect";
  btn.disabled = false;
});

// --- ROBUST BATCH TRANSLATOR ---
// --- ROBUST BATCH TRANSLATOR ---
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

        if (isVertical) {
          w += Math.max(3, w * 0.4); left -= Math.max(1.5, w * 0.2);
        } else if (isEdge) {
          w = Math.max(12, Math.min(w, 22));
          if (left > 50) left = 98 - w;
          if (left <= 50) left = 2;
        } else if (item.type === 'bubble') {
          if (h > w * 1.1) {
            let targetWidth = Math.max(w, h * 0.85);
            let diff = targetWidth - w;
            diff = Math.min(diff, 4);
            w += diff; left -= (diff / 2);
          }
        } else if (isTitle || item.type === 'floating') {
          if (h > w * 1.2) {
            let targetWidth = Math.max(w + 8, h * 0.80);
            let diff = targetWidth - w;
            w = targetWidth; left -= (diff / 2);
          }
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

        htmlBody += `<div class="overlay ${typeClass}" style="top:${top}%; left:${left}%; width:${w}%; height:${h}%; font-size:${fontSize}px;">` +
          `<div class="eraser"></div><div class="content"><span>${translatedText}</span></div></div>`;
      });
    }
    htmlBody += `</div>`;
  });

  const finalHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${name}</title>
    <link href="https://fonts.googleapis.com/css2?family=Comic+Neue:wght@700&display=swap" rel="stylesheet">
    <style>
      body { background: #121212; text-align: center; margin: 0; padding: 75px 20px 140px 20px; font-family: 'Comic Neue', cursive, sans-serif; overflow-x: hidden; }
      #controls { position: fixed; top: 0; left: 0; right: 0; background: #222; padding: 12px; z-index: 9999; display: flex; justify-content: center; gap: 15px; color: white; border-bottom: 2px solid #4285f4; font-family: 'Segoe UI', sans-serif; }
      button { padding: 8px 15px; cursor: pointer; border-radius: 4px; border: none; font-weight: bold; background: #444; color: white; transition: 0.2s; }
      button:hover { filter: brightness(1.2); }
      button.on { background: #34a853; }
      #bt3 { background: #fbbc05; color: black; }

      /* Manga and Overlays */
      .page-container { position: relative; display: block; margin: 0 auto 40px; max-width: 850px; background: white; box-shadow: 0 4px 15px rgba(0,0,0,0.5); }
      .manga-img { display: block; width: 100%; height: auto; margin: 0; padding: 0; user-select: none; }
      
      .overlay { position: absolute; display: flex; align-items: center; justify-content: center; transition: opacity 0.2s; }
      .content { position: relative; z-index: 2; display: flex; align-items: center; justify-content: center; text-align: center; font-weight: 800; line-height: 1.1; color: black; width: 100%; height: 100%; }
      .content span { max-width: 95%; max-height: 95%; word-wrap: break-word; overflow-y: auto; padding: 2px; }
      .content span::-webkit-scrollbar { display: none; }

      .eraser { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; background: #fff; }
      .type-bubble .eraser { border-radius: 50%; box-shadow: 0 0 4px 2px #fff; }
      .type-float .eraser { border-radius: 8px; box-shadow: 0 0 4px 2px #fff; }
      .type-float .content span { background: transparent; padding: 0; }
      .type-sfx .eraser, .type-edge .eraser, .type-title .eraser, .type-vertical .eraser { display: none; } 

      /* Specific Type Styling */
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

      /* --- VISUAL TOOLBOX EDITOR --- */
      body.edit-mode .overlay { cursor: pointer; outline: 2px dashed rgba(66,133,244,0.4); pointer-events: auto !important; opacity: 1 !important; }
      body.edit-mode .overlay.edit-active { outline: 3px solid #4285f4; box-shadow: 0 0 15px rgba(66,133,244,0.8); z-index: 9999 !important; background: rgba(66,133,244,0.15); }
      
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
      
      /* New Content Inputs */
      .tb-input { background: #333; border: 1px solid #555; color: white; border-radius: 4px; padding: 6px; font-family: inherit; font-size: 13px; outline: none; }
      .tb-input:focus { border-color: #4285f4; }
      .tb-color { padding: 0; height: 30px; width: 34px; cursor: pointer; border: 1px solid #555; border-radius: 4px; background: #333; }
    </style>
  </head>
  <body>
    <div id="controls">
      <strong>${name}</strong>
      <button id="bt1" onclick="t1()">👁 Toggle All</button>
      <button id="bt2" onclick="t2()">🖱 Hover Mode</button>
      <button id="btEdit" onclick="toggleEditMode()">🔧 Edit Mode</button>
      <button id="bt3" onclick="saveEdits()">💾 Save Layout</button>
    </div>

    <div id="editToolbox">
      <div class="tb-group">
        <span class="tb-label">Text</span>
        <textarea id="tbText" class="tb-input" style="width: 220px; height: 18px; resize: none;"></textarea>
      </div>
      <div class="tb-group">
        <span class="tb-label">Type</span>
        <select id="tbType" class="tb-input" style="width: 100px;">
          <option value="type-bubble">Bubble</option>
          <option value="type-float">Floating</option>
          <option value="type-vertical">Vertical</option>
          <option value="type-title">Title</option>
          <option value="type-edge">Edge</option>
          <option value="type-sfx">SFX</option>
        </select>
      </div>
      <div class="tb-group">
        <span class="tb-label">Color</span>
        <input type="color" id="tbColor" class="tb-color" value="#000000">
      </div>
      <button class="tb-btn" style="background:#ea4335; border-color:#ea4335; margin-left: auto;" onclick="closeToolbox()">✖</button>

      <div style="flex-basis: 100%; height: 0;"></div> <div class="tb-group">
        <span class="tb-label">Move</span>
        <button class="tb-btn" onclick="mod('top', -0.5)">↑</button>
        <button class="tb-btn" onclick="mod('top', 0.5)">↓</button>
        <button class="tb-btn" onclick="mod('left', -0.5)">←</button>
        <button class="tb-btn" onclick="mod('left', 0.5)">→</button>
      </div>
      <div class="tb-group">
        <span class="tb-label">Size</span>
        <button class="tb-btn" onclick="mod('height', -0.5)">↕-</button>
        <button class="tb-btn" onclick="mod('height', 0.5)">↕+</button>
        <button class="tb-btn" onclick="mod('width', -0.5)">↔-</button>
        <button class="tb-btn" onclick="mod('width', 0.5)">↔+</button>
      </div>
      <div class="tb-group" style="border-right: none;">
        <span class="tb-label">Font</span>
        <button class="tb-btn" onclick="mod('fontSize', -0.5)">A-</button>
        <button class="tb-btn" onclick="mod('fontSize', 0.5)">A+</button>
      </div>
    </div>

    ${htmlBody}
    
    <script>
      function t1(){ document.body.classList.toggle('hide-all'); document.getElementById('bt1').classList.toggle('on'); }
      function t2(){ document.body.classList.toggle('h-mode'); document.getElementById('bt2').classList.toggle('on'); }
      
      // --- VISUAL EDITOR LOGIC ---
      let editMode = false;
      let activeEl = null;
      const toolbox = document.getElementById('editToolbox');
      
      // Inputs
      const tbText = document.getElementById('tbText');
      const tbType = document.getElementById('tbType');
      const tbColor = document.getElementById('tbColor');

      function toggleEditMode() {
        editMode = !editMode;
        document.body.classList.toggle('edit-mode', editMode);
        document.getElementById('btEdit').classList.toggle('on', editMode);
        if(!editMode) closeToolbox();
      }

      function closeToolbox() {
        if(activeEl) activeEl.classList.remove('edit-active');
        activeEl = null;
        toolbox.style.display = 'none';
      }

      // 1. Select a box and populate tools
      document.querySelectorAll('.overlay').forEach(el => {
        el.addEventListener('click', (e) => {
          if(!editMode) return;
          e.stopPropagation();
          if(activeEl) activeEl.classList.remove('edit-active');
          activeEl = el;
          activeEl.classList.add('edit-active');
          
          // Populate Text
          const spanEl = activeEl.querySelector('.content span');
          tbText.value = spanEl.innerText;
          
          // Populate Type Dropdown
          const types = ['type-bubble', 'type-float', 'type-vertical', 'type-title', 'type-edge', 'type-sfx'];
          const currentType = types.find(t => activeEl.classList.contains(t)) || 'type-bubble';
          tbType.value = currentType;

          // Populate Color Picker (Convert RGB to Hex if needed, or default)
          const rgbColor = spanEl.style.color || window.getComputedStyle(spanEl).color;
          tbColor.value = rgbToHex(rgbColor) || '#000000';

          toolbox.style.display = 'flex'; 
        });
      });

      // Utility: Convert rgb(0,0,0) to #000000 for the color picker
      function rgbToHex(rgb) {
        let a = rgb.split("(")[1]?.split(")")[0].split(",");
        if(!a) return '#000000';
        return "#" + a.map(x => {
          x = parseInt(x).toString(16);
          return (x.length === 1) ? "0"+x : x;
        }).join("");
      }

      // 2. Real-time Listeners for Inputs
      tbText.addEventListener('input', (e) => {
        if(activeEl) activeEl.querySelector('.content span').innerText = e.target.value;
      });

      tbType.addEventListener('change', (e) => {
        if(!activeEl) return;
        const types = ['type-bubble', 'type-float', 'type-vertical', 'type-title', 'type-edge', 'type-sfx'];
        activeEl.classList.remove(...types, 'main-t');
        activeEl.classList.add(e.target.value);
        // Ensure standard text hides properly in hover mode
        if(['type-bubble', 'type-float'].includes(e.target.value)) activeEl.classList.add('main-t');
      });

      tbColor.addEventListener('input', (e) => {
        if(activeEl) activeEl.querySelector('.content span').style.color = e.target.value;
      });

      // Deselect if clicking the background
      document.body.addEventListener('click', (e) => {
        if(editMode && !e.target.closest('.overlay') && !e.target.closest('#editToolbox') && !e.target.closest('#controls')) {
          closeToolbox();
        }
      });

      // Layout modification buttons
      function mod(prop, amt) {
        if(!activeEl) return;
        let val = parseFloat(activeEl.style[prop]);
        activeEl.style[prop] = (val + amt) + (prop === 'fontSize' ? 'px' : '%');
      }

      // Save HTML
      function saveEdits() {
        closeToolbox();
        if(editMode) toggleEditMode();
        
        const docClone = document.documentElement.cloneNode(true);
        const htmlContent = "<!DOCTYPE html>\\n" + docClone.outerHTML;
        
        const blob = new Blob([htmlContent], {type: 'text/html'});
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = document.title + ' (Edited).html';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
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