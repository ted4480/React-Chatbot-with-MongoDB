import { GoogleGenerativeAI } from '@google/generative-ai';
import { CSV_TOOL_DECLARATIONS } from './csvTools';
import { YOUTUBE_TOOL_DECLARATIONS } from './youtubeTools';

const genAI = new GoogleGenerativeAI(process.env.REACT_APP_GEMINI_API_KEY || '');

// Per instructor note: Gemini 2.5 models are more reliable for tool calling.
// Gemini 2.0-flash is used for streaming (search/code) where speed matters.
// Override via .env: REACT_APP_GEMINI_MODEL_STREAM or REACT_APP_GEMINI_MODEL_TOOLS
const MODEL_STREAM = process.env.REACT_APP_GEMINI_MODEL_STREAM || 'gemini-2.5-pro';
// Use a stable, non-preview model for tool calling.
const MODEL_TOOLS  = process.env.REACT_APP_GEMINI_MODEL_TOOLS  || 'gemini-2.5-pro';
const MODEL = MODEL_STREAM; // alias for streaming paths

const SEARCH_TOOL = { googleSearch: {} };
const CODE_EXEC_TOOL = { codeExecution: {} };

export const CODE_KEYWORDS = /\b(plot|chart|graph|analyz|statistic|regression|correlat|histogram|visualiz|calculat|compute|run code|write code|execute|pandas|numpy|matplotlib|csv|data)\b/i;

let cachedPrompt = null;

async function loadSystemPrompt() {
  if (cachedPrompt) return cachedPrompt;
  try {
    const res = await fetch('/prompt_chat.txt');
    cachedPrompt = res.ok ? (await res.text()).trim() : '';
  } catch {
    cachedPrompt = '';
  }
  return cachedPrompt;
}

export const streamChat = async function* (history, newMessage, imageParts = [], useCodeExecution = false) {
  const systemInstruction = await loadSystemPrompt();
  const tools = useCodeExecution ? [CODE_EXEC_TOOL] : [SEARCH_TOOL];
  const model = genAI.getGenerativeModel({ model: MODEL, tools });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        { role: 'user', parts: [{ text: `Follow these instructions in every response:\n\n${systemInstruction}` }] },
        { role: 'model', parts: [{ text: "Got it! I'll follow those instructions." }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });

  const parts = [
    { text: newMessage },
    ...imageParts.map((img) => ({ inlineData: { mimeType: img.mimeType || 'image/png', data: img.data } })),
  ].filter((p) => p.text !== undefined || p.inlineData !== undefined);

  const result = await chat.sendMessageStream(parts);

  for await (const chunk of result.stream) {
    const chunkParts = chunk.candidates?.[0]?.content?.parts || [];
    for (const part of chunkParts) {
      if (part.text) yield { type: 'text', text: part.text };
    }
  }

  const response = await result.response;
  const allParts = response.candidates?.[0]?.content?.parts || [];

  const hasCodeExecution = allParts.some(
    (p) => p.executableCode || p.codeExecutionResult || (p.inlineData && p.inlineData.mimeType?.startsWith('image/'))
  );

  if (hasCodeExecution) {
    const structuredParts = allParts.map((p) => {
      if (p.text) return { type: 'text', text: p.text };
      if (p.executableCode) return { type: 'code', language: p.executableCode.language || 'PYTHON', code: p.executableCode.code };
      if (p.codeExecutionResult) return { type: 'result', outcome: p.codeExecutionResult.outcome, output: p.codeExecutionResult.output };
      if (p.inlineData?.mimeType?.startsWith('image/')) return { type: 'image', mimeType: p.inlineData.mimeType, data: p.inlineData.data };
      return null;
    }).filter(Boolean);
    yield { type: 'fullResponse', parts: structuredParts };
    return;
  }

  const groundingMeta = response.candidates?.[0]?.groundingMetadata;
  if (groundingMeta) yield { type: 'grounding', data: groundingMeta };
};

// ── Intent-based fallback: parse tool intent from plain text response ──────────
// Handles Gemini 2.x reliability issues where model returns text instead of fn call
function inferToolFromText(text, userMessage) {
  const msg = (userMessage + ' ' + text).toLowerCase();
  const inferredCalls = [];

  // plot_metric_vs_time
  if (/\b(plot|chart|graph|visualize|show.{0,10}over time|trend)\b/.test(msg)) {
    let metric = 'view_count';
    if (/like/.test(msg)) metric = 'like_count';
    else if (/comment/.test(msg)) metric = 'comment_count';
    else if (/duration|length/.test(msg)) metric = 'duration_seconds';
    else if (/engagement/.test(msg)) metric = 'engagement_ratio';
    inferredCalls.push({ name: 'plot_metric_vs_time', args: { metric } });
  }

  // compute_stats_json
  if (/\b(stat|average|mean|median|distribution|summary|how many|min|max)\b/.test(msg)) {
    let field = 'view_count';
    if (/like/.test(msg)) field = 'like_count';
    else if (/comment/.test(msg)) field = 'comment_count';
    else if (/duration|length/.test(msg)) field = 'duration_seconds';
    inferredCalls.push({ name: 'compute_stats_json', args: { field } });
  }

  // play_video — only if no stats/plot intent already
  if (inferredCalls.length === 0 && /\b(play|open|watch|show me the video)\b/.test(msg)) {
    inferredCalls.push({ name: 'play_video', args: { video_index: 0 } });
  }

  // generateImage
  if (/\b(generate|create|make|draw)\s+(an?\s+)?(image|picture|photo|thumbnail|artwork)\b/.test(msg)) {
    const promptMatch = userMessage.match(/(?:generate|create|make|draw)[^:]*?(?:image|picture|photo|thumbnail|artwork)[^:]*?(?:of|for|showing|depicting)\s+(.+)/i);
    inferredCalls.push({ name: 'generateImage', args: { prompt: promptMatch?.[1] || userMessage } });
  }

  return inferredCalls;
}

// Chat with YouTube JSON tools
// Uses MODEL_TOOLS (Gemini 2.5) which is more reliable for function calling.
// Falls back to intent inference if the model returns text without a function call.
export const chatWithYoutubeTools = async (history, newMessage, channelVideos, executeTool, userContext = '') => {
  const systemInstruction = await loadSystemPrompt();
  const model = genAI.getGenerativeModel({
    model: MODEL_TOOLS,
    tools: [{ functionDeclarations: YOUTUBE_TOOL_DECLARATIONS }],
    // toolConfig: force the model to use tools when relevant (Gemini 2.5 supports this)
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const systemPrefix = [
    ...(systemInstruction ? [
      { role: 'user', parts: [{ text: `Follow these instructions:\n\n${systemInstruction}` }] },
      { role: 'model', parts: [{ text: "Got it!" }] },
    ] : []),
    ...baseHistory,
  ];

  const chat = model.startChat({ history: systemPrefix });
  const messageToSend = userContext ? `[User identity: ${userContext}]\n\n${newMessage}` : newMessage;
  const result = await chat.sendMessage(messageToSend);
  const response = result.response;
  const parts = response.candidates?.[0]?.content?.parts || [];

  let text = '';
  const toolResults = [];
  const toolCalls = [];

  for (const part of parts) {
    if (part.text) text += part.text;
    if (part.functionCall) {
      const toolName = part.functionCall.name;
      const args = part.functionCall.args || {};
      const toolResult = executeTool(toolName, args);
      toolCalls.push({ name: toolName, args, result: toolResult });
      toolResults.push(toolResult);
    }
  }

  // ── Fallback: if Gemini returned text only (tool-calling unreliable per instructor note) ──
  if (toolCalls.length === 0 && text) {
    const inferred = inferToolFromText(text, newMessage);
    for (const infer of inferred) {
      console.warn(`[gemini] Tool call inferred from text: ${infer.name}`, infer.args);
      const toolResult = executeTool(infer.name, infer.args);
      toolCalls.push({ name: infer.name, args: infer.args, result: toolResult });
      toolResults.push(toolResult);
    }
  }

  return { text, toolResults, toolCalls };
};

// Chat with CSV tools (kept for backward compatibility)
export const chatWithCsvTools = async (history, newMessage, headers, executeTool) => {
  const systemInstruction = await loadSystemPrompt();
  const model = genAI.getGenerativeModel({
    model: MODEL_TOOLS,
    tools: [{ functionDeclarations: CSV_TOOL_DECLARATIONS }],
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        { role: 'user', parts: [{ text: `Follow these instructions:\n\n${systemInstruction}` }] },
        { role: 'model', parts: [{ text: "Got it!" }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });
  const result = await chat.sendMessage(newMessage);
  const response = result.response;
  const parts = response.candidates?.[0]?.content?.parts || [];

  let text = '';
  const charts = [];
  const toolCalls = [];

  for (const part of parts) {
    if (part.text) text += part.text;
    if (part.functionCall) {
      const toolName = part.functionCall.name;
      const args = part.functionCall.args || {};
      const toolResult = executeTool(toolName, args);
      toolCalls.push({ name: toolName, args, result: toolResult });
      if (toolResult?._chartType) charts.push(toolResult);
    }
  }

  return { text, charts, toolCalls };
};
