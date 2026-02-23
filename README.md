# HW5 — YouTube AI Chat Assistant

**Yale Generative AI and Social Media (CPSC 473/573)**
Built on top of the course chat app from class. Below are all features added for this assignment.

---

## Features Added

### 1. Chat Personalization
- Added **First Name** and **Last Name** fields to the Create Account form
- Both names are stored in MongoDB alongside username/email
- After login, the AI knows your full name and addresses you by it in conversation
- The sidebar displays your display name (e.g., "Jane Smith" + "@janesmith")

### 2. YouTube Channel Data Download Tab
- A new **"📥 YouTube Channel Download"** tab appears after login
- Enter any YouTube channel URL (e.g., `https://www.youtube.com/@veritasium`)
- Set **max videos** (1–100, default 10)
- Click **Download Channel Data** — a real-time **progress bar** streams updates as each video is processed
- Downloads metadata: title, description, transcript (if available), duration, release date, view count, like count, comment count, thumbnail URL, and video URL
- Uses **YouTube Data API v3** if `YOUTUBE_API_KEY` is set; falls back to RSS scraping otherwise
- Completed data can be **downloaded as a JSON file**

### 3. JSON Chat Input
- Drag and drop a channel JSON file into the chat area (or use the 📎 attach button)
- A **chip** appears showing the channel name and video count
- The JSON is loaded into conversation context — the AI can now answer questions about your channel
- The loaded data persists across messages in the session so you don't have to re-attach it

### 4. Chat Tool: `generateImage`
- Generates an AI image via **DALL-E 3** from a text prompt
- Optionally uses an **anchor image** dragged into the chat (GPT-4o describes it, enriches the prompt)
- Generated image displays inline with **click-to-enlarge lightbox** and **download button**
- Described in `public/prompt_chat.txt`

### 5. Chat Tool: `plot_metric_vs_time`
- Plots any numeric field (`view_count`, `like_count`, `comment_count`, `duration_seconds`, `engagement_ratio`) against video release dates
- Renders as an interactive **Recharts** `LineChart` component directly in the chat
- Hover tooltips show video title + value
- **Click to enlarge** in a lightbox; **Download CSV** button exports the data
- Described in `public/prompt_chat.txt`

### 6. Chat Tool: `play_video`
- Displays a **clickable video card** with thumbnail and title
- Clicking opens the video on **YouTube in a new tab**
- Resolves videos by: title keywords, ordinal ("first", "second", "last"), or superlative ("most viewed", "least liked", "longest")
- Described in `public/prompt_chat.txt`

### 7. Chat Tool: `compute_stats_json`
- Computes **mean, median, standard deviation, min, max** for any numeric field in the channel JSON
- Displayed as a clean stats table inline in the chat
- Described in `public/prompt_chat.txt`

### 8. Prompt Engineering
- Completely rewrote `public/prompt_chat.txt` — the AI is now a **YouTube Channel Analyzer**
- Prompt explains the JSON data structure the AI will receive
- Documents all four tools with when/how to use them
- AI greets user by name and focuses on content strategy insights

### 9. Gemini Tool-Calling Reliability Fix
- Per the instructor's note: Gemini 2.x models have unreliable tool calling
- Added **intent-based fallback**: if Gemini returns text instead of a function call, the app infers which tool to invoke from keywords in the message/response
- Tool-calling paths now use `gemini-2.5-flash-preview` (more reliable); streaming paths keep `gemini-2.0-flash` (faster)
- Both models are configurable via `.env`

---

## Quick Start

```bash
chmod +x setup_and_run.sh
./setup_and_run.sh
# Installs deps, runs tests, then prompts to start
```

Or manually:
```bash
npm install --legacy-peer-deps
npm start
# → Backend: http://localhost:3001
# → Frontend: http://localhost:3000
```

## Environment Variables

Create a `.env` file in the project root:

```env
# Required
REACT_APP_MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/chatapp
REACT_APP_GEMINI_API_KEY=your_gemini_key

# For generateImage tool
REACT_APP_OPENAI_API_KEY=your_openai_key

# For full YouTube channel download (falls back to RSS without this)
YOUTUBE_API_KEY=your_youtube_data_api_v3_key

# Optional: override Gemini models
# REACT_APP_GEMINI_MODEL_STREAM=gemini-2.0-flash
# REACT_APP_GEMINI_MODEL_TOOLS=gemini-2.5-flash-preview-05-20
```

## Running Tests

```bash
npm test -- --watchAll=false
```

Tests cover: tool logic (stats, play, plot, image), Auth form validation, YouTubeDownload UI, and Chat integration business requirements.

## New Files Added

| File | Purpose |
|------|---------|
| `src/components/YouTubeDownload.js` | YouTube channel download tab |
| `src/components/MetricChart.js` | `plot_metric_vs_time` Recharts component |
| `src/components/VideoCard.js` | `play_video` clickable card |
| `src/components/StatsTable.js` | `compute_stats_json` stats display |
| `src/components/GeneratedImage.js` | `generateImage` display with lightbox |
| `src/services/youtubeTools.js` | Tool declarations + client-side execution |
| `src/components/*.test.js` | Unit & integration tests |
| `setup_and_run.sh` | One-shot install + run script |

## Modified Files

| File | Change |
|------|--------|
| `src/App.js` | Tab navigation (Chat / YouTube Download) |
| `src/components/Auth.js` | Added First/Last name fields |
| `src/components/Chat.js` | JSON drag-drop, all 4 tools, name context |
| `src/services/gemini.js` | Dual-model config, tool fallback logic |
| `src/services/mongoApi.js` | firstName/lastName in create/login |
| `server/index.js` | /api/users (names), /api/youtube/channel (SSE), /api/generate-image, /api/youtube/save-json |
| `public/prompt_chat.txt` | Full rewrite for YouTube analyzer persona |
