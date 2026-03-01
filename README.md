# 🎌 Gemini Manga Translator (Chrome Extension)

A lightning-fast, highly accurate Chrome Extension that automatically translates raw Japanese manga pages into clean, typeset English using Google's Gemini Multimodal AI. 

Unlike basic OCR tools, this extension understands context, reading direction, and panel layouts. It intelligently overlays English translations directly onto the manga art, preserving the original reading experience and exporting it all into a seamless, offline HTML reader.

---

## ✨ Key Features

* **🧠 Context-Aware Multimodal Translation:** Uses Google's `gemini-3-flash-preview` vision capabilities to look at the character art and infer correct gender pronouns (e.g., stopping the AI from defaulting to "he/him" for female characters).
* **⚡ Sliding Window Concurrency Queue:** Processes pages simultaneously with zero idle downtime, achieving translation speeds of ~4 seconds per page.
* **📦 On-The-Fly Image Compression:** Uses an `OffscreenCanvas` to compress massive high-res manga scans locally before sending them to the API, slashing upload times and saving bandwidth.
* **🎯 Exact Box Targeting & Layout Preservation:** Intelligently maps the original Japanese text coordinates to generate tight "eraser" boxes. 
    * *Smart Bubbles:* Auto-adjusts padding to fit horizontal English into vertical Japanese speech balloons without colliding with neighboring text.
    * *Smart Covers:* Keeps multi-column poems unified while isolating series logos and author credits.
* **🕵️‍♂️ Smart URL Extraction:** Click the extension icon on supported reader sites (like Rawkuma), and it will automatically steal the base image URL, file extension, and chapter name to pre-fill your settings.
* **💾 Resumable Stateful Caching:** Wi-Fi dropped? API timed out? No problem. The engine saves progress page-by-page. Hitting "Start" again instantly loads completed pages from local storage and resumes exactly where it left off.
* **📖 Interactive HTML Export:** Compiles the finished chapter into a standalone HTML file featuring toggleable translations, hover-to-read vertical edge text, and custom comic typography (Comic Neue).

---

## 🛠️ Installation & Setup

Because this extension uses the Gemini API, you need to provide your own API key to use it. **Your API key is never uploaded or shared.**

### 1. Clone the Repository
```bash
git clone [https://github.com/kilat9/gemini-manga-translator.git](https://github.com/kilat9/gemini-manga-translator.git)
cd gemini-manga-translator
```

### 2. Configure Your API Key
To protect your credentials, the API key is stored in a local configuration file that is ignored by Git.
1. Get a free API key from Google AI Studio.
2. In the root folder of the extension, duplicate the `config.example.js` file and rename it to `config.js`.
3. Open `config.js` and paste your key:
```javascript
// config.js
export const GEMINI_API_KEY = "YOUR_API_KEY_HERE"; 
```

### 3. Load into Chrome
1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Turn on **Developer mode** (toggle in the top right corner).
3. Click **Load unpacked** in the top left.
4. Select the `gemini-manga-translator` folder. 
5. The extension is now installed! Pin it to your toolbar for easy access.

---

## 🚀 How to Use

### Method 1: Smart Auto-Detect (Recommended)
1. Go to your favorite raw manga site (e.g., a chapter page on Rawkuma).
2. Click the Manga Translator extension icon in your browser toolbar.
3. The control panel will open in a new tab with the **Base URL**, **Extension**, and **Chapter Name** pre-filled.
4. The engine will automatically ping the server to find the **End Page**.
5. Click **Start Batch** and watch it work!

### Method 2: Manual Entry
1. Click the extension icon on any blank page.
2. Paste the URL of the first image of the manga chapter, stripping out the number and extension. 
   *(e.g., If the image is `https://site.com/manga/ch1/001.jpg`, your Base URL is `https://site.com/manga/ch1/` and your Ext is `.jpg`)*
3. Enter the Start Page and End Page.
4. Click **Start Batch**.

### Reading the Result
Once the progress bar hits 100%, Chrome will automatically download an `.html` file. Open this file in any web browser to read your translated chapter!
* Press **T** to toggle the English translation on/off to see the raw Japanese underneath.
* Press **H** to toggle Hover Mode.
* *Note: Margin credits and SFX are hidden by default and reveal themselves when you hover over them with your mouse.*

---

## ⚠️ Known Limitations
* The extension works best on clean, standard manga pages. Highly complex double-page spreads or heavy text-over-artwork might require minor manual CSS adjustments in the final HTML.
* Subject to Google Gemini API rate limits depending on your tier.

## 📄 License
This project is open-source and free to use.
