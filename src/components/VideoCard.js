import './VideoCard.css';

export default function VideoCard({ video }) {
  if (!video) return null;

  const handleClick = () => {
    window.open(video.video_url, '_blank', 'noreferrer');
  };

  return (
    <div className="video-card" onClick={handleClick} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && handleClick()}
      title="Click to watch on YouTube">
      <div className="video-card-thumb-wrapper">
        {video.thumbnail_url ? (
          <img src={video.thumbnail_url} alt={video.title} className="video-card-thumb" />
        ) : (
          <div className="video-card-thumb-placeholder">🎬</div>
        )}
        <div className="video-card-play-overlay">▶</div>
      </div>
      <div className="video-card-info">
        <h4 className="video-card-title">{video.title}</h4>
        <div className="video-card-meta">
          <span>👁 {video.view_count?.toLocaleString() ?? 'N/A'}</span>
          <span>👍 {video.like_count?.toLocaleString() ?? 'N/A'}</span>
          <span>💬 {video.comment_count?.toLocaleString() ?? 'N/A'}</span>
        </div>
        <p className="video-card-cta">Click to watch on YouTube ↗</p>
      </div>
    </div>
  );
}
