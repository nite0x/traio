import type { Activity } from "../api/history";
import { activityCosts } from "../data/activity-cost";
import { formatExact } from "../data/history";

export default function ActivityTotalCost({ activity }: { activity: Activity }) {
  const costs = activityCosts(activity);
  return costs.length ? <>{costs.map((cost) => <div key={cost.currency}>
    {formatExact(cost.amount)} {cost.currency}<small>{cost.source}</small>
  </div>)}</> : <>—{activity.type === "security_transfer" && <small title="需要同步包含转入批次的 IBKR Flex Open Positions（Lots）成本明细；无法明确匹配的批次不会自动计入。">成本未同步</small>}</>;
}
