import { useState } from 'react';
import './GeneratedImage.css';

export default function GeneratedImage({ imageBase64, mimeType = 'image/png', prompt }) {
  const [enlarged, setEnlarged] = useState(false);

  const src = `data:${mimeType};base64,${imageBase64}`;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = src;
    a.download = 'generated-image.png';
    a.click();
  };

  return (
    <>
      <div className="gen-image-wrapper">
        <img
          src={src}
          alt={prompt || 'Generated image'}
          className="gen-image"
          onClick={() => setEnlarged(true)}
          title="Click to enlarge"
        />
        <div className="gen-image-actions">
          <button onClick={handleDownload} className="gen-img-btn">⬇ Download</button>
          <button onClick={() => setEnlarged(true)} className="gen-img-btn">⛶ Enlarge</button>
        </div>
        {prompt && <p className="gen-image-prompt">"{prompt}"</p>}
      </div>

      {enlarged && (
        <div className="gen-image-lightbox" onClick={() => setEnlarged(false)}>
          <div className="gen-image-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <img src={src} alt={prompt || 'Generated image'} className="gen-image-full" />
            <div className="gen-image-lightbox-actions">
              <button onClick={handleDownload} className="gen-img-btn">⬇ Download</button>
              <button onClick={() => setEnlarged(false)} className="gen-img-btn">✕ Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
