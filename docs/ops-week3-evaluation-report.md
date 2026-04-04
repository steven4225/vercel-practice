# 运维策略 Agent Week 3 评估汇总（导出）

- 导出时间：2026-04-02
- 数据来源：
  - `.agent-observability/incident-reports.json`
  - `.agent-observability/incident-labels.json`
  - `.agent-observability/agent-runs.json`

## 1. 数据概览
- Incident Reports：0
- Incident Labels：0
- Agent Runs：0

## 2. 核心指标
- `evaluatedReports`: 0
- `labeledReports`: 0
- `unlabeledReports`: 0
- `top1HitRate`: 0
- `top3HitRate`: 0
- `highConfidenceFalsePositiveRate`: 0

## 3. 当前结论
- 目前为初始化基线，尚无可用于统计的诊断与标注样本。
- Week 3 功能链路已具备：报告生成、人工标注、评估计算。
- 下一步需要先积累样本，评估指标才有统计意义。

## 4. 建议的最小采样量
- 先生成并标注 20 条 incident report，做第一轮回放评估。
- 达到 50 条后再看 Top1/Top3 命中率趋势。
- 达到 100 条后再评估高置信误报率是否稳定。

## 5. 复测指令（建议）
1. 生成报告：`诊断 ... 并生成 incident report`
2. 列表取 reportId：`列出最近 10 条 incident reports`
3. 标注真值：`给 reportId=xxx 标注真实根因为 ...`
4. 评估：`评估最近 200 条报告的 Top1/Top3 命中率`

