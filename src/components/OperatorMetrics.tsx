import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { metricPeriods, type MetricPeriod, type ProductMetrics } from "../../shared/operator";
import { api, useI18n, useUiText } from "../lib";
import { ErrorState, Loading } from "./ui";

export function OperatorMetrics({ userId }: { userId: string }) {
  const tr = useUiText();
  const { language } = useI18n();
  const [days, setDays] = useState<MetricPeriod>("30");
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["operator", "metrics", userId, days],
    queryFn: () => api<ProductMetrics>(`/operator/metrics?days=${days}`),
  });
  const locale = language === "me" ? "sr-Latn-ME" : language;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  const response = data?.response;

  return (
    <section className="glass-panel operator-analytics" aria-labelledby="operator-analytics-title" aria-busy={isPending}>
      <div className="operator-analytics-header">
        <h2 id="operator-analytics-title">{tr("ui.productMetrics")}</h2>
        <div className="operator-analytics-period" role="group" aria-label={tr("ui.metricsPeriod")}>
          {metricPeriods.map((period) => (
            <button type="button" key={period} aria-pressed={days === period} onClick={() => setDays(period)}>
              {tr("ui.metricsPeriodDays", period)}
            </button>
          ))}
        </div>
      </div>
      {isPending && <Loading />}
      {error && <ErrorState error={error} retry={refetch} />}
      {data && response && (
        <>
          <dl className="operator-analytics-grid">
            {([
              ["ui.metricsNewAccounts", data.newAccounts],
              ["ui.metricsNewListings", data.newListings],
              ["ui.metricsRequests", data.requests],
              ["ui.metricsOffers", data.offers],
              ["ui.metricsDeals", data.deals],
              ["ui.metricsClosedDeals", data.closedDeals],
              ["ui.metricsFourHourResponse", response.measured ? percent.format(response.withinFourHours / response.measured) : "—"],
              ["ui.metricsAverageFirstResponse", response.averageMinutes === null ? "—" : tr("ui.metricsMinutes", number.format(response.averageMinutes))],
            ] as const).map(([label, value]) => (
              <div key={label}>
                <dt>{tr(label)}</dt>
                <dd>{typeof value === "number" ? number.format(value) : value}</dd>
              </div>
            ))}
          </dl>
          <h3>{tr("ui.metricsScenarios")}</h3>
          <dl className="operator-analytics-grid">
            {([
              ["ui.metricsListingDeals", data.scenarios.listing],
              ["ui.metricsLocalDeals", data.scenarios.localRequest],
              ["ui.metricsForeignDeals", data.scenarios.foreignOrder],
              ["ui.metricsLegacyDeals", data.scenarios.legacy],
            ] as const).map(([label, value]) => (
              <div key={label}><dt>{tr(label)}</dt><dd>{number.format(value)}</dd></div>
            ))}
          </dl>
          <p className="operator-analytics-note">
            {tr("ui.metricsFourHourDetails", number.format(response.withinFourHours), number.format(response.measured), number.format(response.overdueWithoutReply))}
          </p>
        </>
      )}
    </section>
  );
}
