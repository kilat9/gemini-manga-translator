function addTranslateButtons() {
  const images = document.querySelectorAll('img');

  images.forEach((img) => {
    if (img.dataset.hasGeminiButton || img.naturalWidth < 100) return;
    img.dataset.hasGeminiButton = "true";

    const parent = img.parentElement;
    if (window.getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }

    const btn = document.createElement('button');
    btn.innerText = "✨ Translate";
    btn.className = "gemini-translate-btn";
    parent.appendChild(btn);

    btn.onclick = (event) => {
      event.preventDefault();
      btn.innerText = "⏳ Translating...";
      btn.disabled = true;
      
      chrome.runtime.sendMessage(
        { action: "translateImage", imageUrl: img.src },
        (response) => {
          if (response && response.success) {
            btn.innerText = "✅ Translated";
            drawOverlays(parent, response.translationData);
          } else {
            btn.innerText = "❌ Error";
            console.error(response?.error);
          }
        }
      );
    };
  });
}

function drawOverlays(container, textArray) {
  textArray.forEach(item => {
    if (!item.box || !item.englishTranslation) return;

    // Gemini boxes are [ymin, xmin, ymax, xmax] from 0 to 1000.
    const [ymin, xmin, ymax, xmax] = item.box;

    // Convert to CSS percentages
    const top = (ymin / 10);
    const left = (xmin / 10);
    const height = ((ymax - ymin) / 10);
    const width = ((xmax - xmin) / 10);

    const overlay = document.createElement('div');
    overlay.className = 'manga-overlay-text';
    overlay.innerText = item.englishTranslation;

    // Apply the coordinates
    overlay.style.top = `${top}%`;
    overlay.style.left = `${left}%`;
    overlay.style.height = `${height}%`;
    overlay.style.width = `${width}%`;

    container.appendChild(overlay);
  });
}

window.addEventListener('load', addTranslateButtons);
setTimeout(addTranslateButtons, 3000);