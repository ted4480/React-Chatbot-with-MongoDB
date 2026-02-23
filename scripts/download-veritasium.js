#!/usr/bin/env node
/**
 * Downloads channel data from YouTube @veritasium and saves to public/veritasium_videos.json
 * Run: node scripts/download-veritasium.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../..', '.env') });
const fs = require('fs');

const YT_API_KEY = process.env.REACT_APP_YOUTUBE_API_KEY || process.env.YOUTUBE_API_KEY || process.env.YouTube_API_Key;
if (!YT_API_KEY) {
  console.error('YOUTUBE_API_KEY or REACT_APP_YOUTUBE_API_KEY required in .env');
  process.exit(1);
}

async function fetchJson(url) {
  const res = await fetch(url);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'API error');
  return data;
}

async function main() {
  const channelHandle = '@veritasium';
  const maxVideos = 10;

  console.log('Fetching channel...');
  const searchRes = await fetchJson(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(channelHandle)}&type=channel&key=${YT_API_KEY}`
  );
  const channelId = searchRes.items?.[0]?.snippet?.channelId;
  if (!channelId) throw new Error('Channel not found');

  console.log('Fetching uploads playlist...');
  const chanRes = await fetchJson(
    `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet&id=${channelId}&key=${YT_API_KEY}`
  );
  const uploadsPlaylistId = chanRes.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) throw new Error('Uploads playlist not found');

  console.log('Fetching video IDs...');
  let videoIds = [];
  let pageToken = '';
  while (videoIds.length < maxVideos) {
    const playlistRes = await fetchJson(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${uploadsPlaylistId}&maxResults=${Math.min(50, maxVideos - videoIds.length)}&pageToken=${pageToken}&key=${YT_API_KEY}`
    );
    const ids = (playlistRes.items || []).map((i) => i.snippet.resourceId.videoId);
    videoIds = [...videoIds, ...ids];
    if (!playlistRes.nextPageToken || videoIds.length >= maxVideos) break;
    pageToken = playlistRes.nextPageToken;
  }
  videoIds = videoIds.slice(0, maxVideos);

  console.log(`Fetching details for ${videoIds.length} videos...`);
  const detailRes = await fetchJson(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoIds.join(',')}&key=${YT_API_KEY}`
  );

  const { YoutubeTranscript } = require('youtube-transcript');
  const videos = [];

  for (const item of detailRes.items || []) {
    let transcript = '';
    try {
      const arr = await YoutubeTranscript.fetchTranscript(item.id);
      transcript = arr.map((t) => t.text).join(' ').slice(0, 2000);
    } catch {}

    const dur = item.contentDetails?.duration || 'PT0S';
    const m = dur.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    const durationSeconds = m ? (parseInt(m[1] || 0) * 3600 + parseInt(m[2] || 0) * 60 + parseInt(m[3] || 0)) : 0;

    videos.push({
      title: item.snippet.title,
      description: item.snippet.description?.slice(0, 500) || '',
      transcript,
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

  const result = {
    channel_url: `https://www.youtube.com/${channelHandle}`,
    channel_handle: channelHandle,
    downloaded_at: new Date().toISOString(),
    video_count: videos.length,
    videos,
  };

  const publicDir = path.join(__dirname, '..', 'public');
  const outPath = path.join(publicDir, 'veritasium_videos.json');
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(`Saved to ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
