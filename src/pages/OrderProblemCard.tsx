import { AlertCircle } from "lucide-react";
import { describeOrderProblem, type OrderProblem } from "../data/trade-feedback";

export default function OrderProblemCard({ problem, uncertain = false, onEdit }: { problem: OrderProblem; uncertain?: boolean; onEdit?: () => void }) {
  const notice = describeOrderProblem(problem, uncertain);
  return <section className="trade-problem" role="alert" aria-label={notice.title}>
    <div className="trade-problem-heading"><AlertCircle size={21} /><div><h3>{notice.title}</h3><p>{notice.context}</p></div></div>
    <p>{notice.summary}</p>
    {!!notice.metrics.length && <dl>{notice.metrics.map((metric) => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>}
    {notice.action && <p className="trade-problem-action">{notice.action}</p>}
    <div className="trade-problem-footer"><details><summary>查看{problem.provider || "IBKR"}原始提示</summary><p>{notice.raw}</p></details>{onEdit && !uncertain && <button type="button" className="button-v2" onClick={onEdit}>修改订单</button>}</div>
  </section>;
}
