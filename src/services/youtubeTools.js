// Client-side tool execution for YouTube channel data

export const YOUTUBE_TOOL_DECLARATIONS = [
  {
    name: 'plot_metric_vs_time',
    description: 'Plot any numeric metric (view_count, like_count, comment_count, duration_seconds, engagement_ratio) from the loaded YouTube channel JSON against video release dates. Use when user asks to plot, chart, or visualize any metric over time.',
    parameters: {
      type: 'object',
      properties: {
        metric: {
          type: 'string',
          enum: ['view_count', 'like_count', 'comment_count', 'duration_seconds', 'engagement_ratio'],
          description: 'The numeric field to plot on Y axis',
        },
        title: {
          type: 'string',
          description: 'Optional chart title',
        },
      },
      required: ['metric'],
    },
  },
  {
    name: 'play_video',
    description: 'Display a clickable video card to open a YouTube video. Use when the user wants to play, open, or watch a specific video. Can match by title keywords, ordinal (first, second, last), or superlative (most viewed, least liked, longest).',
    parameters: {
      type: 'object',
      properties: {
        video_index: {
          type: 'number',
          description: 'Zero-based index of the video in the channel data array to play',
        },
      },
      required: ['video_index'],
    },
  },
  {
    name: 'compute_stats_json',
    description: 'Compute descriptive statistics (mean, median, std, min, max) for a numeric field in the channel JSON. Use when user asks for statistics, average, distribution, or summary of view_count, like_count, comment_count, or duration_seconds.',
    parameters: {
      type: 'object',
      properties: {
        field: {
          type: 'string',
          enum: ['view_count', 'like_count', 'comment_count', 'duration_seconds'],
          description: 'The numeric field to compute statistics for',
        },
      },
      required: ['field'],
    },
  },
  {
    name: 'generateImage',
    description: 'Generate an image using DALL-E 3 from a text prompt, optionally using an anchor image already in the chat. Use when user asks to generate, create, or make an image, thumbnail, artwork, or visual.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'The text prompt for image generation',
        },
        use_anchor_image: {
          type: 'boolean',
          description: 'Whether to use the anchor image dragged into the chat (if any)',
        },
      },
      required: ['prompt'],
    },
  },
];

function median(sorted) {
  const n = sorted.length;
  if (!n) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function stdDev(values, mean) {
  if (!values.length) return 0;
  const sq = values.map((v) => (v - mean) ** 2);
  return Math.sqrt(sq.reduce((a, b) => a + b, 0) / values.length);
}

export function executeYoutubeTool(toolName, args, channelVideos, anchorImageBase64, anchorImageMimeType) {
  switch (toolName) {
    case 'compute_stats_json': {
      const { field } = args;
      const values = channelVideos
        .map((v) => Number(v[field]))
        .filter((v) => !isNaN(v));
      if (!values.length) return { error: `No numeric data found for field: ${field}` };
      values.sort((a, b) => a - b);
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      return {
        _type: 'stats',
        field,
        mean: parseFloat(mean.toFixed(2)),
        median: parseFloat(median(values).toFixed(2)),
        std: parseFloat(stdDev(values, mean).toFixed(2)),
        min: values[0],
        max: values[values.length - 1],
      };
    }

    case 'plot_metric_vs_time': {
      return {
        _type: 'chart',
        metric: args.metric,
        title: args.title || null,
      };
    }

    case 'play_video': {
      const idx = Math.max(0, Math.min(args.video_index, channelVideos.length - 1));
      return {
        _type: 'video',
        video: channelVideos[idx],
      };
    }

    case 'generateImage': {
      // Signal to the UI that image generation is needed
      return {
        _type: 'generate_image',
        prompt: args.prompt,
        use_anchor_image: args.use_anchor_image || false,
        anchorImageBase64,
        anchorImageMimeType,
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}
