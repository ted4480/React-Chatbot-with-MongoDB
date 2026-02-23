import { useState, useCallback } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Label
} from 'recharts';
import './MetricChart.css';

const METRIC_LABELS = {
  view_count: 'Views',
  like_count: 'Likes',
  comment_count: 'Comments',
  duration_seconds: 'Duration (sec)',
  engagement_ratio: 'Engagement Ratio',
};

function formatNum(v) {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

export default function MetricChart({ videos, metric, title }) {
  const [enlarged, setEnlarged] = useState(false);

  const metricLabel = METRIC_LABELS[metric] || metric;
  const chartTitle = title || `${metricLabel} Over Time`;

  const data = [...videos]
    .filter((v) => v.release_date)
    .sort((a, b) => new Date(a.release_date) - new Date(b.release_date))
    .map((v) => {
      let value;
      if (metric === 'engagement_ratio') {
        value = v.view_count > 0 ? parseFloat(((v.like_count / v.view_count) * 100).toFixed(3)) : 0;
      } else {
        value = v[metric] ?? 0;
      }
      return {
        date: new Date(v.release_date).toLocaleDateString([], { month: 'short', day: 'numeric', year: '2-digit' }),
        value,
        title: v.title,
      };
    });

  const handleDownload = useCallback(() => {
    const csv = ['Date,Value,Title', ...data.map((d) => `"${d.date}",${d.value},"${d.title.replace(/"/g, '""')}"`)].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${metric}_over_time.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [data, metric]);

  const chart = (
    <ResponsiveContainer width="100%" height={enlarged ? 420 : 260}>
      <LineChart data={data} margin={{ top: 10, right: 20, left: 10, bottom: 60 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
        <XAxis dataKey="date" angle={-40} textAnchor="end" tick={{ fontSize: 11 }} interval="preserveStartEnd">
          <Label value="Release Date" position="insideBottom" offset={-50} style={{ fontSize: 12, fill: '#666' }} />
        </XAxis>
        <YAxis tickFormatter={formatNum} tick={{ fontSize: 11 }} width={60} />
        <Tooltip
          formatter={(v, _name, entry) => [formatNum(v), metricLabel]}
          labelFormatter={(label, payload) => {
            const p = payload?.[0]?.payload;
            return p ? `${p.title.slice(0, 40)}…` : label;
          }}
        />
        <Line type="monotone" dataKey="value" stroke="#00356b" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );

  return (
    <>
      <div className="metric-chart-wrapper">
        <div className="metric-chart-header">
          <span className="metric-chart-title">{chartTitle}</span>
          <div className="metric-chart-actions">
            <button onClick={handleDownload} className="chart-btn" title="Download CSV">⬇ CSV</button>
            <button onClick={() => setEnlarged(true)} className="chart-btn" title="Enlarge">⛶</button>
          </div>
        </div>
        {chart}
      </div>

      {enlarged && (
        <div className="chart-lightbox" onClick={() => setEnlarged(false)}>
          <div className="chart-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <div className="metric-chart-header">
              <span className="metric-chart-title">{chartTitle}</span>
              <div className="metric-chart-actions">
                <button onClick={handleDownload} className="chart-btn">⬇ CSV</button>
                <button onClick={() => setEnlarged(false)} className="chart-btn">✕ Close</button>
              </div>
            </div>
            {chart}
          </div>
        </div>
      )}
    </>
  );
}
