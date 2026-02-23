import { useState, useRef } from 'react';
import './YouTubeDownload.css';

export default function YouTubeDownload() {
  const [channelUrl, setChannelUrl] = useState('');
  const [maxVideos, setMaxVideos] = useState(10);
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadedData, setDownloadedData] = useState(null);
  const [error, setError] = useState('');
  const eventSourceRef = useRef(null);

  const handleDownload = async () => {
    if (!channelUrl.trim()) { setError('Please enter a YouTube channel URL'); return; }
    setError('');
    setDownloading(true);
    setProgress(0);
    setProgressMsg('Starting...');
    setDownloadedData(null);

    try {
      // Use fetch with streaming for SSE
      const response = await fetch('/api/youtube/channel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelUrl: channelUrl.trim(), maxVideos: Math.min(parseInt(maxVideos) || 10, 100) }),
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop(); // Keep incomplete line in buffer

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const parsed = JSON.parse(line.slice(6));
              if (parsed.type === 'progress') {
                setProgress(parsed.pct);
                setProgressMsg(parsed.msg);
              } else if (parsed.type === 'done') {
                setDownloadedData(parsed.data);
                setProgress(100);
                setProgressMsg('Download complete!');
                setDownloading(false);
              } else if (parsed.type === 'error') {
                setError(parsed.error);
                setDownloading(false);
              }
            } catch {}
          }
        }
      }
    } catch (err) {
      setError(`Download failed: ${err.message}`);
      setDownloading(false);
    }
  };

  const handleSaveJson = () => {
    if (!downloadedData) return;
    const blob = new Blob([JSON.stringify(downloadedData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const handle = downloadedData.channel_handle || 'channel';
    a.download = `${handle.replace('@', '')}_videos.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToPublic = async () => {
    if (!downloadedData) return;
    try {
      const response = await fetch('/api/youtube/save-json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: downloadedData }),
      });
      if (response.ok) {
        alert('JSON saved to public folder!');
      }
    } catch {}
  };

  return (
    <div className="yt-download">
      <div className="yt-download-card">
        <h2>📥 YouTube Channel Data Downloader</h2>
        <p className="yt-subtitle">
          Enter a YouTube channel URL to download video metadata including titles, descriptions,
          transcripts, view counts, like counts, comment counts, and more.
        </p>

        <div className="yt-form">
          <div className="yt-input-group">
            <label>Channel URL</label>
            <input
              type="url"
              placeholder="https://www.youtube.com/@veritasium"
              value={channelUrl}
              onChange={(e) => setChannelUrl(e.target.value)}
              disabled={downloading}
            />
          </div>

          <div className="yt-input-group yt-input-narrow">
            <label>Max Videos (1–100)</label>
            <input
              type="number"
              min={1}
              max={100}
              value={maxVideos}
              onChange={(e) => setMaxVideos(Math.min(100, Math.max(1, parseInt(e.target.value) || 1)))}
              disabled={downloading}
            />
          </div>

          <button
            className="yt-download-btn"
            onClick={handleDownload}
            disabled={downloading}
          >
            {downloading ? '⏳ Downloading...' : '⬇️ Download Channel Data'}
          </button>
        </div>

        {(downloading || progress > 0) && (
          <div className="yt-progress-container">
            <div className="yt-progress-bar-bg">
              <div className="yt-progress-bar" style={{ width: `${progress}%` }} />
            </div>
            <span className="yt-progress-pct">{progress}%</span>
            <p className="yt-progress-msg">{progressMsg}</p>
          </div>
        )}

        {error && <div className="yt-error">❌ {error}</div>}

        {downloadedData && (
          <div className="yt-results">
            <div className="yt-results-header">
              <h3>✅ Download Complete</h3>
              <p>
                <strong>{downloadedData.video_count}</strong> videos from{' '}
                <strong>{downloadedData.channel_handle}</strong>
              </p>
            </div>

            <div className="yt-results-actions">
              <button className="yt-save-btn" onClick={handleSaveJson}>
                💾 Download JSON
              </button>
              <button className="yt-save-btn" onClick={handleSaveToPublic} title="Save to public folder for grader">
                📁 Save to Public
              </button>
            </div>

            <div className="yt-video-list">
              {downloadedData.videos.map((v, i) => (
                <div key={i} className="yt-video-item">
                  {v.thumbnail_url && (
                    <img src={v.thumbnail_url} alt={v.title} className="yt-video-thumb" />
                  )}
                  <div className="yt-video-info">
                    <a href={v.video_url} target="_blank" rel="noreferrer" className="yt-video-title">
                      {v.title}
                    </a>
                    <div className="yt-video-meta">
                      <span>👁 {v.view_count?.toLocaleString()}</span>
                      <span>👍 {v.like_count?.toLocaleString()}</span>
                      <span>💬 {v.comment_count?.toLocaleString()}</span>
                      <span>📅 {v.release_date ? new Date(v.release_date).toLocaleDateString() : 'N/A'}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
