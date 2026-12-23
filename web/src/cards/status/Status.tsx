import { Card } from "../../components/card/Card";
import { Stats } from "../../components/stats/Stats";
import { duration, when } from "../../lib/format";
import { usePolling } from "../../lib/usePolling";

/** The example card: copy this folder for a new one. */
export function Status() {
  const { data, error } = usePolling<{ startedAt: number }>("/api/health", 5000);
  return (
    <Card title="Server" status={error ? "" : data ? "Running" : "Loading"}>
      {error && <p class="down" role="alert">{error}</p>}
      {data && <Stats items={[{ label: "Started", value: when(data.startedAt) }, { label: "Running for", value: duration(Date.now() - data.startedAt) }]} />}
    </Card>
  );
}
