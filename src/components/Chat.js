import { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { streamChat, chatWithCsvTools, chatWithYoutubeTools, CODE_KEYWORDS } from '../services/gemini';
import { parseCsvToRows, executeTool, computeDatasetSummary, enrichWithEngagement, buildSlimCsv } from '../services/csvTools';
import { executeYoutubeTool } from '../services/youtubeTools';
import { getSessions, createSession, deleteSession, saveMessage, loadMessages } from '../services/mongoApi';
import EngagementChart from './EngagementChart';
import MetricChart from './MetricChart';
import VideoCard from './VideoCard';
import StatsTable from './StatsTable';
import GeneratedImage from './GeneratedImage';
import './Chat.css';

const chatTitle = () => {
  const d = new Date();
  return `Chat · ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

const toBase64 = (str) => {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
};

const parseCSV = (text) => {
  const lines = text.split('\n').filter((l) => l.trim());
  if (!lines.length) return null;
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rowCount = lines.length - 1;
  const preview = lines.slice(0, 6).join('\n');
  const raw = text.length > 500000 ? text.slice(0, 500000) : text;
  const base64 = toBase64(raw);
  const truncated = text.length > 500000;
  return { headers, rowCount, preview, base64, truncated };
};

const messageText = (m) => {
  if (m.parts) return m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n');
  return m.content || '';
};

function StructuredParts({ parts }) {
  return (
    <>
      {parts.map((part, i) => {
        if (part.type === 'text' && part.text?.trim()) {
          return (
            <div key={i} className="part-text">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.text}</ReactMarkdown>
            </div>
          );
        }
        if (part.type === 'code') {
          return (
            <div key={i} className="part-code">
              <div className="part-code-header">
                <span className="part-code-lang">{part.language === 'PYTHON' ? 'Python' : part.language}</span>
              </div>
              <pre className="part-code-body"><code>{part.code}</code></pre>
            </div>
          );
        }
        if (part.type === 'result') {
          const ok = part.outcome === 'OUTCOME_OK';
          return (
            <div key={i} className="part-result">
              <div className="part-result-header">
                <span className={`part-result-badge ${ok ? 'ok' : 'err'}`}>{ok ? '✓ Output' : '✗ Error'}</span>
              </div>
              <pre className="part-result-body">{part.output}</pre>
            </div>
          );
        }
        if (part.type === 'image') {
          return <img key={i} src={`data:${part.mimeType};base64,${part.data}`} alt="Generated plot" className="part-image" />;
        }
        return null;
      })}
    </>
  );
}

// ── Tool Result Renderer ──────────────────────────────────────────────────────

function ToolResultRenderer({ toolResults, channelVideos }) {
  if (!toolResults?.length) return null;
  return (
    <>
      {toolResults.map((result, i) => {
        if (!result) return null;
        if (result._type === 'chart') {
          return (
            <MetricChart
              key={i}
              videos={channelVideos || []}
              metric={result.metric}
              title={result.title}
            />
          );
        }
        if (result._type === 'video') {
          return <VideoCard key={i} video={result.video} />;
        }
        if (result._type === 'stats') {
          return <StatsTable key={i} stats={result} field={result.field} />;
        }
        if (result._type === 'generated_image') {
          return (
            <GeneratedImage
              key={i}
              imageBase64={result.imageBase64}
              mimeType={result.mimeType}
              prompt={result.prompt}
            />
          );
        }
        return null;
      })}
    </>
  );
}

// ── Main Chat Component ───────────────────────────────────────────────────────

export default function Chat({ username, firstName, lastName, onLogout }) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [images, setImages] = useState([]);
  const [csvContext, setCsvContext] = useState(null);
  const [sessionCsvRows, setSessionCsvRows] = useState(null);
  const [sessionCsvHeaders, setSessionCsvHeaders] = useState(null);
  const [csvDataSummary, setCsvDataSummary] = useState(null);
  const [sessionSlimCsv, setSessionSlimCsv] = useState(null);
  const [channelJsonData, setChannelJsonData] = useState(null); // loaded YT JSON
  const [jsonContext, setJsonContext] = useState(null); // chip for JSON file
  const [streaming, setStreaming] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(false);
  const fileInputRef = useRef(null);
  const justCreatedSessionRef = useRef(false);

  const displayName = firstName && lastName ? `${firstName} ${lastName}` : username;

  useEffect(() => {
    const init = async () => {
      const list = await getSessions(username);
      setSessions(list);
      setActiveSessionId('new');
    };
    init();
  }, [username]);

  useEffect(() => {
    if (!activeSessionId || activeSessionId === 'new') { setMessages([]); return; }
    if (justCreatedSessionRef.current) { justCreatedSessionRef.current = false; return; }
    setMessages([]);
    loadMessages(activeSessionId).then(setMessages);
  }, [activeSessionId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  useEffect(() => {
    if (!openMenuId) return;
    const handler = () => setOpenMenuId(null);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [openMenuId]);

  const handleNewChat = () => {
    setActiveSessionId('new');
    setMessages([]);
    setInput('');
    setImages([]);
    setCsvContext(null);
    setJsonContext(null);
    setSessionCsvRows(null);
    setSessionCsvHeaders(null);
  };

  const handleSelectSession = (sessionId) => {
    if (sessionId === activeSessionId) return;
    setActiveSessionId(sessionId);
    setInput('');
    setImages([]);
    setCsvContext(null);
    setJsonContext(null);
    setSessionCsvRows(null);
    setSessionCsvHeaders(null);
  };

  const handleDeleteSession = async (sessionId, e) => {
    e.stopPropagation();
    setOpenMenuId(null);
    await deleteSession(sessionId);
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    if (activeSessionId === sessionId) {
      setActiveSessionId(remaining.length > 0 ? remaining[0].id : 'new');
      setMessages([]);
    }
  };

  const fileToBase64 = (file) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(',')[1]);
      r.onerror = reject;
      r.readAsDataURL(file);
    });

  const fileToText = (file) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsText(file);
    });

  const loadJsonFile = async (file) => {
    try {
      const text = await fileToText(file);
      const data = JSON.parse(text);
      if (data.videos && Array.isArray(data.videos)) {
        setChannelJsonData(data);
        setJsonContext({ name: file.name, videoCount: data.videos.length, channelHandle: data.channel_handle });
      }
    } catch (err) {
      console.error('Failed to parse JSON:', err);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragOver(false);
    const files = [...e.dataTransfer.files];

    const jsonFiles = files.filter((f) => f.name.endsWith('.json') || f.type === 'application/json');
    const csvFiles = files.filter((f) => f.name.endsWith('.csv') || f.type === 'text/csv');
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));

    if (jsonFiles.length > 0) await loadJsonFile(jsonFiles[0]);

    if (csvFiles.length > 0) {
      const file = csvFiles[0];
      const text = await fileToText(file);
      const parsed = parseCSV(text);
      if (parsed) {
        setCsvContext({ name: file.name, ...parsed });
        const raw = parseCsvToRows(text);
        const { rows, headers } = enrichWithEngagement(raw.rows, raw.headers);
        setSessionCsvHeaders(headers);
        setSessionCsvRows(rows);
        setCsvDataSummary(computeDatasetSummary(rows, headers));
        setSessionSlimCsv(buildSlimCsv(rows, headers));
      }
    }

    if (imageFiles.length > 0) {
      const newImages = await Promise.all(
        imageFiles.map(async (f) => ({ data: await fileToBase64(f), mimeType: f.type, name: f.name }))
      );
      setImages((prev) => [...prev, ...newImages]);
    }
  };

  const handleFileSelect = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';

    const jsonFiles = files.filter((f) => f.name.endsWith('.json') || f.type === 'application/json');
    const csvFiles = files.filter((f) => f.name.endsWith('.csv') || f.type === 'text/csv');
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));

    if (jsonFiles.length > 0) await loadJsonFile(jsonFiles[0]);

    if (csvFiles.length > 0) {
      const text = await fileToText(csvFiles[0]);
      const parsed = parseCSV(text);
      if (parsed) {
        setCsvContext({ name: csvFiles[0].name, ...parsed });
        const raw = parseCsvToRows(text);
        const { rows, headers } = enrichWithEngagement(raw.rows, raw.headers);
        setSessionCsvHeaders(headers);
        setSessionCsvRows(rows);
        setCsvDataSummary(computeDatasetSummary(rows, headers));
        setSessionSlimCsv(buildSlimCsv(rows, headers));
      }
    }
    if (imageFiles.length > 0) {
      const newImages = await Promise.all(
        imageFiles.map(async (f) => ({ data: await fileToBase64(f), mimeType: f.type, name: f.name }))
      );
      setImages((prev) => [...prev, ...newImages]);
    }
  };

  const handlePaste = async (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageItems = items.filter((item) => item.type.startsWith('image/'));
    if (!imageItems.length) return;
    e.preventDefault();
    const newImages = await Promise.all(
      imageItems.map(
        (item) =>
          new Promise((resolve) => {
            const file = item.getAsFile();
            if (!file) return resolve(null);
            const reader = new FileReader();
            reader.onload = () => resolve({ data: reader.result.split(',')[1], mimeType: file.type, name: 'pasted-image' });
            reader.readAsDataURL(file);
          })
      )
    );
    setImages((prev) => [...prev, ...newImages.filter(Boolean)]);
  };

  const handleStop = () => { abortRef.current = true; };

  // Generate image via server API
  const generateImageViaAPI = async (prompt, anchorImageBase64, anchorImageMimeType) => {
    const response = await fetch('/api/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, imageBase64: anchorImageBase64 || null, imageMimeType: anchorImageMimeType || null }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Image generation failed');
    }
    return response.json();
  };

  // Resolve video index from message text using channelJsonData
  const resolveVideoIndex = useCallback((text, videos) => {
    if (!videos?.length) return 0;
    const lower = text.toLowerCase();

    // Ordinal
    const ordinals = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
    for (let i = 0; i < ordinals.length; i++) {
      if (lower.includes(ordinals[i])) return Math.min(i, videos.length - 1);
    }
    if (lower.includes('last')) return videos.length - 1;

    // Superlative
    if (lower.includes('most view')) return videos.reduce((bi, v, i) => v.view_count > videos[bi].view_count ? i : bi, 0);
    if (lower.includes('least view')) return videos.reduce((bi, v, i) => v.view_count < videos[bi].view_count ? i : bi, 0);
    if (lower.includes('most liked') || lower.includes('most like')) return videos.reduce((bi, v, i) => v.like_count > videos[bi].like_count ? i : bi, 0);
    if (lower.includes('longest')) return videos.reduce((bi, v, i) => v.duration_seconds > videos[bi].duration_seconds ? i : bi, 0);
    if (lower.includes('shortest')) return videos.reduce((bi, v, i) => v.duration_seconds < videos[bi].duration_seconds ? i : bi, 0);

    // Keyword match in title
    const words = lower.split(/\s+/).filter((w) => w.length > 3);
    let bestScore = -1, bestIdx = 0;
    for (let i = 0; i < videos.length; i++) {
      const titleLower = videos[i].title.toLowerCase();
      const score = words.filter((w) => titleLower.includes(w)).length;
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    return bestIdx;
  }, []);

  const handleSend = async () => {
    const text = input.trim();
    if ((!text && !images.length && !csvContext && !jsonContext) || streaming || !activeSessionId) return;

    let sessionId = activeSessionId;
    if (sessionId === 'new') {
      const title = chatTitle();
      const { id } = await createSession(username, 'youtube-assistant', title);
      sessionId = id;
      justCreatedSessionRef.current = true;
      setActiveSessionId(id);
      setSessions((prev) => [{ id, agent: 'youtube-assistant', title, createdAt: new Date().toISOString(), messageCount: 0 }, ...prev]);
    }

    const capturedCsv = csvContext;
    const capturedJson = jsonContext;
    const capturedJsonData = channelJsonData;
    const capturedImages = [...images];

    const userContent = text || (images.length ? '(Image)' : capturedJson ? `(JSON: ${capturedJson.name})` : '(CSV attached)');

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: userContent,
      timestamp: new Date().toISOString(),
      images: [...images],
      csvName: capturedCsv?.name || null,
      jsonName: capturedJson?.name || null,
    };

    setMessages((m) => [...m, userMsg]);
    setInput('');
    setImages([]);
    setCsvContext(null);
    setJsonContext(null);
    setStreaming(true);

    await saveMessage(sessionId, 'user', userContent, capturedImages.length ? capturedImages : null);

    const imageParts = capturedImages.map((img) => ({ mimeType: img.mimeType, data: img.data }));

    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'model')
      .map((m) => ({ role: m.role, content: m.content || messageText(m) }));

    const assistantId = `a-${Date.now()}`;
    setMessages((m) => [...m, { id: assistantId, role: 'model', content: '', timestamp: new Date().toISOString() }]);

    abortRef.current = false;

    let fullContent = '';
    let groundingData = null;
    let structuredParts = null;
    let toolResults = [];
    let toolCalls = [];

    try {
      // ── Route: YouTube JSON tool calling ──────────────────────────────────
      if (capturedJsonData?.videos?.length) {
        // Build JSON summary for context
        const videos = capturedJsonData.videos;
        const jsonSummary = `[YouTube Channel: ${capturedJsonData.channel_handle} | ${videos.length} videos]
Top 5 by views: ${videos.slice().sort((a, b) => b.view_count - a.view_count).slice(0, 5).map(v => v.title).join(', ')}
Date range: ${videos[videos.length-1]?.release_date?.slice(0,10)} to ${videos[0]?.release_date?.slice(0,10)}`;

        const nameContext = firstName && lastName ? `[Speaking with: ${firstName} ${lastName}]\n\n` : '';
        const prompt = `${nameContext}${jsonSummary}\n\nUser: ${text || 'Please analyze this YouTube channel data.'}`;

        const anchorImage = capturedImages[0];
        const { text: answer, toolResults: tResults, toolCalls: tCalls } = await chatWithYoutubeTools(
          history,
          prompt,
          videos,
          (toolName, args) => {
            // For play_video, resolve index from user text if not specified
            if (toolName === 'play_video' && (args.video_index === undefined || args.video_index === null)) {
              args.video_index = resolveVideoIndex(text, videos);
            }
            return executeYoutubeTool(toolName, args, videos, anchorImage?.data, anchorImage?.mimeType);
          }
        );

        fullContent = answer;
        toolResults = tResults || [];
        toolCalls = tCalls || [];

        // Handle image generation tool results
        const processedResults = [];
        for (const result of toolResults) {
          if (result._type === 'generate_image') {
            try {
              const genResult = await generateImageViaAPI(
                result.prompt,
                result.anchorImageBase64,
                result.anchorImageMimeType
              );
              processedResults.push({ _type: 'generated_image', imageBase64: genResult.imageBase64, mimeType: genResult.mimeType, prompt: result.prompt });
            } catch (err) {
              fullContent += `\n\n⚠️ Image generation failed: ${err.message}`;
            }
          } else {
            processedResults.push(result);
          }
        }
        toolResults = processedResults;

        setMessages((m) =>
          m.map((msg) =>
            msg.id === assistantId
              ? { ...msg, content: fullContent, toolResults, toolCalls, channelVideos: videos }
              : msg
          )
        );
      }
      // ── Route: CSV JS tools ───────────────────────────────────────────────
      else if (sessionCsvRows && !capturedCsv) {
        const PYTHON_ONLY = /\b(regression|scatter|histogram|seaborn|matplotlib|numpy|time.?series|heatmap|box.?plot|violin|distribut|linear.?model|logistic|forecast|trend.?line)\b/i;
        const wantPython = PYTHON_ONLY.test(text);

        if (!wantPython) {
          const sessionSummary = csvDataSummary || '';
          const slimCsvBlock = sessionSlimCsv ? `\n\nFull dataset:\n\`\`\`csv\n${sessionSlimCsv}\n\`\`\`` : '';
          const promptForGemini = `[CSV columns: ${sessionCsvHeaders?.join(', ')}]\n\n${sessionSummary}${slimCsvBlock}\n\n---\n\n${text}`;

          const { text: answer, charts: returnedCharts, toolCalls: returnedCalls } = await chatWithCsvTools(
            history, promptForGemini, sessionCsvHeaders,
            (toolName, args) => executeTool(toolName, args, sessionCsvRows)
          );
          fullContent = answer;
          const legacyCharts = returnedCharts || [];
          toolCalls = returnedCalls || [];

          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId
                ? { ...msg, content: fullContent, charts: legacyCharts.length ? legacyCharts : undefined, toolCalls: toolCalls.length ? toolCalls : undefined }
                : msg
            )
          );
        } else {
          // Fall through to streaming with code execution
          const PYTHON_ONLY_KW = /\b(regression|scatter|histogram|seaborn|matplotlib|numpy|time.?series|heatmap|box.?plot|violin|distribut|linear.?model|logistic|forecast|trend.?line)\b/i;
          const useCodeExec = PYTHON_ONLY_KW.test(text) || CODE_KEYWORDS.test(text);
          for await (const chunk of streamChat(history, text, imageParts, useCodeExec)) {
            if (abortRef.current) break;
            if (chunk.type === 'text') {
              fullContent += chunk.text;
              setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, content: fullContent } : msg));
            } else if (chunk.type === 'fullResponse') {
              structuredParts = chunk.parts;
              setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, content: '', parts: structuredParts } : msg));
            } else if (chunk.type === 'grounding') {
              groundingData = chunk.data;
            }
          }
        }
      }
      // ── Route: image generation directly requested ─────────────────────────
      else if (/\b(generate|create|make|draw)\s+(an?\s+)?(image|picture|photo|thumbnail|artwork|visual)/i.test(text) && capturedImages.length === 0 && !capturedJsonData) {
        // No JSON loaded, do image gen directly
        try {
          const genResult = await generateImageViaAPI(text, null, null);
          fullContent = 'Here is your generated image:';
          toolResults = [{ _type: 'generated_image', imageBase64: genResult.imageBase64, mimeType: genResult.mimeType, prompt: text }];
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId
                ? { ...msg, content: fullContent, toolResults }
                : msg
            )
          );
        } catch (err) {
          fullContent = `Image generation failed: ${err.message}`;
          setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, content: fullContent } : msg));
        }
      }
      // ── Route: image generation with anchor image ─────────────────────────
      else if (/\b(generate|create|make|draw)\s+(an?\s+)?(image|picture|photo|thumbnail|artwork|visual)/i.test(text) && capturedImages.length > 0) {
        try {
          const anchor = capturedImages[0];
          const genResult = await generateImageViaAPI(text, anchor.data, anchor.mimeType);
          fullContent = 'Here is your generated image based on the anchor image:';
          toolResults = [{ _type: 'generated_image', imageBase64: genResult.imageBase64, mimeType: genResult.mimeType, prompt: text }];
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId
                ? { ...msg, content: fullContent, toolResults }
                : msg
            )
          );
        } catch (err) {
          fullContent = `Image generation failed: ${err.message}`;
          setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, content: fullContent } : msg));
        }
      }
      // ── Route: default streaming (search) ────────────────────────────────
      else {
        // Build context-enriched prompt
        let userPrompt = text || (capturedImages.length ? 'What do you see in this image?' : 'Please analyze this data.');

        // Add user identity context
        const nameContext = firstName && lastName ? `[Speaking with: ${firstName} ${lastName} (username: ${username})]` : '';
        const fullPrompt = nameContext ? `${nameContext}\n\n${userPrompt}` : userPrompt;

        const useCodeExec = CODE_KEYWORDS.test(text) && !sessionCsvRows;
        for await (const chunk of streamChat(history, fullPrompt, imageParts, useCodeExec)) {
          if (abortRef.current) break;
          if (chunk.type === 'text') {
            fullContent += chunk.text;
            setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, content: fullContent } : msg));
          } else if (chunk.type === 'fullResponse') {
            structuredParts = chunk.parts;
            setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, content: '', parts: structuredParts } : msg));
          } else if (chunk.type === 'grounding') {
            groundingData = chunk.data;
          }
        }
      }
    } catch (err) {
      const errText = `Error: ${err.message}`;
      setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, content: errText } : msg));
      fullContent = errText;
    }

    if (groundingData) {
      setMessages((m) => m.map((msg) => msg.id === assistantId ? { ...msg, grounding: groundingData } : msg));
    }

    const savedContent = structuredParts
      ? structuredParts.filter((p) => p.type === 'text').map((p) => p.text).join('\n')
      : fullContent;
    await saveMessage(sessionId, 'model', savedContent, null, null, toolCalls.length ? toolCalls : null);

    setSessions((prev) => prev.map((s) => s.id === sessionId ? { ...s, messageCount: s.messageCount + 2 } : s));
    setStreaming(false);
    inputRef.current?.focus();
  };

  const removeImage = (i) => setImages((prev) => prev.filter((_, idx) => idx !== i));
  const activeSession = (sessions || []).find((s) => s.id === activeSessionId);

  const formatDate = (dateStr) => {
    const d = new Date(dateStr);
    const diffDays = Math.floor((Date.now() - d) / 86400000);
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays === 0) return `Today · ${time}`;
    if (diffDays === 1) return `Yesterday · ${time}`;
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${time}`;
  };

  return (
    <div className="chat-layout">
      {/* ── Sidebar ── */}
      <aside className="chat-sidebar">
        <div className="sidebar-top">
          <h1 className="sidebar-title">🎬 YT Analyzer</h1>
          <button className="new-chat-btn" onClick={handleNewChat}>+ New Chat</button>
        </div>

        <div className="sidebar-sessions">
          {(sessions || []).map((session) => (
            <div
              key={session.id}
              className={`sidebar-session${session.id === activeSessionId ? ' active' : ''}`}
              onClick={() => handleSelectSession(session.id)}
            >
              <div className="sidebar-session-info">
                <span className="sidebar-session-title">{session.title}</span>
                <span className="sidebar-session-date">{formatDate(session.createdAt)}</span>
              </div>
              <div className="sidebar-session-menu" onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === session.id ? null : session.id); }}>
                <span className="three-dots">⋮</span>
                {openMenuId === session.id && (
                  <div className="session-dropdown">
                    <button className="session-delete-btn" onClick={(e) => handleDeleteSession(session.id, e)}>Delete</button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="sidebar-footer">
          <div>
            <span className="sidebar-displayname">{displayName}</span>
            <span className="sidebar-username">@{username}</span>
          </div>
          <button onClick={onLogout} className="sidebar-logout">Log out</button>
        </div>
      </aside>

      {/* ── Main area ── */}
      <div className="chat-main">
        <header className="chat-header">
          <h2 className="chat-header-title">{activeSession?.title ?? 'New Chat'}</h2>
          {channelJsonData && (
            <span className="chat-json-badge">
              📊 {channelJsonData.channel_handle} ({channelJsonData.video_count} videos loaded)
            </span>
          )}
        </header>

        <div
          className={`chat-messages${dragOver ? ' drag-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          {messages.map((m) => (
            <div key={m.id} className={`chat-msg ${m.role}`}>
              <div className="chat-msg-meta">
                <span className="chat-msg-role">{m.role === 'user' ? displayName : '🎬 AI Analyzer'}</span>
                <span className="chat-msg-time">
                  {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              {m.csvName && <div className="msg-csv-badge">📄 {m.csvName}</div>}
              {m.jsonName && <div className="msg-json-badge">📊 {m.jsonName}</div>}

              {m.images?.length > 0 && (
                <div className="chat-msg-images">
                  {m.images.map((img, i) => (
                    <img key={i} src={`data:${img.mimeType};base64,${img.data}`} alt="" className="chat-msg-thumb" />
                  ))}
                </div>
              )}

              <div className="chat-msg-content">
                {m.role === 'model' ? (
                  m.parts ? <StructuredParts parts={m.parts} /> :
                  m.content ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown> :
                  <span className="thinking-dots"><span /><span /><span /></span>
                ) : m.content}
              </div>

              {/* YouTube tool results */}
              {m.toolResults?.length > 0 && (
                <ToolResultRenderer toolResults={m.toolResults} channelVideos={m.channelVideos} />
              )}

              {/* Legacy CSV charts */}
              {m.charts?.map((chart, ci) =>
                chart._chartType === 'engagement' ? (
                  <EngagementChart key={ci} data={chart.data} metricColumn={chart.metricColumn} />
                ) : null
              )}

              {/* Tool calls log */}
              {m.toolCalls?.length > 0 && (
                <details className="tool-calls-details">
                  <summary className="tool-calls-summary">🔧 {m.toolCalls.length} tool{m.toolCalls.length > 1 ? 's' : ''} used</summary>
                  <div className="tool-calls-list">
                    {m.toolCalls.map((tc, i) => (
                      <div key={i} className="tool-call-item">
                        <span className="tool-call-name">{tc.name}</span>
                        <span className="tool-call-args">{JSON.stringify(tc.args)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {/* Search sources */}
              {m.grounding?.groundingChunks?.length > 0 && (
                <div className="chat-msg-sources">
                  <span className="sources-label">Sources</span>
                  <div className="sources-list">
                    {m.grounding.groundingChunks.map((chunk, i) =>
                      chunk.web ? (
                        <a key={i} href={chunk.web.uri} target="_blank" rel="noreferrer" className="source-link">
                          {chunk.web.title || chunk.web.uri}
                        </a>
                      ) : null
                    )}
                  </div>
                  {m.grounding.webSearchQueries?.length > 0 && (
                    <div className="sources-queries">Searched: {m.grounding.webSearchQueries.join(' · ')}</div>
                  )}
                </div>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {dragOver && <div className="chat-drop-overlay">Drop JSON, CSV, or images here</div>}

        {/* ── Input area ── */}
        <div className="chat-input-area">
          {/* JSON chip */}
          {jsonContext && (
            <div className="json-chip">
              <span className="json-chip-icon">📊</span>
              <span className="json-chip-name">{jsonContext.name}</span>
              <span className="json-chip-meta">{jsonContext.videoCount} videos · {jsonContext.channelHandle}</span>
              <button className="json-chip-remove" onClick={() => { setJsonContext(null); setChannelJsonData(null); }} aria-label="Remove JSON">×</button>
            </div>
          )}

          {/* CSV chip */}
          {csvContext && (
            <div className="csv-chip">
              <span className="csv-chip-icon">📄</span>
              <span className="csv-chip-name">{csvContext.name}</span>
              <span className="csv-chip-meta">{csvContext.rowCount} rows · {csvContext.headers.length} cols</span>
              <button className="csv-chip-remove" onClick={() => setCsvContext(null)} aria-label="Remove CSV">×</button>
            </div>
          )}

          {/* Image previews */}
          {images.length > 0 && (
            <div className="chat-image-previews">
              {images.map((img, i) => (
                <div key={i} className="chat-img-preview">
                  <img src={`data:${img.mimeType};base64,${img.data}`} alt="" />
                  <button type="button" onClick={() => removeImage(i)} aria-label="Remove">×</button>
                </div>
              ))}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.csv,text/csv,.json,application/json"
            multiple
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />

          <div className="chat-input-row">
            <button
              type="button"
              className="attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={streaming}
              title="Attach image, CSV, or JSON"
            >
              📎
            </button>
            <input
              ref={inputRef}
              type="text"
              placeholder="Ask about the channel, request analysis, generate images, or play a video…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              onPaste={handlePaste}
              disabled={streaming}
            />
            {streaming ? (
              <button onClick={handleStop} className="stop-btn">■ Stop</button>
            ) : (
              <button onClick={handleSend} disabled={!input.trim() && !images.length && !csvContext && !jsonContext}>
                Send
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
