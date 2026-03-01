import { GEMINI_API_KEY } from './config.js';

chrome.action.onClicked.addListener(async (tab) => {
  let params = "";
  
  // Only inject if it's a real website (not a blank page or chrome settings page)
  if (tab.url && !tab.url.startsWith("chrome://")) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          // 1. Hunt for the manga image container (Works for Rawkuma and most standard themes)
          const selectors = [
            '#readerarea img', 
            '.reading-content img', 
            '.container-chapter-reader img', 
            '.page-break img', 
            'img.wp-manga-chapter-img'
          ];
          
          let imgNode = null;
          for (let sel of selectors) {
            imgNode = document.querySelector(sel);
            if (imgNode) break;
          }
          
          // Fallback: Just find the biggest image that looks like a manga page
          if (!imgNode) {
            imgNode = Array.from(document.querySelectorAll('img')).find(img => 
              img.width > 300 && (img.src || img.getAttribute('data-src')).match(/\/\d+[a-zA-Z_-]*\.(jpg|png|webp|jpeg)/i)
            );
          }

          if (!imgNode) return null;

          // 2. Bypass lazy-loading placeholders to get the real image link
          const actualSrc = imgNode.getAttribute('data-src') || imgNode.getAttribute('data-lazy-src') || imgNode.src;
          
          // 3. Split the URL (e.g., "https://site.com/01.jpg" -> Base: "https://site.com/", Ext: ".jpg")
          const match = actualSrc.match(/(.*\/)([^/]+?)(\.[a-zA-Z0-9]+)(?:\?.*)?$/);
          if (!match) return null;
          
          // 4. Try to grab a clean chapter name from the tab title
          let title = document.title.replace(/Read/i, '').split('-')[0].split('|')[0].trim();

          return { baseUrl: match[1], ext: match[3], title: title };
        }
      });
      
      // If we found the data, format it into URL parameters
      if (results && results[0] && results[0].result) {
        const data = results[0].result;
        params = `?base=${encodeURIComponent(data.baseUrl)}&ext=${encodeURIComponent(data.ext)}&title=${encodeURIComponent(data.title)}`;
      }
    } catch (e) {
      console.log("Extraction failed, opening blank panel.", e);
    }
  }
  
  // Open the batch page with the stolen data pre-loaded!
  chrome.tabs.create({
    url: chrome.runtime.getURL(`batch.html${params}`)
  });
});


chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "translateImage") {
    processImageWithGemini(request.imageUrl).then(sendResponse);
    return true; 
  }
});

async function processImageWithGemini(imageUrl) {
  try {
    const imageResponse = await fetch(imageUrl);
    const blob = await imageResponse.blob();
    
    // --- ON-THE-FLY COMPRESSION ENGINE ---
    // 1. Load the image into memory
    const bitmap = await createImageBitmap(blob);
    
    // 2. Calculate optimal dimensions (Cap at 1500px to keep text legible but file size tiny)
    const MAX_DIM = 1200;
    let width = bitmap.width;
    let height = bitmap.height;
    
    if (width > MAX_DIM || height > MAX_DIM) {
      if (width > height) {
        height = Math.floor(height * (MAX_DIM / width));
        width = MAX_DIM;
      } else {
        width = Math.floor(width * (MAX_DIM / height));
        height = MAX_DIM;
      }
    }

    // 3. Draw to an invisible background canvas and compress to high-efficiency JPEG
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);
    
    // Change the quality from 0.8 to 0.75
    const compressedBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
    
    // 4. Convert the new, tiny file to Base64
    const base64data = await new Promise(r => {
      const reader = new FileReader();
      reader.onloadend = () => r(reader.result.split(',')[1]);
      reader.readAsDataURL(compressedBlob);
    });
    // ------------------------------------

    const apiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: "Act as a professional Manga Typesetter. Translate ALL Japanese text to English.\n" +
              "CRITICAL INSTRUCTIONS:\n" +
              "1. ENGLISH ONLY: DO NOT output any Japanese characters.\n" +
              "2. EXACT BOX TARGETING: The bounding 'box' MUST perfectly cover the ORIGINAL Japanese characters. We use this box to erase the Japanese text. Do NOT place the box in empty white space. Target the Japanese text directly.\n" +
              "3. VISUAL CONTEXT FOR PRONOUNS: Japanese often omits pronouns. You MUST analyze the characters and artwork in the panel to infer the correct gender pronouns (e.g., use she/her for female characters). Do NOT blindly default to 'he/him'.\n" +
              "4. ESCAPE QUOTES: If you use double quotes inside the translation, you MUST escape them (e.g., \\\"Hello\\\"). Do not break the JSON format.\n" +
              "5. ONE BOX PER BUBBLE: Group all sentences inside a single drawn balloon together. If bubbles touch, do NOT merge them. Each gets its own box.\n" +
              "6. SMART COVERS: On cover pages, group adjacent multi-column poems or promotional blurbs into ONE single bounding box. HOWEVER, you MUST keep the main Series Logo and the Author Credits in their own SEPARATE boxes.\n" +
              "7. RIGHT-TO-LEFT: Read columns within the same block from right to left.\n" +
              "8. CLASSIFICATION: 'bubble' (speech), 'vertical' (margin text), 'sfx' (sound effects), 'title' (logos/covers), 'floating' (narrative).\n" +
              "9. Keys MUST be EXACTLY: 'englishTranslation', 'box', 'type'.\n" +
              "10. 'box' is [top_y, left_x, bottom_y, right_x] scaled to a 1000x1000 grid. Tightly wrap the text.\n" +
              "Return ONLY a valid JSON array." },
            { inline_data: { mime_type: "image/jpeg", data: base64data } }
          ]
        }]
      })
    });

    const data = await apiResponse.json();
    let rawText = data.candidates[0].content.parts[0].text;

    rawText = rawText.replace(/```json/gi, ''); 
    rawText = rawText.replace(/```/g, '');      
    rawText = rawText.trim();                   

    return { success: true, translationData: JSON.parse(rawText) };

  } catch (error) {
    return { success: false, error: error.message };
  }
}