# HW5 Setup Instructions

## Prerequisites

1. **API Keys** in `HW 5/.env`:
   - `REACT_APP_GEMINI_API_KEY`
   - `Open_API_Key` (OpenAI)
   - `MongoDB_API_Key` (or full `REACT_APP_MONGODB_URI`)
   - `YouTube_API_Key`

2. **MongoDB** (optional): Add full connection string to `HW 5/.env` as `REACT_APP_MONGODB_URI` for persistent data. If missing or invalid, the app uses an in-memory store (data lost on restart).

## Setup

1. **Install and run**:
   ```bash
   cd hw5
   npm install
   npm start
   ```

2. **Access**: http://localhost:3000

## Pre-downloaded Data

- **Veritasium channel data** (10 videos) is in `public/veritasium_videos.json` for grader verification.
- To re-download: `node scripts/download-veritasium.js`

## Submission

1. Push your code to GitHub
2. Submit the GitHub repository URL to Canvas
