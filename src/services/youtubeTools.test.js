import { executeYoutubeTool } from './youtubeTools';

const sampleVideos = [
  { title: 'Amazing Science', view_count: 1000000, like_count: 50000, comment_count: 1000, duration_seconds: 600, release_date: '2024-01-01T00:00:00Z', video_url: 'https://youtube.com/watch?v=abc', thumbnail_url: 'https://img.youtube.com/abc.jpg', video_id: 'abc' },
  { title: 'Quantum Physics', view_count: 500000, like_count: 20000, comment_count: 800, duration_seconds: 1200, release_date: '2024-02-01T00:00:00Z', video_url: 'https://youtube.com/watch?v=def', thumbnail_url: 'https://img.youtube.com/def.jpg', video_id: 'def' },
  { title: 'Black Holes', view_count: 2000000, like_count: 100000, comment_count: 5000, duration_seconds: 900, release_date: '2024-03-01T00:00:00Z', video_url: 'https://youtube.com/watch?v=ghi', thumbnail_url: 'https://img.youtube.com/ghi.jpg', video_id: 'ghi' },
];

describe('compute_stats_json', () => {
  test('computes correct stats for view_count', () => {
    const result = executeYoutubeTool('compute_stats_json', { field: 'view_count' }, sampleVideos);
    expect(result._type).toBe('stats');
    expect(result.mean).toBeCloseTo(1166666.67, 0);
    expect(result.min).toBe(500000);
    expect(result.max).toBe(2000000);
    expect(result.std).toBeGreaterThan(0);
  });

  test('computes median correctly', () => {
    const result = executeYoutubeTool('compute_stats_json', { field: 'like_count' }, sampleVideos);
    // sorted: 20000, 50000, 100000 — median is 50000
    expect(result.median).toBe(50000);
  });

  test('handles unknown field gracefully', () => {
    const result = executeYoutubeTool('compute_stats_json', { field: 'nonexistent_field' }, sampleVideos);
    expect(result.error).toBeDefined();
  });
});

describe('play_video', () => {
  test('returns video at correct index', () => {
    const result = executeYoutubeTool('play_video', { video_index: 1 }, sampleVideos);
    expect(result._type).toBe('video');
    expect(result.video.title).toBe('Quantum Physics');
  });

  test('clamps index to valid range', () => {
    const result = executeYoutubeTool('play_video', { video_index: 999 }, sampleVideos);
    expect(result._type).toBe('video');
    expect(result.video).toBeDefined();
  });

  test('handles index 0 (first video)', () => {
    const result = executeYoutubeTool('play_video', { video_index: 0 }, sampleVideos);
    expect(result.video.title).toBe('Amazing Science');
  });
});

describe('plot_metric_vs_time', () => {
  test('returns chart type result', () => {
    const result = executeYoutubeTool('plot_metric_vs_time', { metric: 'view_count', title: 'Views' }, sampleVideos);
    expect(result._type).toBe('chart');
    expect(result.metric).toBe('view_count');
  });

  test('returns engagement_ratio type', () => {
    const result = executeYoutubeTool('plot_metric_vs_time', { metric: 'engagement_ratio' }, sampleVideos);
    expect(result._type).toBe('chart');
    expect(result.metric).toBe('engagement_ratio');
  });
});

describe('generateImage', () => {
  test('returns generate_image signal with prompt', () => {
    const result = executeYoutubeTool('generateImage', { prompt: 'A blue mountain', use_anchor_image: false }, sampleVideos);
    expect(result._type).toBe('generate_image');
    expect(result.prompt).toBe('A blue mountain');
  });
});

describe('unknown tool', () => {
  test('returns error for unknown tool name', () => {
    const result = executeYoutubeTool('not_a_real_tool', {}, sampleVideos);
    expect(result.error).toBeDefined();
  });
});

// ── Edge case tests for stats computation ────────────────────────────────────

describe('compute_stats_json edge cases', () => {
  test('single video returns correct stats', () => {
    const single = [{ view_count: 42, like_count: 5, comment_count: 1, duration_seconds: 300 }];
    const result = executeYoutubeTool('compute_stats_json', { field: 'view_count' }, single);
    expect(result.mean).toBe(42);
    expect(result.median).toBe(42);
    expect(result.min).toBe(42);
    expect(result.max).toBe(42);
    expect(result.std).toBe(0);
  });

  test('handles zero values correctly', () => {
    const videos = [
      { view_count: 0, like_count: 0, comment_count: 0, duration_seconds: 0 },
      { view_count: 100, like_count: 10, comment_count: 5, duration_seconds: 120 },
    ];
    const result = executeYoutubeTool('compute_stats_json', { field: 'view_count' }, videos);
    expect(result.min).toBe(0);
    expect(result.max).toBe(100);
    expect(result.mean).toBe(50);
  });

  test('duration_seconds field works', () => {
    const result = executeYoutubeTool('compute_stats_json', { field: 'duration_seconds' }, sampleVideos);
    expect(result._type).toBe('stats');
    expect(result.field).toBe('duration_seconds');
    expect(result.min).toBe(600);
    expect(result.max).toBe(1200);
  });
});
