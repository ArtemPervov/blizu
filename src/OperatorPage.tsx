import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Flag,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import {
  type OperatorAudit,
  type OperatorListing,
  type OperatorPageResult,
  type OperatorReport,
  type OperatorSummary,
  type OperatorUser,
} from "../shared/operator";
import { api, date, fmt, json, tr, useAuth, useI18n, useToast } from "./lib";
import { listingPrice, listingCity } from "./listing-format";
import {
  Empty,
  ErrorState,
  Field,
  FormError,
  Loading,
  Modal,
} from "./components/ui";

type Tab = "reports" | "users" | "listings" | "audit";
type Row = OperatorUser | OperatorListing | OperatorReport | OperatorAudit;
type Change = {
  resource: "users" | "listings";
  id: string;
  title: string;
  action: "block" | "unblock" | "verify" | "unverify" | "hide" | "restore";
};
const TAB_IDS: Tab[] = ["reports", "users", "listings", "audit"];
const TAB_ICONS: Record<Tab, typeof Flag> = {
  reports: Flag,
  users: Users,
  listings: Eye,
  audit: BookOpen,
};
const STATE_IDS: Record<Tab, string[]> = {
  users: ["all", "active", "blocked", "verified"],
  listings: ["all", "published", "hidden", "owner_blocked"],
  reports: ["open", "all", "resolved", "dismissed"],
  audit: ["all"],
};
// Тексты панели на текущем языке (раздел "op" в locales/*.json)
const op = () => tr("op");
const lookup = (map: object, key: string) =>
  (map as Record<string, string>)[key] as string | undefined;
const stateText = (tab: Tab, id: string) => lookup(op().states[tab], id) ?? id;
const booleanLabel = (value: unknown) =>
  typeof value === "boolean"
    ? value
      ? op().yes
      : op().no
    : (lookup(op().report, String(value)) ??
      lookup(op().values, String(value)) ??
      String(value));
function Snapshot({ value }: { value: Record<string, unknown> }) {
  return (
    <span>
      {Object.entries(value)
        .map(
          ([key, value]) =>
            `${lookup(op().fields, key) || key}: ${booleanLabel(value)}`,
        )
        .join(" · ")}
    </span>
  );
}
function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "attention";
}) {
  return <span className={`operator-badge is-${tone}`}>{children}</span>;
}

export function OperatorPage({ requireLogin }: { requireLogin: () => void }) {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const o = t.op;
  const [params, setParams] = useSearchParams();
  const tab = (
    TAB_IDS.includes(params.get("tab") as Tab) ? params.get("tab")! : "reports"
  ) as Tab;
  const state = STATE_IDS[tab].includes(params.get("state") || "")
    ? params.get("state")!
    : STATE_IDS[tab][0];
  const q = (params.get("q") || "").slice(0, 200);
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number(params.get("page")) || 1)),
  );
  const [search, setSearch] = useState(q);
  const [change, setChange] = useState<Change | null>(null);
  const [report, setReport] = useState<OperatorReport | null>(null);
  useEffect(() => setSearch(q), [q]);
  const summary = useQuery({
    queryKey: ["operator", "summary", user?.id],
    queryFn: () => api<OperatorSummary>("/operator/summary"),
    enabled: !!user?.isOperator,
    refetchInterval: 30000,
  });
  const query = new URLSearchParams({
    q,
    state,
    page: String(page),
    pageSize: "20",
  });
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["operator", tab, query.toString(), user?.id],
    queryFn: () => api<OperatorPageResult<Row>>(`/operator/${tab}?${query}`),
    enabled: !!user?.isOperator,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === tab &&
      previousQuery.queryKey[3] === user?.id
        ? previous
        : undefined,
    refetchInterval: 30000,
  });
  function selectTab(tab: Tab, state?: string) {
    setParams({ tab, ...(state ? { state } : {}) });
  }
  function update(values: Record<string, string>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("tab", tab);
        next.delete("page");
        Object.entries(values).forEach(([key, value]) =>
          value ? next.set(key, value) : next.delete(key),
        );
        return next;
      },
      { preventScrollReset: true },
    );
  }
  useEffect(() => {
    if (
      data &&
      !isFetching &&
      data.total > 0 &&
      page > Math.ceil(data.total / data.pageSize)
    )
      update({ page: String(Math.ceil(data.total / data.pageSize)) });
  }, [data, isFetching, page]);
  if (loading)
    return (
      <div className="page-shell">
        <Loading />
      </div>
    );
  if (!user)
    return (
      <div className="page-shell refined-page">
        <Empty
          title={o.teamTitle}
          description={o.teamText}
        >
          <button className="button primary" onClick={requireLogin}>
            <UserRound size={17} />
            {t.auth.loginAccount}
          </button>
        </Empty>
      </div>
    );
  if (!user.isOperator)
    return (
      <div className="page-shell refined-page">
        <Empty
          title={o.deniedTitle}
          description={o.deniedText}
        >
          <Link className="button secondary" to="/dashboard">
            {t.favoritesPage.toDashboard}
            <ArrowRight size={16} />
          </Link>
        </Empty>
      </div>
    );
  const total = data?.total ?? 0;
  const reset = () => {
    setSearch("");
    selectTab(tab);
  };
  return (
    <div className="page-shell refined-page operator-page">
      <div className="page-breadcrumb">
        <Link to="/dashboard">{t.app.dashboard}</Link>
        <span>/</span>
        <span>{t.roles.operator}</span>
      </div>
      <div className="workspace-heading operator-heading">
        <div>
          <span className="section-kicker">{o.kicker}</span>
          <h1>
            {o.title1} <em>{o.title2}</em>
          </h1>
          <p>{o.subtitle}</p>
        </div>
        <span className="operator-access-note">
          <ShieldCheck size={19} />
          {user.name}
          <small>{o.logged}</small>
        </span>
      </div>
      <div className="operator-metrics" aria-label={o.summary}>
        <button onClick={() => selectTab("reports", "open")}>
          <span>
            <Flag size={17} />
            {o.awaiting}
          </span>
          <strong>{summary.data?.openReports ?? "—"}</strong>
          <small>
            {o.userReports}
            <ArrowUpRight size={15} />
          </small>
        </button>
        <button onClick={() => selectTab("users")}>
          <span>
            <Users size={17} />
            {o.users}
          </span>
          <strong>{summary.data?.users ?? "—"}</strong>
          <small>
            {summary.data
              ? fmt(o.blockedCount, { n: summary.data.blockedUsers })
              : o.loadingSummary}
            <ArrowUpRight size={15} />
          </small>
        </button>
        <button onClick={() => selectTab("listings", "published")}>
          <span>
            <Eye size={17} />
            {o.inCatalog}
          </span>
          <strong>{summary.data?.publishedListings ?? "—"}</strong>
          <small>
            {o.available}
            <ArrowUpRight size={15} />
          </small>
        </button>
        <button onClick={() => selectTab("listings", "hidden")}>
          <span>
            <EyeOff size={17} />
            {o.hidden}
          </span>
          <strong>{summary.data?.hiddenListings ?? "—"}</strong>
          <small>
            {o.moderation}
            <ArrowUpRight size={15} />
          </small>
        </button>
      </div>
      {summary.error && (
        <p className="form-error" role="alert">
          {fmt(o.summaryError, { error: summary.error.message })}
        </p>
      )}
      <nav className="workspace-tabs operator-tabs" aria-label={o.sections}>
        {TAB_IDS.map((id) => {
          const Icon = TAB_ICONS[id];
          return (
            <button
              key={id}
              aria-pressed={tab === id}
              onClick={() => selectTab(id)}
            >
              <Icon size={16} />
              {o.tabs[id]}
              {id === "reports" && !!summary.data?.openReports && (
                <span>{summary.data.openReports}</span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="operator-toolbar glass-panel">
        <form
          role="search"
          aria-label={o.search}
          onSubmit={(event) => {
            event.preventDefault();
            update({ q: search.trim() });
          }}
        >
          <Search size={18} />
          <label className="visually-hidden" htmlFor="operator-search">
            {o.search}
          </label>
          <input
            id="operator-search"
            type="search"
            maxLength={200}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === "users"
                ? o.searchUsers
                : tab === "audit"
                  ? o.searchAudit
                  : o.searchOther
            }
          />
          <button className="button secondary" type="submit">
            {t.find}
          </button>
        </form>
        {tab !== "audit" && (
          <label>
            <span className="visually-hidden">{o.filter}</span>
            <select
              aria-label={o.filter}
              value={state}
              onChange={(e) => update({ state: e.target.value })}
            >
              {STATE_IDS[tab].map((value) => (
                <option key={value} value={value}>
                  {stateText(tab, value)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="operator-results">
        <span role="status">
          {isFetching ? o.updating : fmt(o.records, { n: total })}
        </span>
        {(q || state !== STATE_IDS[tab][0]) && (
          <button onClick={reset}>
            {t.reset}
            <X size={13} />
          </button>
        )}
      </div>
      <section
        className="operator-content"
        aria-label={o.tabs[tab]}
        aria-busy={isFetching}
      >
        {isPending ? (
          <Loading />
        ) : error ? (
          <ErrorState error={error} retry={refetch} />
        ) : !data?.items.length ? (
          <Empty
            illustration={tab === "reports" ? "conversation" : "search"}
            title={
              q || state !== STATE_IDS[tab][0]
                ? o.nothing
                : tab === "reports"
                  ? o.calm
                  : o.noRecords
            }
            description={
              tab === "reports"
                ? o.reportsHint
                : tab === "audit"
                  ? o.auditHint
                  : o.otherHint
            }
          />
        ) : (
          <div className="operator-table-scroll">
            {tab === "users" && (
              <table className="operator-table" role="table">
                <caption className="visually-hidden">
                  {o.usersCaption}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{o.user}</th>
                    <th scope="col">{o.state}</th>
                    <th scope="col">{o.activity}</th>
                    <th scope="col">{o.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorUser[]).map((item) => (
                    <tr key={item.id}>
                      <td
                        className="operator-main-cell"
                        data-label={o.user}
                      >
                        <strong>{item.name}</strong>
                        <span>{item.email}</span>
                        <small>
                          {t.roles[item.role]} · {item.city}
                        </small>
                        {item.isOperator && (
                          <Badge>
                            <ShieldCheck size={12} />
                            {t.roles.operator}
                          </Badge>
                        )}
                      </td>
                      <td data-label={o.state}>
                        <div className="operator-badges">
                          <Badge tone={item.blocked ? "attention" : "good"}>
                            {item.blocked ? o.blocked : o.active}
                          </Badge>
                          {item.verified && (
                            <Badge>
                              <BadgeCheck size={12} />
                              {o.verified}
                            </Badge>
                          )}
                        </div>
                        {item.blockReason && (
                          <p className="operator-reason">{item.blockReason}</p>
                        )}
                      </td>
                      <td data-label={o.activity}>
                        <span>
                          {fmt(o.listingsCount, { n: item.listingCount })}
                        </span>
                        <small>{fmt(o.ordersCount, { n: item.orderCount })}</small>
                      </td>
                      <td className="operator-actions" data-label={o.actions}>
                        <div>
                          {!item.isOperator && (
                            <button
                              className={`button secondary ${item.blocked ? "" : "operator-danger"}`}
                              onClick={() =>
                                setChange({
                                  resource: "users",
                                  id: item.id,
                                  title: item.name,
                                  action: item.blocked ? "unblock" : "block",
                                })
                              }
                            >
                              {item.blocked ? o.change.unblock : o.block}
                            </button>
                          )}
                          {item.role === "provider" && (
                            <button
                              className="button secondary"
                              onClick={() =>
                                setChange({
                                  resource: "users",
                                  id: item.id,
                                  title: item.name,
                                  action: item.verified ? "unverify" : "verify",
                                })
                              }
                            >
                              {item.verified
                                ? o.change.unverify
                                : o.change.verify}
                            </button>
                          )}
                          {item.isOperator && (
                            <span className="muted small">
                              {o.serverManaged}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === "listings" && (
              <table className="operator-table" role="table">
                <caption className="visually-hidden">
                  {o.listingsCaption}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{o.listing}</th>
                    <th scope="col">{o.author}</th>
                    <th scope="col">{o.visibility}</th>
                    <th scope="col">{o.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorListing[]).map((item) => (
                    <tr key={item.id}>
                      <td
                        className="operator-main-cell"
                        data-label={o.listing}
                      >
                        <strong>{item.title}</strong>
                        <small>
                          {listingCity(item)} · {listingPrice(item)}
                        </small>
                      </td>
                      <td data-label={o.author}>
                        <span>{item.providerName}</span>
                      </td>
                      <td data-label={o.visibility}>
                        <div className="operator-badges">
                          {item.ownerBlocked && (
                            <Badge tone="attention">{o.ownerBlocked}</Badge>
                          )}
                          <Badge
                            tone={
                              item.hidden
                                ? "attention"
                                : item.ownerBlocked
                                  ? "neutral"
                                  : "good"
                            }
                          >
                            {item.hidden
                              ? o.hiddenByOperator
                              : item.ownerBlocked
                                ? o.notInCatalog
                                : o.inCatalog}
                          </Badge>
                        </div>
                        {item.moderationReason && (
                          <p className="operator-reason">
                            {item.moderationReason}
                          </p>
                        )}
                      </td>
                      <td className="operator-actions" data-label={o.actions}>
                        <div>
                          <Link
                            className="button secondary"
                            to={`/listings/${item.id}`}
                          >
                            {o.view}
                            <ArrowUpRight size={14} />
                          </Link>
                          <button
                            className="button secondary"
                            onClick={() =>
                              setChange({
                                resource: "listings",
                                id: item.id,
                                title: item.title,
                                action: item.hidden ? "restore" : "hide",
                              })
                            }
                          >
                            {item.hidden ? o.change.restore : o.hide}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === "reports" && (
              <table className="operator-table" role="table">
                <caption className="visually-hidden">
                  {o.reportsCaption}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{o.reportCol}</th>
                    <th scope="col">{o.sender}</th>
                    <th scope="col">{o.state}</th>
                    <th scope="col">{o.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorReport[]).map((item) => (
                    <tr key={item.id}>
                      <td className="operator-main-cell" data-label={o.reportCol}>
                        <strong>{t.reportCategory[item.category]}</strong>
                        <span>{item.targetLabel}</span>
                        <p className="operator-excerpt">{item.description}</p>
                        <small>{date(item.createdAt)}</small>
                      </td>
                      <td data-label={o.sender}>{item.reporterName}</td>
                      <td data-label={o.state}>
                        <Badge
                          tone={
                            item.status === "open" ? "attention" : "neutral"
                          }
                        >
                          {o.report[item.status]}
                        </Badge>
                      </td>
                      <td className="operator-actions" data-label={o.actions}>
                        <button
                          className={`button ${item.status === "open" ? "primary" : "secondary"}`}
                          onClick={() => setReport(item)}
                        >
                          {item.status === "open"
                            ? o.review
                            : o.viewDecision}
                          <ArrowUpRight size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === "audit" && (
              <table
                className="operator-table operator-audit-table"
                role="table"
              >
                <caption className="visually-hidden">
                  {o.auditCaption}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{o.action}</th>
                    <th scope="col">{o.participant}</th>
                    <th scope="col">{o.reason}</th>
                    <th scope="col">{o.changeCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorAudit[]).map((item) => (
                    <tr key={item.id}>
                      <td className="operator-main-cell" data-label={o.action}>
                        <strong>
                          {lookup(o.audit, item.action) || item.action}
                        </strong>
                        <span>{item.targetLabel}</span>
                        <small>{date(item.createdAt)}</small>
                      </td>
                      <td data-label={o.participant}>{item.actorName}</td>
                      <td data-label={o.reason}>
                        <p className="preserve-lines">{item.reason}</p>
                      </td>
                      <td className="operator-diff" data-label={o.changeCol}>
                        <small>{o.before}</small>
                        <Snapshot value={item.before} />
                        <small>{o.after}</small>
                        <Snapshot value={item.after} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
      {data && data.total > data.pageSize && (
        <nav className="operator-pagination" aria-label={o.pages}>
          <button
            className="button secondary"
            disabled={page === 1 || isFetching}
            onClick={() => update({ page: String(page - 1) })}
          >
            <ArrowLeft size={16} />
            {t.common.back}
          </button>
          <span>
            {page} / {Math.ceil(data.total / data.pageSize)}
          </span>
          <button
            className="button secondary"
            disabled={page * data.pageSize >= data.total || isFetching}
            onClick={() => update({ page: String(page + 1) })}
          >
            {t.common.next}
            <ArrowRight size={16} />
          </button>
        </nav>
      )}
      <p className="operator-footnote">
        <ShieldCheck size={15} />
        {o.footnote}
      </p>
      {change && (
        <ChangeModal change={change} onClose={() => setChange(null)} />
      )}
      {report && (
        <ReportReview report={report} onClose={() => setReport(null)} />
      )}
    </div>
  );
}

function useOperatorChange(onClose: () => void) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      api(path, { method: "PATCH", body: json(body) }),
    onSuccess: () => {
      qc.invalidateQueries({
        predicate: (q) =>
          [
            "operator",
            "listings",
            "listing",
            "favorites",
            "available-listings",
            "dashboard",
            "meta",
            "request",
            "requests",
            "discovery-requests",
            "notifications",
            "me",
          ].includes(String(q.queryKey[0])),
      });
      onClose();
      toast(tr("op").saved, "success");
    },
  });
}
function ChangeModal({
  change,
  onClose,
}: {
  change: Change;
  onClose: () => void;
}) {
  const mutation = useOperatorChange(onClose);
  const { t } = useI18n();
  const o = t.op;
  const [reason, setReason] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate({
      path: `/operator/${change.resource}/${change.id}`,
      body: { action: change.action, reason },
    });
  }
  return (
    <Modal
      title={o.change[change.action]}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <p className="operator-modal-target">{change.title}</p>
      <p className="modal-description">{o.changeText[change.action]}</p>
      <form className="form-stack" onSubmit={submit}>
        <Field
          label={o.decisionReason}
          hint={o.decisionHint}
        >
          <textarea
            aria-label={o.decisionReason}
            required
            minLength={10}
            maxLength={2000}
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            autoFocus
          />
        </Field>
        <FormError message={mutation.error?.message} />
        <div className="operator-modal-actions">
          <button
            type="button"
            className="button secondary"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            {o.cancel}
          </button>
          <button className="button primary" disabled={mutation.isPending}>
            {mutation.isPending ? t.pg.saving : o.change[change.action]}
            <Check size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
function ReportReview({
  report,
  onClose,
}: {
  report: OperatorReport;
  onClose: () => void;
}) {
  const mutation = useOperatorChange(onClose);
  const { t } = useI18n();
  const o = t.op;
  const [status, setStatus] = useState("resolved");
  const [action, setAction] = useState("none");
  const [resolution, setResolution] = useState("");
  return (
    <Modal
      title={o.reviewTitle}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <div className="operator-report-heading">
        <Badge tone={report.status === "open" ? "attention" : "neutral"}>
          {o.report[report.status]}
        </Badge>
        <span>{date(report.createdAt)}</span>
      </div>
      <h3 className="operator-modal-target">{report.targetLabel}</h3>
      <p className="muted small">
        {t.reportCategory[report.category]} · {report.reporterName}
      </p>
      <p className="operator-report-text">{report.description}</p>
      <Link
        className="quiet-link"
        to={
          report.targetType === "listing"
            ? `/listings/${report.targetId}`
            : `/operator?tab=users&q=${encodeURIComponent(report.targetId)}`
        }
        onClick={onClose}
      >
        {o.viewTarget}
        <ArrowUpRight size={15} />
      </Link>
      {report.status !== "open" ? (
        <div className="operator-resolution">
          <strong>{o.decision}</strong>
          <p>{report.resolution}</p>
          <small>
            {report.resolvedByName} · {date(report.updatedAt)}
          </small>
        </div>
      ) : (
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate({
              path: `/operator/reports/${report.id}`,
              body: { status, action, resolution },
            });
          }}
        >
          <Field label={t.pg.result}>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setAction("none");
              }}
            >
              <option value="resolved">{o.report.resolved}</option>
              <option value="dismissed">{o.report.dismissed}</option>
            </select>
          </Field>
          <Field label={o.objectAction}>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              disabled={status === "dismissed"}
            >
              <option value="none">{o.keepState}</option>
              {report.targetType === "listing" ? (
                <option value="hide">{o.values.hide}</option>
              ) : (
                <option value="block">{o.values.block}</option>
              )}
            </select>
          </Field>
          <Field
            label={o.decisionBasis}
            hint={o.basisHint}
          >
            <textarea
              aria-label={o.decisionBasis}
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
            />
          </Field>
          <FormError message={mutation.error?.message} />
          <button className="button primary full" disabled={mutation.isPending}>
            {mutation.isPending ? t.pg.saving : o.saveDecision}
            <Check size={16} />
          </button>
        </form>
      )}
    </Modal>
  );
}
