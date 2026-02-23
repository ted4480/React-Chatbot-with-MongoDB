const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../..', '.env') });
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

const URI = process.env.REACT_APP_MONGODB_URI || process.env.MONGODB_URI || process.env.REACT_APP_MONGO_URI || process.env.MongoDB_API_Key;
const DB = 'chatapp';

let db;
let useMemoryStore = false;

// In-memory fallback when MongoDB unavailable (fixes proxy / ECONNREFUSED)
const memory = { users: [], sessions: [] };

async function connect() {
  if (!URI || typeof URI !== 'string' || !URI.trim()) {
    console.warn('No MongoDB URI. Using in-memory store (data lost on restart).');
    useMemoryStore = true;
    return;
  }
  if (!URI.startsWith('mongodb')) {
    console.warn('MongoDB_API_Key does not look like a connection string. Using in-memory store.');
    useMemoryStore = true;
    return;
  }
  try {
    const client = await MongoClient.connect(URI);
    db = client.db(DB);
    console.log('MongoDB connected');
  } catch (err) {
    console.warn('MongoDB connection failed:', err.message);
    console.warn('Using in-memory store (data lost on restart).');
    useMemoryStore = true;
  }
}

function col(name) {
  if (!useMemoryStore && db) return db.collection(name);
  const store = name === 'users' ? memory.users : memory.sessions;
  const idStr = (v) => (v && typeof v.toString === 'function' ? v.toString() : v);
  return {
    findOne: async (q) => {
      const found = store.find((doc) => {
        return Object.keys(q).every((k) => idStr(doc[k]) === idStr(q[k]) || doc[k] === q[k]);
      });
      return found ? { ...found, _id: found._id } : null;
    },
    find: (q) => ({
      sort: (s) => ({
        toArray: async () => {
          let arr = q?.username ? store.filter((d) => d.username === q.username) : store;
          if (s?.createdAt === -1) arr = [...arr].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          return arr;
        },
      }),
    }),
    insertOne: async (doc) => {
      const id = String(Date.now() + Math.random()).replace('.', '');
      store.push({ _id: id, ...doc });
      return { insertedId: id };
    },
    updateOne: async (filter, update) => {
      const fid = filter._id ? idStr(filter._id) : null;
      const idx = fid ? store.findIndex((d) => idStr(d._id) === fid) : store.findIndex((d) => Object.keys(filter).every((k) => idStr(d[k]) === idStr(filter[k])));
      if (idx >= 0) {
        if (update.$push?.messages) {
          store[idx].messages = store[idx].messages || [];
          const msgs = update.$push.messages;
          store[idx].messages.push(Array.isArray(msgs) ? msgs[0] : msgs);
        }
        if (update.$set) Object.assign(store[idx], update.$set);
      }
      return { modifiedCount: idx >= 0 ? 1 : 0 };
    },
    deleteOne: async (filter) => {
      const fid = filter._id ? idStr(filter._id) : null;
      const idx = fid ? store.findIndex((d) => idStr(d._id) === fid) : -1;
      if (idx >= 0) store.splice(idx, 1);
      return { deletedCount: idx >= 0 ? 1 : 0 };
    },
    countDocuments: async () => store.length,
  };
}

app.get('/', (req, res) => {
  res.send('<h1>YouTube AI Chat Assistant API</h1><p>Server running</p>');
});

app.get('/api/status', async (req, res) => {
  try {
    const usersCount = await col('users').countDocuments();
    const sessionsCount = await col('sessions').countDocuments();
    res.json({ usersCount, sessionsCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Users ────────────────────────────────────────────────────────────────────

app.post('/api/users', async (req, res) => {
  try {
    const { username, password, email, firstName, lastName } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = String(username).trim().toLowerCase();
    const existing = await col('users').findOne({ username: name });
    if (existing) return res.status(400).json({ error: 'Username already exists' });
    const hashed = await bcrypt.hash(password, 10);
    await col('users').insertOne({
      username: name,
      password: hashed,
      email: email ? String(email).trim().toLowerCase() : null,
      firstName: firstName ? String(firstName).trim() : null,
      lastName: lastName ? String(lastName).trim() : null,
      createdAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = username.trim().toLowerCase();
    const user = await col('users').findOne({ username: name });
    if (!user) return res.status(401).json({ error: 'User not found' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid password' });
    res.json({ ok: true, username: name, firstName: user.firstName, lastName: user.lastName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sessions ─────────────────────────────────────────────────────────────────

app.get('/api/sessions', async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) return res.status(400).json({ error: 'username required' });
    const sessions = await col('sessions').find({ username }).sort({ createdAt: -1 }).toArray();
    res.json(sessions.map((s) => ({
      id: s._id.toString(),
      agent: s.agent || null,
      title: s.title || null,
      createdAt: s.createdAt,
      messageCount: (s.messages || []).length,
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  try {
    const { username, agent, title } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    const result = await col('sessions').insertOne({
      username, agent: agent || null, title: title || null,
      createdAt: new Date().toISOString(), messages: [],
    });
    res.json({ id: result.insertedId.toString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  try {
    const sid = useMemoryStore ? req.params.id : new ObjectId(req.params.id);
    await col('sessions').deleteOne({ _id: sid });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id/title', async (req, res) => {
  try {
    const { title } = req.body;
    const sid = useMemoryStore ? req.params.id : new ObjectId(req.params.id);
    await col('sessions').updateOne({ _id: sid }, { $set: { title } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Messages ─────────────────────────────────────────────────────────────────

app.post('/api/messages', async (req, res) => {
  try {
    const { session_id, role, content, imageData, charts, toolCalls } = req.body;
    if (!session_id || !role || content === undefined)
      return res.status(400).json({ error: 'session_id, role, content required' });
    const msg = {
      role, content, timestamp: new Date().toISOString(),
      ...(imageData && { imageData: Array.isArray(imageData) ? imageData : [imageData] }),
      ...(charts?.length && { charts }),
      ...(toolCalls?.length && { toolCalls }),
    };
    const sid = useMemoryStore ? session_id : new ObjectId(session_id);
    await col('sessions').updateOne(
      { _id: sid },
      { $push: { messages: msg } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) return res.status(400).json({ error: 'session_id required' });
    const sid = useMemoryStore ? session_id : new ObjectId(session_id);
    const doc = await col('sessions').findOne({ _id: sid });
    const raw = doc?.messages || [];
    const msgs = raw.map((m, i) => {
      const arr = m.imageData ? (Array.isArray(m.imageData) ? m.imageData : [m.imageData]) : [];
      return {
        id: `${doc._id}-${i}`, role: m.role, content: m.content, timestamp: m.timestamp,
        images: arr.length ? arr.map((img) => ({ data: img.data, mimeType: img.mimeType })) : undefined,
        charts: m.charts?.length ? m.charts : undefined,
        toolCalls: m.toolCalls?.length ? m.toolCalls : undefined,
      };
    });
    res.json(msgs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── YouTube Channel Download ──────────────────────────────────────────────────

app.post('/api/youtube/channel', async (req, res) => {
  const { channelUrl, maxVideos = 10 } = req.body;
  if (!channelUrl) return res.status(400).json({ error: 'channelUrl required' });

  // Set SSE headers for progress streaming
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendProgress = (pct, msg) => {
    res.write(`data: ${JSON.stringify({ type: 'progress', pct, msg })}\n\n`);
  };
  const sendDone = (data) => {
    res.write(`data: ${JSON.stringify({ type: 'done', data })}\n\n`);
    res.end();
  };
  const sendError = (error) => {
    res.write(`data: ${JSON.stringify({ type: 'error', error })}\n\n`);
    res.end();
  };

  try {
    sendProgress(5, 'Fetching channel page...');

    // Extract channel handle/ID from URL
    const urlObj = new URL(channelUrl);
    const pathParts = urlObj.pathname.split('/').filter(Boolean);
    const channelHandle = pathParts[pathParts.length - 1]; // e.g. "@veritasium" or "veritasium"

    // Use YouTube Data API v3 if key available, else fall back to scraping
    const YT_API_KEY = process.env.REACT_APP_YOUTUBE_API_KEY || process.env.YOUTUBE_API_KEY || process.env.YouTube_API_Key;

    let videos = [];

    if (YT_API_KEY) {
      sendProgress(15, 'Looking up channel via YouTube API...');
      // Resolve channel ID from handle
      const searchRes = await fetch(
        `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(channelHandle)}&type=channel&key=${YT_API_KEY}`
      );
      const searchData = await searchRes.json();
      const channelId = searchData.items?.[0]?.snippet?.channelId;
      if (!channelId) return sendError('Could not find channel');

      sendProgress(25, 'Fetching video list...');
      // Get uploads playlist
      const chanRes = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${channelId}&key=${YT_API_KEY}`
      );
      const chanData = await chanRes.json();
      const uploadsPlaylistId = chanData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploadsPlaylistId) return sendError('Could not find uploads playlist');

      // Get video IDs from playlist
      let videoIds = [];
      let pageToken = '';
      while (videoIds.length < maxVideos) {
        const limit = Math.min(50, maxVideos - videoIds.length);
        const playlistRes = await fetch(
          `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${uploadsPlaylistId}&maxResults=${limit}&pageToken=${pageToken}&key=${YT_API_KEY}`
        );
        const playlistData = await playlistRes.json();
        const ids = (playlistData.items || []).map((item) => item.snippet.resourceId.videoId);
        videoIds = [...videoIds, ...ids];
        if (!playlistData.nextPageToken || videoIds.length >= maxVideos) break;
        pageToken = playlistData.nextPageToken;
      }
      videoIds = videoIds.slice(0, maxVideos);

      sendProgress(40, `Found ${videoIds.length} videos. Fetching details...`);

      // Get video details in batches of 50
      for (let i = 0; i < videoIds.length; i += 50) {
        const batch = videoIds.slice(i, i + 50);
        const detailRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${batch.join(',')}&key=${YT_API_KEY}`
        );
        const detailData = await detailRes.json();
        for (const item of detailData.items || []) {
          const pct = 40 + Math.round(((videos.length + 1) / videoIds.length) * 40);
          sendProgress(pct, `Processing video ${videos.length + 1}/${videoIds.length}: ${item.snippet.title}`);
          
          // Try to get transcript
          let transcript = '';
          try {
            const { YoutubeTranscript } = require('youtube-transcript');
            const transcriptArr = await YoutubeTranscript.fetchTranscript(item.id);
            transcript = transcriptArr.map((t) => t.text).join(' ');
          } catch {
            transcript = '';
          }

          // Parse duration ISO 8601
          const dur = item.contentDetails?.duration || 'PT0S';
          const durMatch = dur.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
          const durationSeconds = durMatch
            ? (parseInt(durMatch[1] || 0) * 3600 + parseInt(durMatch[2] || 0) * 60 + parseInt(durMatch[3] || 0))
            : 0;

          videos.push({
            title: item.snippet.title,
            description: item.snippet.description?.slice(0, 500) || '',
            transcript: transcript.slice(0, 2000) || '',
            duration_seconds: durationSeconds,
            release_date: item.snippet.publishedAt,
            view_count: parseInt(item.statistics?.viewCount || 0),
            like_count: parseInt(item.statistics?.likeCount || 0),
            comment_count: parseInt(item.statistics?.commentCount || 0),
            video_url: `https://www.youtube.com/watch?v=${item.id}`,
            video_id: item.id,
            thumbnail_url: item.snippet.thumbnails?.high?.url || item.snippet.thumbnails?.default?.url || '',
            channel_title: item.snippet.channelTitle,
          });
        }
      }
    } else {
      // No API key — use a simple HTML scrape approach via yt-dlp style fallback
      // We'll use the oEmbed API to get basic info and public playlist scraping
      sendProgress(10, 'No YouTube API key found. Using public data scraping...');
      
      // Try to get channel info via YouTube's oembed
      const channelId = channelHandle.startsWith('@') ? channelHandle : `@${channelHandle}`;
      
      // Fallback: Use RSS feed for public video list
      const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=`;
      
      // Try to resolve channel ID from the URL by fetching the page
      const pageRes = await fetch(`https://www.youtube.com/${channelId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; bot)' }
      });
      const pageHtml = await pageRes.text();
      
      // Extract channel ID from page
      const channelIdMatch = pageHtml.match(/"channelId":"([^"]+)"/);
      const resolvedChannelId = channelIdMatch?.[1];
      
      if (!resolvedChannelId) {
        return sendError('Could not resolve channel ID. Please provide a YouTube API key in your .env file as YOUTUBE_API_KEY for full functionality.');
      }
      
      sendProgress(20, 'Fetching RSS feed...');
      const rssRes = await fetch(`${rssUrl}${resolvedChannelId}`);
      const rssText = await rssRes.text();
      
      // Parse RSS
      const entries = rssText.matchAll(/<entry>([\s\S]*?)<\/entry>/g);
      let count = 0;
      for (const entry of entries) {
        if (count >= maxVideos) break;
        const content = entry[1];
        const videoId = content.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
        const title = content.match(/<title>([^<]+)<\/title>/)?.[1] || '';
        const published = content.match(/<published>([^<]+)<\/published>/)?.[1] || '';
        const viewCount = parseInt(content.match(/<yt:count>(\d+)<\/yt:count>/)?.[1] || 0);
        
        if (!videoId) continue;
        const pct = 20 + Math.round(((count + 1) / Math.min(maxVideos, 15)) * 60);
        sendProgress(pct, `Processing video ${count + 1}: ${title}`);
        
        let transcript = '';
        try {
          const { YoutubeTranscript } = require('youtube-transcript');
          const transcriptArr = await YoutubeTranscript.fetchTranscript(videoId);
          transcript = transcriptArr.map((t) => t.text).join(' ').slice(0, 2000);
        } catch { transcript = ''; }
        
        videos.push({
          title: title.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
          description: '',
          transcript,
          duration_seconds: 0,
          release_date: published,
          view_count: viewCount,
          like_count: 0,
          comment_count: 0,
          video_url: `https://www.youtube.com/watch?v=${videoId}`,
          video_id: videoId,
          thumbnail_url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          channel_title: channelHandle,
        });
        count++;
      }
    }

    sendProgress(95, 'Packaging data...');
    const result = {
      channel_url: channelUrl,
      channel_handle: channelHandle,
      downloaded_at: new Date().toISOString(),
      video_count: videos.length,
      videos,
    };

    sendProgress(100, 'Complete!');
    sendDone(result);
  } catch (err) {
    console.error('YouTube download error:', err);
    sendError(err.message);
  }
});

// ── Image Generation (OpenAI DALL-E) ─────────────────────────────────────────

app.post('/api/generate-image', async (req, res) => {
  try {
    const { prompt, imageBase64, imageMimeType } = req.body;
    if (!prompt) return res.status(400).json({ error: 'prompt required' });

    const OpenAI = require('openai');
    const openai = new OpenAI({ apiKey: process.env.REACT_APP_OPENAI_API_KEY || process.env.OPENAI_API_KEY || process.env.Open_API_Key });

    let response;
    if (imageBase64) {
      // Use GPT-4o to describe then DALL-E to generate
      const gptRes = await openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: `Describe this image in detail for an image generation prompt, then combine with this additional instruction: ${prompt}` },
            { type: 'image_url', image_url: { url: `data:${imageMimeType || 'image/png'};base64,${imageBase64}` } }
          ]
        }],
        max_tokens: 500
      });
      const enrichedPrompt = gptRes.choices[0].message.content;
      response = await openai.images.generate({
        model: 'dall-e-3',
        prompt: enrichedPrompt.slice(0, 1000),
        n: 1,
        size: '1024x1024',
        response_format: 'b64_json'
      });
    } else {
      response = await openai.images.generate({
        model: 'dall-e-3',
        prompt: prompt.slice(0, 1000),
        n: 1,
        size: '1024x1024',
        response_format: 'b64_json'
      });
    }

    const imageData = response.data[0].b64_json;
    res.json({ imageBase64: imageData, mimeType: 'image/png' });
  } catch (err) {
    console.error('Image generation error:', err);
    res.status(500).json({ error: err.message });
  }
});




// ── Save JSON to public folder ────────────────────────────────────────────────

app.post('/api/youtube/save-json', async (req, res) => {
  try {
    const { data } = req.body;
    if (!data) return res.status(400).json({ error: 'data required' });
    const fileName = `${(data.channel_handle || 'channel').replace('@', '')}_videos.json`;
    const filePath = path.join(__dirname, '..', 'public', fileName);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    res.json({ ok: true, fileName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3001;

connect()
  .then(() => {
    app.listen(PORT, () => console.log(`Server on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
