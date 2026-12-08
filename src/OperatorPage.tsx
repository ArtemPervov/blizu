import { useUiText } from "./lib";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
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
  AUDIT_ACTIONS,
  REPORT_CATEGORIES,
  type OperatorAudit,
  type OperatorListing,
  type OperatorPageResult,
  type OperatorReport,
  type OperatorSummary,
  type OperatorUser,
} from "../shared/operator";
import { api, date, json, useAuth, useToast } from "./lib";
import { listingPrice, listingCity } from "./listing-format";
import { OperatorMetrics } from "./components/OperatorMetrics";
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
  action: "block" | "unblock" | "verify" | "unverify" | "hide" | "restore" | "resume";
};
const tabs: { id: Tab; label: string; icon: typeof Flag }[] = [
  { id: "reports", label: "ui.reports", icon: Flag },
  { id: "users", label: "ui.users", icon: Users },
  { id: "listings", label: "ui.listings", icon: Eye },
  { id: "audit", label: "ui.auditLog", icon: BookOpen },
];
const states: Record<Tab, [string, string][]> = {
  users: [
    ["all", "ui.allUsers"],
    ["active", "ui.active"],
    ["blocked", "ui.blocked"],
    ["suspended", "ui.memberSuspended"],
    ["pending_charter", "ui.memberPendingCharter"],
    ["verified", "ui.verifiedProfiles"],
  ],
  listings: [
    ["all", "ui.allListings"],
    ["published", "ui.inTheCatalog"],
    ["hidden", "ui.hiddenByAnOperator3"],
    ["owner_blocked", "ui.authorBlocked"],
  ],
  reports: [
    ["open", "ui.awaitingReview"],
    ["all", "ui.allReports"],
    ["resolved", "ui.reviewed"],
    ["dismissed", "ui.dismissed"],
  ],
  audit: [["all", "ui.allActions"]],
};
const changeLabels = {
  resume: "ui.resumeMember",
  block: "ui.block",
  unblock: "ui.unblock",
  verify: "ui.markAsVerified",
  unverify: "ui.removeVerification",
  hide: "ui.hideListing",
  restore: "ui.restoreVisibility",
};
const changeDescriptions = {
  resume: "ui.resumeMemberDetails",
  block:
    "ui.activeSessionsWillEndListingsAndOpen",
  unblock:
    "ui.theMemberCanSignInAgainIndividually",
  verify:
    "ui.aVerificationMarkWillAppearOnThe",
  unverify: "ui.theVerificationMarkWillBeRemovedFrom",
  hide: "ui.theListingWillDisappearFromPublicPages",
  restore:
    "ui.restoreVisibilityForThisListingListingsBy",
};
const roleLabel = {
  customer: "ui.customer",
  provider: "ui.provider",
  arbiter: "ui.arbitrator",
};
const reportLabel = {
  open: "ui.awaitingReview2",
  resolved: "ui.reviewed2",
  dismissed: "ui.dismissed2",
};
const valueLabels: Record<string, string> = {
  open: "ui.awaitingReview2",
  resolved: "ui.reviewed2",
  dismissed: "ui.dismissed2",
  none: "ui.keepCurrentState",
  hide: "ui.hideListing",
  block: "ui.blockAccount",
};
const booleanLabel = (value: unknown) =>
  typeof value === "boolean"
    ? value
      ? "ui.yes"
      : "ui.no"
    : (valueLabels[String(value)] ?? String(value));
const stateLabel: Record<string, string> = {
  systemRoles: "ui.adminSystemRoles",
  blocked: "ui.block2",
  verified: "ui.verificationMark",
  hidden: "ui.hiddenStatus",
  isOperator: "ui.operatorAccess",
  status: "ui.status",
  action: "ui.action",
};
function Snapshot({ value }: { value: Record<string, unknown> }) {
  const tr = useUiText();
  return (
    <span>
      {Object.entries(value)
        .map(
          ([key, value]) =>
            `${tr(stateLabel[key] || key)}: ${Array.isArray(value) ? value.length ? value.map(role => tr(role === "admin" ? "ui.adminRole" : "ui.arbitrator")).join(", ") : tr("ui.adminNoSystemRoles") : tr(booleanLabel(value))}`,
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
  const tr = useUiText();
  const { user, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  const showMetrics = params.get("tab") === "metrics";
  const tab = (
    tabs.some((t) => t.id === params.get("tab"))
      ? params.get("tab")!
      : "reports"
  ) as Tab;
  const state = states[tab].some((s) => s[0] === params.get("state"))
    ? params.get("state")!
    : states[tab][0][0];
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
    enabled: !!user?.isOperator && !showMetrics,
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
          title={tr("ui.teamWorkspace")}
          description={tr("ui.signInToAnAccountWithOperator")}
        >
          <button className="button primary" onClick={requireLogin}>
            <UserRound size={17} />
            {tr("ui.signInToYourAccount")}
          </button>
        </Empty>
      </div>
    );
  if (!user.isOperator)
    return (
      <div className="page-shell refined-page">
        <Empty
          title={tr("ui.accessRestricted")}
          description={tr(
            "ui.theDashboardIsAvailableToStaffWith",
          )}
        >
          <Link className="button secondary" to="/dashboard">
            {tr("ui.backToMyAccount")}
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
        <Link to="/dashboard">{tr("ui.myAccount")}</Link>
        <span>/</span>
        <span>{tr("ui.operator")}</span>
      </div>
      <div className="workspace-heading operator-heading">
        <div>
          <span className="section-kicker">{tr("ui.blizuTeam")}</span>
          <h1>
            {tr("ui.moderation")} <em>{tr("ui.dashboard")}</em>
          </h1>
          <p>
            {tr("ui.operatorDashboardForUsersListingsAndReports")}
          </p>
        </div>
        <span className="operator-access-note">
          <ShieldCheck size={19} />
          {user.name}
          <small>{tr("ui.actionsAreRecordedInTheAuditLog")}</small>
        </span>
      </div>
      <div className="operator-metrics" aria-label={tr("ui.marketplaceOverview")}>
        <button onClick={() => selectTab("reports", "open")}>
          <span>
            <Flag size={17} />
            {tr("ui.awaitingAResponse")}
          </span>
          <strong>{summary.data?.openReports ?? "—"}</strong>
          <small>
            {tr("ui.userReports")}
            <ArrowUpRight size={15} />
          </small>
        </button>
        <button onClick={() => selectTab("users")}>
          <span>
            <Users size={17} />
            {tr("ui.users")}
          </span>
          <strong>{summary.data?.users ?? "—"}</strong>
          <small>
            {summary.data
              ? tr("ui.blocked2", summary.data.blockedUsers)
              : tr("ui.loadingOverview")}
            <ArrowUpRight size={15} />
          </small>
        </button>
        <button onClick={() => selectTab("listings", "published")}>
          <span>
            <Eye size={17} />
            {tr("ui.inTheCatalog")}
          </span>
          <strong>{summary.data?.publishedListings ?? "—"}</strong>
          <small>
            {tr("ui.availableListings")}
            <ArrowUpRight size={15} />
          </small>
        </button>
        <button onClick={() => selectTab("listings", "hidden")}>
          <span>
            <EyeOff size={17} />
            {tr("ui.hidden")}
          </span>
          <strong>{summary.data?.hiddenListings ?? "—"}</strong>
          <small>
            {tr("ui.moderationDecisions")}
            <ArrowUpRight size={15} />
          </small>
        </button>
      </div>
      {summary.error && (
        <p className="form-error" role="alert">
          {tr("ui.couldnTUpdateTheOverview")} {summary.error.message}
        </p>
      )}
      <nav
        className="workspace-tabs operator-tabs"
        aria-label={tr("ui.dashboardSections")}
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            aria-pressed={!showMetrics && tab === id}
            onClick={() => selectTab(id)}
          >
            <Icon size={16} />
            {tr(label)}
            {id === "reports" && !!summary.data?.openReports && (
              <span>{summary.data.openReports}</span>
            )}
          </button>
        ))}
        <button aria-pressed={showMetrics} onClick={() => setParams({ tab: "metrics" })}>
          <BarChart3 size={16} aria-hidden="true" />
          {tr("ui.productMetrics")}
        </button>
      </nav>
      {showMetrics && <OperatorMetrics userId={user.id} />}
      <div hidden={showMetrics}>
      <div className="operator-toolbar glass-panel">
        <form
          role="search"
          aria-label={tr("ui.searchDashboard")}
          onSubmit={(event) => {
            event.preventDefault();
            update({ q: search.trim() });
          }}
        >
          <Search size={18} />
          <label className="visually-hidden" htmlFor="operator-search">
            {tr("ui.searchDashboard")}
          </label>
          <input
            id="operator-search"
            type="search"
            maxLength={200}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === "users"
                ? tr("ui.nameEmailOrCity")
                : tab === "audit"
                  ? tr("ui.memberActionOrReason")
                  : tr("ui.titleMemberOrText")
            }
          />
          <button className="button secondary" type="submit">
            {tr("ui.search")}
          </button>
        </form>
        {tab !== "audit" && (
          <label>
            <span className="visually-hidden">{tr("ui.dashboardFilter")}</span>
            <select
              aria-label={tr("ui.dashboardFilter")}
              value={state}
              onChange={(e) => update({ state: e.target.value })}
            >
              {states[tab].map(([value, text]) => (
                <option key={value} value={value}>
                  {tr(text)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="operator-results">
        <span role="status">
          {isFetching ? tr("ui.refreshingData") : tr("ui.entries", total)}
        </span>
        {(q || state !== states[tab][0][0]) && (
          <button onClick={reset}>
            {tr("ui.resetFilters")}
            <X size={13} />
          </button>
        )}
      </div>
      <section
        className="operator-content"
        aria-label={tr(tabs.find((t) => t.id === tab)!.label)}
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
              q || state !== states[tab][0][0]
                ? tr("ui.noMatchingResults")
                : tab === "reports"
                  ? tr("ui.allCaughtUp2")
                  : tr("ui.noEntriesYet")
            }
            description={
              tab === "reports"
                ? tr("ui.newUserReportsWillAppearHere")
                : tab === "audit"
                  ? tr(
                      "ui.theReasonAndResultOfEachAction",
                    )
                  : tr("ui.changeTheFilterOrSearchQuery")
            }
          />
        ) : (
          <div className="operator-table-scroll">
            {tab === "users" && (
              <table className="operator-table" role="table">
                <caption className="visually-hidden">
                  {tr("ui.marketplaceUsers")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("ui.user")}</th>
                    <th scope="col">{tr("ui.status")}</th>
                    <th scope="col">{tr("ui.activity")}</th>
                    <th scope="col">{tr("ui.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorUser[]).map((item) => (
                    <tr key={item.id}>
                      <td
                        className="operator-main-cell"
                        data-label={tr("ui.user")}
                      >
                        <strong>{item.name}</strong>
                        <span>{item.email}</span>
                        <small>
                          {tr(roleLabel[item.role])} · {item.city}
                        </small>
                        {item.isOperator && (
                          <Badge>
                            <ShieldCheck size={12} />
                            {tr("ui.operator")}
                          </Badge>
                        )}
                      </td>
                      <td data-label={tr("ui.status")}>
                        <div className="operator-badges">
                          <Badge tone={item.blocked ? "attention" : "good"}>
                            {item.status === "suspended" ? tr("ui.memberSuspended") : item.status === "pending_charter" ? tr("ui.memberPendingCharter") : item.blocked ? tr("ui.blocked3") : tr("ui.active2")}
                          </Badge>
                          {item.verified && (
                            <Badge>
                              <BadgeCheck size={12} />
                              {tr("ui.verified")}
                            </Badge>
                          )}
                        </div>
                        {!!item.noShowCount && <small>{tr("ui.noShowCount", String(item.noShowCount))}</small>}
                        {item.blockReason && (
                          <p className="operator-reason">{item.blockReason}</p>
                        )}
                      </td>
                      <td data-label={tr("ui.activity")}>
                        <span>
                          {tr("ui.listings2")} {item.listingCount}
                        </span>
                        <small>
                          {tr("ui.orders4")} {item.orderCount}
                        </small>
                      </td>
                      <td
                        className="operator-actions"
                        data-label={tr("ui.actions")}
                      >
                        <div>
                          {item.status === "suspended" && (
                            <button className="button secondary" onClick={() => setChange({
                              resource: "users", id: item.id, title: item.name, action: "resume",
                            })}>{tr("ui.resumeMember")}</button>
                          )}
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
                              {item.blocked
                                ? tr("ui.unblock")
                                : tr("ui.block")}
                            </button>
                          )}
                          {(item.role === "provider" ||
                            (item.role === "customer" &&
                              item.listingCount > 0)) && (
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
                                ? tr("ui.removeVerification")
                                : tr("ui.markAsVerified")}
                            </button>
                          )}
                          {item.isOperator && (
                            <span className="muted small">
                              {tr("ui.accessIsManagedOnTheServer")}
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
                  {tr("ui.marketplaceListings")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("ui.listing")}</th>
                    <th scope="col">{tr("ui.author")}</th>
                    <th scope="col">{tr("ui.visibility")}</th>
                    <th scope="col">{tr("ui.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorListing[]).map((item) => (
                    <tr key={item.id}>
                      <td
                        className="operator-main-cell"
                        data-label={tr("ui.listing")}
                      >
                        <strong>{item.title}</strong>
                        <small>
                          {listingCity(item)} · {listingPrice(item)}
                        </small>
                      </td>
                      <td data-label={tr("ui.author")}>
                        <span>{item.providerName}</span>
                      </td>
                      <td data-label={tr("ui.visibility")}>
                        <div className="operator-badges">
                          {item.ownerBlocked && (
                            <Badge tone="attention">
                              {tr("ui.authorBlocked")}
                            </Badge>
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
                              ? tr("ui.hiddenByAnOperator2")
                              : item.ownerBlocked
                                ? tr("ui.unavailableInTheCatalog")
                                : tr("ui.inTheCatalog")}
                          </Badge>
                        </div>
                        {item.moderationReason && (
                          <p className="operator-reason">
                            {item.moderationReason}
                          </p>
                        )}
                      </td>
                      <td
                        className="operator-actions"
                        data-label={tr("ui.actions")}
                      >
                        <div>
                          <Link
                            className="button secondary"
                            to={`/listings/${item.id}`}
                          >
                            {tr("ui.view")}
                            <ArrowUpRight size={14} />
                          </Link>
                          <Link
                            className="button secondary"
                            to={`/listings/${item.id}?edit=1`}
                            state={{ from: `/operator?${params}` }}
                          >
                            {tr("ui.edit")}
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
                            {item.hidden ? tr("ui.restoreVisibility") : tr("ui.hide")}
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
                  {tr("ui.userReports")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("ui.report")}</th>
                    <th scope="col">{tr("ui.submittedBy")}</th>
                    <th scope="col">{tr("ui.status")}</th>
                    <th scope="col">{tr("ui.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorReport[]).map((item) => (
                    <tr key={item.id}>
                      <td
                        className="operator-main-cell"
                        data-label={tr("ui.report")}
                      >
                        <strong>{tr(REPORT_CATEGORIES[item.category])}</strong>
                        <span>{item.targetLabel}</span>
                        <p className="operator-excerpt">{item.description}</p>
                        <small>{date(item.createdAt)}</small>
                      </td>
                      <td data-label={tr("ui.submittedBy")}>
                        {item.reporterName}
                      </td>
                      <td data-label={tr("ui.status")}>
                        <Badge
                          tone={
                            item.status === "open" ? "attention" : "neutral"
                          }
                        >
                          {tr(reportLabel[item.status])}
                        </Badge>
                      </td>
                      <td
                        className="operator-actions"
                        data-label={tr("ui.actions")}
                      >
                        <button
                          className={`button ${item.status === "open" ? "primary" : "secondary"}`}
                          onClick={() => setReport(item)}
                        >
                          {item.status === "open"
                            ? tr("ui.review")
                            : tr("ui.viewDecision")}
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
                  {tr("ui.operatorAuditLog")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("ui.action")}</th>
                    <th scope="col">{tr("ui.member")}</th>
                    <th scope="col">{tr("ui.reason")}</th>
                    <th scope="col">{tr("ui.change")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as OperatorAudit[]).map((item) => (
                    <tr key={item.id}>
                      <td
                        className="operator-main-cell"
                        data-label={tr("ui.action")}
                      >
                        <strong>
                          {tr(AUDIT_ACTIONS[item.action] || item.action)}
                        </strong>
                        <span>{item.targetLabel}</span>
                        <small>{date(item.createdAt)}</small>
                      </td>
                      <td data-label={tr("ui.member")}>{item.actorName}</td>
                      <td data-label={tr("ui.reason")}>
                        <p className="preserve-lines">{item.reason}</p>
                      </td>
                      <td
                        className="operator-diff"
                        data-label={tr("ui.change")}
                      >
                        <small>{tr("ui.to")}</small>
                        <Snapshot value={item.before} />
                        <small>{tr("ui.after")}</small>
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
        <nav className="operator-pagination" aria-label={tr("ui.dashboardPages")}>
          <button
            className="button secondary"
            disabled={page === 1 || isFetching}
            onClick={() => update({ page: String(page - 1) })}
          >
            <ArrowLeft size={16} />
            {tr("ui.back")}
          </button>
          <span>
            {page} / {Math.ceil(data.total / data.pageSize)}
          </span>
          <button
            className="button secondary"
            disabled={page * data.pageSize >= data.total || isFetching}
            onClick={() => update({ page: String(page + 1) })}
          >
            {tr("ui.next")}
            <ArrowRight size={16} />
          </button>
        </nav>
      )}
      <p className="operator-footnote">
        <ShieldCheck size={15} />
        {tr(
          "ui.blocksAndVisibilityChangesAreReversibleOrder",
        )}
      </p>
      </div>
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
      toast("ui.decisionRecordedInTheAuditLog", "success");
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
  const tr = useUiText();
  const mutation = useOperatorChange(onClose);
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
      title={tr(changeLabels[change.action])}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <p className="operator-modal-target">{change.title}</p>
      <p className="modal-description">
        {tr(changeDescriptions[change.action])}
      </p>
      <form className="form-stack" onSubmit={submit}>
        <Field
          label={tr("ui.reasonForTheDecision")}
          hint={tr(
            "ui.theAuditLogRecordsTheAuthorReason",
          )}
        >
          <textarea
            aria-label={tr("ui.reasonForTheDecision")}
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
            {tr("ui.cancel2")}
          </button>
          <button className="button primary" disabled={mutation.isPending}>
            {mutation.isPending
              ? tr("ui.saving")
              : tr(changeLabels[change.action])}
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
  const tr = useUiText();
  const mutation = useOperatorChange(onClose);
  const [status, setStatus] = useState("resolved");
  const [action, setAction] = useState("none");
  const [resolution, setResolution] = useState("");
  return (
    <Modal
      title={tr("ui.reviewReport")}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <div className="operator-report-heading">
        <Badge tone={report.status === "open" ? "attention" : "neutral"}>
          {tr(reportLabel[report.status])}
        </Badge>
        <span>{date(report.createdAt)}</span>
      </div>
      <h3 className="operator-modal-target">{report.targetLabel}</h3>
      <p className="muted small">
        {tr(REPORT_CATEGORIES[report.category])} · {report.reporterName}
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
        {tr("ui.viewReportedItem")}
        <ArrowUpRight size={15} />
      </Link>
      {report.status !== "open" ? (
        <div className="operator-resolution">
          <strong>{tr("ui.decision")}</strong>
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
          <Field label={tr("ui.outcome")}>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setAction("none");
              }}
            >
              <option value="resolved">{tr("ui.reviewed2")}</option>
              <option value="dismissed">{tr("ui.dismissed2")}</option>
            </select>
          </Field>
          <Field label={tr("ui.moderationAction")}>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              disabled={status === "dismissed"}
            >
              <option value="none">{tr("ui.keepCurrentState2")}</option>
              {report.targetType === "listing" ? (
                <option value="hide">{tr("ui.hideListing")}</option>
              ) : (
                <option value="block">{tr("ui.blockAccount")}</option>
              )}
            </select>
          </Field>
          <Field
            label={tr("ui.decisionAndRationale")}
            hint={tr("ui.thePersonWhoSubmittedTheReportWill")}
          >
            <textarea
              aria-label={tr("ui.decisionAndRationale")}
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
            {mutation.isPending ? tr("ui.saving") : tr("ui.saveDecision")}
            <Check size={16} />
          </button>
        </form>
      )}
    </Modal>
  );
}
