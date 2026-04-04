"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type DashboardResponse = {
  generatedAt: string;
  health: {
    totalRuns: number;
    latestP95Ms: number;
    latestErrorRate: number;
    trend: Array<{ bucket: string; total: number; errorRate: number; avgMs: number; p95Ms: number }>;
  };
  quality: {
    reports: number;
    labels: number;
    coverage: number;
    top1HitRate: number;
    top3HitRate: number;
    highConfidenceFalsePositiveRate: number;
  };
  timeline: {
    p99Series: Array<{ ts: string; value: number }>;
    errorRateSeries: Array<{ ts: string; value: number }>;
    changes: Array<{ ts: string; type: string; service: string; summary: string; actor: string }>;
  };
  error?: string;
};

function formatPct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatTime(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

function LineChart({
  series,
  color,
  height = 180
}: {
  series: Array<{ ts: string; value: number }>;
  color: string;
  height?: number;
}) {
  const width = 720;
  const padding = 20;
  const values = series.map((item) => item.value);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 1;
  const span = max - min === 0 ? 1 : max - min;

  const points = series.map((item, index) => {
    const x =
      series.length <= 1
        ? width / 2
        : padding + (index / (series.length - 1)) * (width - padding * 2);
    const y = height - padding - ((item.value - min) / span) * (height - padding * 2);
    return `${x},${y}`;
  });

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="viz-svg">
      <rect x="0" y="0" width={width} height={height} fill="transparent" />
      <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#cfd6cd" />
      <polyline fill="none" stroke={color} strokeWidth="3" points={points.join(" ")} />
    </svg>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const response = await fetch("/api/dashboard", { cache: "no-store" });
        const json = (await response.json()) as DashboardResponse;
        if (!active) return;
        if (!response.ok || json.error) {
          setError(json.error ?? "Failed to load dashboard.");
          return;
        }
        setData(json);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unknown dashboard error.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const qualityBars = useMemo(() => {
    if (!data) return [];
    return [
      { label: "Coverage", value: data.quality.coverage, tone: "teal" },
      { label: "Top1 Hit", value: data.quality.top1HitRate, tone: "blue" },
      { label: "Top3 Hit", value: data.quality.top3HitRate, tone: "green" },
      { label: "High-Conf FP", value: data.quality.highConfidenceFalsePositiveRate, tone: "orange" }
    ];
  }, [data]);

  return (
    <main className="dashboard-shell">
      <header className="dashboard-head">
        <div>
          <p className="kicker">Ops Strategy Agent</p>
          <h1>Reliability Dashboard</h1>
          <p className="hero-text">更直观地查看运行健康、诊断质量和事件时间线。</p>
        </div>
        <Link className="back-link" href="/">
          返回控制台
        </Link>
      </header>

      {loading ? <p className="muted">Loading dashboard...</p> : null}
      {error ? <p className="error-text">{error}</p> : null}

      {data ? (
        <section className="dashboard-grid">
          <article className="card">
            <h2>运行健康看板</h2>
            <div className="metric-strip">
              <div>
                <span>Total Runs</span>
                <strong>{data.health.totalRuns}</strong>
              </div>
              <div>
                <span>Latest P95</span>
                <strong>{data.health.latestP95Ms} ms</strong>
              </div>
              <div>
                <span>Latest Error Rate</span>
                <strong>{formatPct(data.health.latestErrorRate)}</strong>
              </div>
            </div>
            <div className="chart-grid">
              <div>
                <h3>P95 延迟趋势</h3>
                <LineChart
                  series={data.health.trend.map((item) => ({ ts: item.bucket, value: item.p95Ms }))}
                  color="#0e7c66"
                />
              </div>
              <div>
                <h3>错误率趋势</h3>
                <LineChart
                  series={data.health.trend.map((item) => ({
                    ts: item.bucket,
                    value: item.errorRate * 100
                  }))}
                  color="#a65f2f"
                />
              </div>
            </div>
          </article>

          <article className="card">
            <h2>诊断质量看板</h2>
            <div className="metric-strip">
              <div>
                <span>Reports</span>
                <strong>{data.quality.reports}</strong>
              </div>
              <div>
                <span>Labels</span>
                <strong>{data.quality.labels}</strong>
              </div>
              <div>
                <span>Coverage</span>
                <strong>{formatPct(data.quality.coverage)}</strong>
              </div>
            </div>
            <div className="quality-list">
              {qualityBars.map((item) => (
                <div key={item.label} className="quality-row">
                  <div className="quality-row-head">
                    <span>{item.label}</span>
                    <strong>{formatPct(item.value)}</strong>
                  </div>
                  <div className="quality-track">
                    <div
                      className={`quality-fill ${item.tone}`}
                      style={{ width: `${Math.max(4, Math.min(100, item.value * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="card full">
            <h2>事件与变更时间线</h2>
            <p className="muted">指标曲线叠加下方变更列表，用于做时间相关性判断。</p>
            <div className="chart-grid">
              <div>
                <h3>feed_api_p99_ms</h3>
                <LineChart series={data.timeline.p99Series} color="#0b6f86" />
              </div>
              <div>
                <h3>feed_api_error_rate (%)</h3>
                <LineChart series={data.timeline.errorRateSeries} color="#ba5a21" />
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Type</th>
                    <th>Service</th>
                    <th>Summary</th>
                    <th>Actor</th>
                  </tr>
                </thead>
                <tbody>
                  {data.timeline.changes.map((change) => (
                    <tr key={`${change.ts}-${change.service}-${change.type}`}>
                      <td>{formatTime(change.ts)}</td>
                      <td>{change.type}</td>
                      <td>{change.service}</td>
                      <td>{change.summary}</td>
                      <td>{change.actor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      ) : null}
    </main>
  );
}

