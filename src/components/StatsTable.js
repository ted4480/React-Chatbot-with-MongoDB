import './StatsTable.css';

function formatNum(v) {
  if (typeof v !== 'number') return v;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toFixed(2);
}

export default function StatsTable({ stats, field }) {
  if (!stats) return null;
  const rows = [
    { label: 'Mean', value: stats.mean },
    { label: 'Median', value: stats.median },
    { label: 'Std Dev', value: stats.std },
    { label: 'Min', value: stats.min },
    { label: 'Max', value: stats.max },
  ];

  return (
    <div className="stats-table-wrapper">
      <h4 className="stats-title">📊 Statistics: {field}</h4>
      <table className="stats-table">
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="stats-label">{r.label}</td>
              <td className="stats-value">{formatNum(r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
