# 🎌 Gemini Manga Translator (Chrome Extension)

A lightning-fast, highly accurate Chrome Extension that automatically translates raw Japanese manga pages into clean, typeset English using Google's Gemini Multimodal AI. 

Unlike basic OCR tools, this extension understands context, reading direction, panel layouts, and even font styles. It intelligently overlays English translations directly onto the manga art, preserving the original reading experience and exporting it all into a seamless, offline HTML reader.

---

## ✨ Key Features

* **🧠 Context-Aware Multimodal Translation:** Uses Google's `gemini-3-flash-preview` vision capabilities to look at the character art and infer correct gender pronouns (e.g., stopping the AI from defaulting to "he/him" for female characters).
* **⚡ Sliding Window Concurrency Queue:** Processes pages simultaneously with zero idle downtime, achieving translation speeds of ~4 seconds per page.
* **📦 On-The-Fly Image Compression:** Uses an `OffscreenCanvas` to compress massive high-res manga scans locally before sending them to the API, slashing upload times and saving bandwidth.
* **🎯 Exact Box Targeting & Layout Preservation:** Intelligently maps the original Japanese text coordinates to generate tight "eraser" boxes. 
    * *Smart Bubbles:* Auto-adjusts padding to fit horizontal English into vertical Japanese speech balloons without colliding with neighboring text.
    * *Smart Covers:* Keeps multi-column poems unified while isolating series logos and author credits.
* **🔐 Secure API Key UI:** No coding required. Paste your Gemini API key directly into the extension's control panel. It is saved securely in your browser's local storage and never uploaded anywhere.
* **🕵️‍♂️ Smart URL Extraction:** Click the extension icon on supported reader sites (like Rawkuma), and it will automatically steal the base image URL, file extension, and chapter name to pre-fill your settings.
* **📁 Custom Folder Organization:** Automatically groups your downloaded HTML chapters into series-specific folders within your Downloads directory.
* **💾 Resumable Stateful Caching:** Wi-Fi dropped? API timed out? No problem. The engine saves progress page-by-page. Hitting "Start" again instantly loads completed pages from local storage and resumes exactly where it left off.
* **📱 Mobile Compatible:** Fully functional on Android devices using extensions-enabled Chromium browsers like Kiwi Browser.

---

### 🎨 Built-In Live Typesetting Editor
The exported HTML file isn't just a static reader; it includes a fully interactive, injected visual editor. Turn on **"🔧 Edit Mode"** to unlock a floating Wrench Toolbox directly in your browser:
* **Content Editing:** Fix typos or AI hallucinations by rewriting the text live.
* **Layout Tweaks:** Nudge (↑↓←→), resize (↕↔), and scale font sizes with precision controls.
* **Style Controls:** Change text color or swap fonts (Standard, Impact, Handwritten, Serif) dynamically based on the AI's visual font matching.
* **Type Reclassification:** Switch a box from a 'Speech Bubble' to 'Floating Text' to instantly remove its white background.
* **Delete False Positives:** Click the Trash (🗑️) icon to permanently remove boxes drawn over background art.
* **Non-Destructive Saving:** Click **"💾 Save Layout"** to download a new, clean, self-contained HTML file with your perfected edits permanently baked in.

---

## 🛠️ Installation & Setup

Because this extension uses the Gemini API, you need to provide your own API key to use it. You can get a free key from [Google AI Studio](https://aistudio.google.com/app/apikey).

### Desktop (Google Chrome, Brave, Edge)
1. Clone or download this repository to your computer.
   ```bash
   git clone [https://github.com/kilat9/gemini-manga-translator.git](https://github.com/kilat9/gemini-manga-translator.git)
   ```
2. Open your browser and navigate to the extensions page (e.g., `chrome://extensions/`).
3. Turn on **Developer mode** (toggle in the top right corner).
4. Click **Load unpacked** in the top left.
5. Select the `gemini-manga-translator` folder. 
6. Pin the extension to your toolbar, click it, and paste your Gemini API key into the settings box at the top.

### Mobile (Android via Kiwi Browser)
1. Zip up the entire `gemini-manga-translator` folder on your computer.
2. Send the `.zip` file to your Android phone.
3. Download **Kiwi Browser** from the Google Play Store.
4. Open Kiwi, tap the three dots menu > **Extensions**.
5. Enable **Developer mode** and tap **+ (from .zip/.crx/.user.js)** to load your zip file.
6. Launch the extension from the bottom of the Kiwi menu and save your API key.

---

## 🚀 How to Use

### Method 1: Smart Auto-Detect (Recommended)
1. Go to your favorite raw manga site (e.g., a chapter page on Rawkuma).
2. Click the Manga Translator extension icon in your browser toolbar.
3. The control panel will open in a new tab with the **Base URL**, **Extension**, and **Chapter Name** pre-filled.
4. Set your desired **Save Folder** name (e.g., "Shadows House").
5. The engine will automatically ping the server to find the **End Page**.
6. Click **Start Batch** and watch it work!

### Method 2: Manual Entry
1. Click the extension icon on any blank page.
2. Paste the URL of the first image of the manga chapter, stripping out the number and extension. 
   *(e.g., If the image is `https://site.com/manga/ch1/001.jpg`, your Base URL is `https://site.com/manga/ch1/` and your Ext is `.jpg`)*
3. Enter the Start Page and End Page.
4. Click **Start Batch**.

### Reading & Editing the Result
Once the progress bar hits 100%, Chrome will automatically download an `.html` file containing the embedded base64 images and translation overlays. Open this file in any web browser!
* Click **👁 Toggle All** to hide translations and see the raw Japanese underneath.
* Click **🖱 Hover Mode** to hide text until you hover over it with your mouse.
* Click **🔧 Edit Mode** to click on any speech bubble and open the Live Editor toolbox. 

---

## ⚠️ Known Limitations
* The extension works best on clean, standard manga pages. Highly complex double-page spreads or heavy text-over-artwork might require minor manual CSS adjustments via the Live Editor.
* Subject to Google Gemini API rate limits depending on your tier. 
* Because images are converted to Base64 to make the HTML file completely offline-portable, the final file size will be roughly 30% larger than the raw images.

## 📄 License
This project is open-source and free to use.