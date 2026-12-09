import { hasSystemRole } from "../shared/types";
import { useUiText } from "./lib";
import { UserAvatar } from "./components/UserAvatar";
import { useState, type ReactNode } from "react";
import { Link, NavLink, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  CircleAlert,
  Heart,
  LayoutDashboard,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserRoundCog,
  Truck,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import {
  STATUS_LABELS,
  type Incident,
  type Listing,
  type Order,
  type ServiceRequest,
  type User,
} from "../shared/types";
import { api, date, euro, plural, useAuth, useI18n } from "./lib";
import { Empty, ErrorState, ListingCard, Loading } from "./components/ui";
import { RequestCard } from "./pages";
import type { CreateAction } from "./App";
import { OrderProgress } from "./components/OrderProgress";
import { getOrderAction } from "./order-state";
import { BrandSpark } from "./components/BrandIllustration";
import { cityName, orderHelpPath } from "./market-copy";
import { ProfileEditor } from "./components/ProfileEditor";
import {ListingDeletion} from './components/ListingDeletion';

type WorkspaceData = {
  orders: Order[];
  requests: ServiceRequest[];
  listings: Listing[];
  incidents: Incident[];
};
function useWorkspace(user?: User | null) {
  return useQuery({
    queryKey: ["dashboard", user?.id],
    queryFn: () => api<WorkspaceData>("/dashboard"),
    enabled: !!user,
    refetchInterval: 30000,
  });
}
const active = (order: Order) =>
  order.workflowVersion===2 ? !["COMPLETED","CLOSED","CANCELLED"].includes(order.dealStatus??"") : !["completed", "resolved"].includes(order.status);
const completed = (order: Order) => order.workflowVersion===2
  ? ['COMPLETED','CLOSED'].includes(order.dealStatus??'')
  : ['completed','resolved','closed'].includes(order.status);
const newest = (a: Order, b: Order) => b.createdAt.localeCompare(a.createdAt);

function AccountRequired({ onLogin }: { onLogin: () => void }) {
  const tr = useUiText();
  return (
    <div className="page-shell refined-page">
      <Empty
        title={tr("ui.yourActivityInOnePlace")}
        description={tr(
          "ui.signInToSeeYourRequestsOrders",
        )}
      >
        <button className="button primary" onClick={onLogin}>
          <UserRound size={17} />
          {tr("ui.signInToYourAccount")}
        </button>
      </Empty>
    </div>
  );
}
export function WorkspaceFrame({
  user,
  children,
}: {
  user: User;
  children: ReactNode;
}) {
  const tr = useUiText();
  const { language } = useI18n();
  return (
    <div className="page-shell workspace-page refined-page">
      <div className="page-breadcrumb">
        <Link to="/">{tr("ui.home")}</Link>
        <span>/</span>
        <span>{tr("ui.myWorkspace")}</span>
      </div>
      <div className="workspace-layout">
        <aside className="workspace-sidebar glass-panel">
          <div className="profile-summary">
            <span className="profile-monogram">
              <UserAvatar user={user} />
            </span>
            <strong>{user.name}</strong>
            <span className="profile-role">
              {tr(hasSystemRole(user, "admin") ? "ui.adminRole" : hasSystemRole(user, "arbiter") ? "ui.arbitrator" : "ui.blizuMember")}
              {user.isOperator && tr("ui.operator2")}
              {user.verified && (
                <BadgeCheck size={15} aria-label={tr("ui.verifiedProfile")} />
              )}
            </span>
          </div>
          <nav className="workspace-nav" aria-label={tr("ui.myWorkspace")}>
            <NavLink to="/dashboard" end>
              <LayoutDashboard size={18} />
              {tr("ui.overview")}
              <ArrowUpRight size={14} />
            </NavLink>
            <NavLink to="/orders">
              <Package size={18} />
              {tr("ui.myOrders")}
              <ArrowUpRight size={14} />
            </NavLink>
            <NavLink to="/favorites">
              <Heart size={18} />
              {tr("ui.favorites")}
              <ArrowUpRight size={14} />
            </NavLink>
            <NavLink to="/dashboard/profile">
              <UserRoundCog size={18} />
              {tr("ui.profile")}
              <ArrowUpRight size={14} />
            </NavLink>
            <NavLink to="/dashboard/messages">
              <MessageCircle size={18} />
              {tr("ui.messages")}
              <ArrowUpRight size={14} />
            </NavLink>
            {hasSystemRole(user, "admin") && <NavLink to="/admin"><ShieldCheck size={18}/>{tr("ui.adminPageTitle")}<ArrowUpRight size={14}/></NavLink>}
            {user.isOperator && (
              <NavLink to="/operator">
                <ShieldCheck size={18} />
                {tr("ui.operator")}
                <ArrowUpRight size={14} />
              </NavLink>
            )}
          </nav>
          <div className="profile-details">
            <span>
              <MapPin size={14} />
              {cityName(user.city, language)}
            </span>
            <span className="profile-rating">
              <ShieldCheck size={14} />
              {tr("ui.rating")} {user.rating.toFixed(1)}
            </span>
          </div>
        </aside>
        <div className="workspace-content">{children}</div>
      </div>
    </div>
  );
}
export function ProfilePage({ requireLogin }: { requireLogin: () => void }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <AccountRequired onLogin={requireLogin} />;
  return (
    <WorkspaceFrame user={user}>
      <ProfileEditor key={user.id} user={user} />
    </WorkspaceFrame>
  );
}
function OrderRow({ order, user }: { order: Order; user: User }) {
  const tr = useUiText();
  const { language } = useI18n();
  const action = getOrderAction(order, user.id);
  const person =
    hasSystemRole(user, "arbiter")
      ? `${order.customerName} · ${order.providerName}`
      : order.customerId === user.id
        ? order.providerName
        : order.customerName;
  return (
    <li>
      <Link className="workspace-order-row" to={`/orders/${order.id}`}>
        <span
          className={`workspace-order-icon ${order.kind === "delivery" ? "is-delivery" : ""}`}
        >
          {order.kind === "delivery" ? (
            <Truck size={22} strokeWidth={1.5} />
          ) : (
            <Wrench size={21} strokeWidth={1.5} />
          )}
        </span>
        <div className="workspace-order-main">
          <span className="order-row-meta">
            {order.kind === "delivery" ? tr("ui.delivery") : tr("ui.service")}
            <span>·</span>
            {cityName(order.city, language)}
          </span>
          <h3>{order.title}</h3>
          <span className="order-row-person">{person}</span>
          {action?.status === "completed" && (
            <span className="order-row-next">
              {tr(action.label)}
              <ArrowRight size={12} />
            </span>
          )}
        </div>
        <div className="workspace-order-state">
          <span className={`status-pill status-${order.status}`}>
            {tr(STATUS_LABELS[order.status])}
          </span>
          <OrderProgress order={order} compact />
          <small>
            {tr("ui.updated")}{" "}
            <time dateTime={order.updatedAt}>{date(order.updatedAt)}</time>
          </small>
        </div>
        <div className="workspace-order-price">
          <strong>{euro(order.price)}</strong>
          <span>
            {tr("ui.orderFrom")} {date(order.createdAt)}
          </span>
        </div>
        <ArrowUpRight className="order-open-arrow" size={18} />
      </Link>
    </li>
  );
}
function WorkspaceAttention({
  data,
  user,
}: {
  data: WorkspaceData;
  user: User;
}) {
  const tr = useUiText();
  const items = [
    ...data.orders.flatMap((order) => {
      const action = getOrderAction(order, user.id);
      if (
        !action ||
        (order.status !== "confirmed" && action.status !== "completed")
      )
        return [];
      return [
        {
          id: `order-${order.id}`,
          href: `/orders/${order.id}`,
          title: tr(action.label),
          description: order.title,
          icon: Package,
        },
      ];
    }),
    ...data.requests
      .filter((item) => item.status === "open" && item.offerCount > 0)
      .map((item) => ({
        id: `request-${item.id}`,
        href: `/requests/${item.id}`,
        title: tr(
          "ui.compare2",
          item.offerCount,
          tr(plural(item.offerCount, ["ui.reply", "ui.replies", "ui.replies2"])),
        ),
        description: item.title,
        icon: MessageCircle,
      })),
    ...(hasSystemRole(user, "arbiter")
      ? data.incidents
          .filter((item) => item.status === "open")
          .map((item) => ({
            id: `incident-${item.id}`,
            href: `/orders/${item.orderId}`,
            title: tr("ui.reviewDispute"),
            description: item.title,
            icon: ShieldCheck,
          }))
      : []),
  ];
  if (!items.length) return null;
  return (
    <section className="workspace-attention" aria-labelledby="attention-title">
      <div className="attention-heading">
        <span className="attention-spark" aria-hidden="true">
          <BrandSpark />
        </span>
        <h2 id="attention-title">{tr("ui.pickUpWhereYouLeftOff2")}</h2>
        <span>{tr("ui.nextActions")}</span>
      </div>
      <ul>
        {items
          .slice(0, 3)
          .map(({ id, href, title, description, icon: Icon }) => (
            <li key={id}>
              <Link to={href}>
                <span className="attention-item-icon">
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{description}</p>
                </div>
                <ArrowRight size={17} />
              </Link>
            </li>
          ))}
      </ul>
    </section>
  );
}
function OrderRows({ orders, user }: { orders: Order[]; user: User }) {
  const tr = useUiText();
  return (
    <ul className="workspace-order-list" aria-label={tr("ui.orderList")}>
      {orders.map((order) => (
        <OrderRow key={order.id} order={order} user={user} />
      ))}
    </ul>
  );
}

export function DashboardPage({
  create,
  requireLogin,
  deliveryEnabled,
}: {
  create: CreateAction;
  requireLogin: () => void;
  deliveryEnabled: boolean;
}) {
  const tr = useUiText();
  const { user, loading } = useAuth();
  const query = useWorkspace(user);
  const [deleting,setDeleting]=useState<Listing|null>(null);
  const [params, setParams] = useSearchParams();
  const available = [
    "overview",
    "requests",
    "listings",
    ...(hasSystemRole(user ?? undefined, "arbiter") ? ["incidents"] : []),
  ];
  const tab = available.includes(params.get("tab") || "")
    ? params.get("tab")!
    : "overview";
  if (loading)
    return (
      <div className="page-shell">
        <Loading />
      </div>
    );
  if (!user) return <AccountRequired onLogin={requireLogin} />;
  const { data, isPending, error, refetch } = query;
  const tabs = [
    { id: "overview", label: tr("ui.overview") },
    { id: "requests", label: tr("ui.myRequests"), count: data?.requests.length },
    {
      id: "listings",
      label: tr("ui.myListings"),
      count: data?.listings.length,
    },
    ...(hasSystemRole(user, "arbiter")
      ? [
          {
            id: "incidents",
            label: tr("ui.disputes"),
            count: data?.incidents.filter((i) => i.status === "open").length,
          },
        ]
      : []),
  ];
  return (
    <WorkspaceFrame user={user}>
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">
            {tr("ui.yourWorkspace")}
          </span>
          <h1>
            {hasSystemRole(user, "arbiter") ? (
              tr("ui.resolveDisputes")
            ) : (
              <>
                {tr("ui.hello")} <em>{user.name.split(" ")[0]}.</em>
              </>
            )}
          </h1>
          <p>
            {hasSystemRole(user, "arbiter")
              ? tr("ui.orderHistoryAndDisputesNeedingADecision")
              : tr("ui.keepTrackOfYourRequestsOrdersAnd")}
          </p>
        </div>
        <button
          className="button primary"
          onClick={() => create("listing")}
        >
          <Plus size={17} />
          {tr("ui.addAListing2")}
        </button>
      </div>
      <nav
        className="workspace-tabs dashboard-tabs"
        aria-label={tr("ui.workspaceSections")}
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            aria-pressed={tab === item.id}
            onClick={() =>
              setParams(item.id === "overview" ? {} : { tab: item.id }, {
                preventScrollReset: true,
              })
            }
          >
            {item.label}
            {item.count !== undefined && <span>{item.count}</span>}
          </button>
        ))}
      </nav>
      {tab === "overview" && (
        <Link
          className="workspace-profile-link glass-panel"
          to="/dashboard/profile"
        >
          <span className="workspace-profile-link-icon">
            <UserRoundCog size={20} />
          </span>
          <span>
            <strong>{tr("ui.profileAndContacts")}</strong>
            <small>{tr("ui.nameCityViberAndTelegram")}</small>
          </span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      )}
      {isPending ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState error={error} retry={refetch} />
      ) : tab === "overview" ? (
        <>
          <div className="workspace-metrics">
            <Link to="/orders?phase=active">
              <span>
                <Package size={17} />
                {tr("ui.activeOrders")}
                <ArrowUpRight size={15} />
              </span>
              <strong>
                {data.orders.filter(active).length}
              </strong>
              <small>{tr("ui.updatesAndMessages")}</small>
            </Link>
            <button
              onClick={() =>
                setParams({ tab: "requests" }, { preventScrollReset: true })
              }
            >
              <span>
                <MessageCircle size={17} />
                {tr("ui.openRequests")}
                <ArrowUpRight size={15} />
              </span>
              <strong>
                {data.requests
                  .filter((r) => r.status === "open")
                  .length}
              </strong>
              <small>{tr("ui.seeRepliesHere")}</small>
            </button>
            <Link
              to={
                hasSystemRole(user, "arbiter")
                  ? "/dashboard?tab=incidents"
                  : "/orders?phase=completed"
              }
            >
              <span>
                {hasSystemRole(user, "arbiter") ? (
                  <CircleAlert size={17} />
                ) : (
                  <Check size={17} />
                )}
                {hasSystemRole(user, "arbiter")
                  ? tr("ui.openDisputes")
                  : tr("ui.completedOrders")}
                <ArrowUpRight size={15} />
              </span>
              <strong>
                {(hasSystemRole(user, "arbiter")
                  ? data.incidents.filter((i) => i.status === "open").length
                  : data.orders.filter(completed).length
                )
                  .toString()}
              </strong>
              <small>
                {hasSystemRole(user, "arbiter")
                  ? tr("ui.needYourDecision")
                  : tr("ui.viewOrderHistory")}
              </small>
            </Link>
          </div>
          <WorkspaceAttention data={data} user={user} />
          <section className="workspace-recent">
            <div className="refined-section-heading">
              <div>
                <span className="section-kicker">{tr("ui.atAGlance")}</span>
                <h2>{tr("ui.recentOrders")}</h2>
              </div>
              <Link className="quiet-link" to="/orders">
                {tr("ui.allOrders")}
                <ArrowUpRight size={15} />
              </Link>
            </div>
            {data.orders.length ? (
              <OrderRows
                user={user}
                orders={[...data.orders].sort(newest).slice(0, 3)}
              />
            ) : (
              <Empty
                illustration="orders"
                title={tr("ui.startWithARequest")}
                description={tr(
                  "ui.postARequestAndAcceptAReply",
                )}
              >
                <button
                  className="button secondary"
                  onClick={() => create("request")}
                >
                  {tr("ui.postARequest")}
                  <ArrowRight size={16} />
                </button>
              </Empty>
            )}
          </section>
          <div className="workspace-shortcuts">
            <Link to={deliveryEnabled ? "/delivery" : orderHelpPath}>
              <span className="shortcut-icon">
                <Truck size={24} strokeWidth={1.3} />
              </span>
              <div>
                <h3>
                  {deliveryEnabled
                    ? tr("ui.orderingFromAbroad")
                    : tr("ui.helpWithOrders")}
                </h3>
                <p>
                  {deliveryEnabled
                    ? tr("ui.findADeliveryProviderForYourPurchase")
                    : tr("ui.findSomeoneToHelpPlaceYourOrder")}
                </p>
              </div>
              <ArrowUpRight size={19} />
            </Link>
            <Link to="/">
              <span className="shortcut-icon">
                <Search size={24} strokeWidth={1.3} />
              </span>
              <div>
                <h3>{tr("ui.localMarketplace")}</h3>
                <p>{tr("ui.browseServicesAndGoodsInYourCity")}</p>
              </div>
              <ArrowUpRight size={19} />
            </Link>
          </div>
        </>
      ) : tab === "requests" ? (
        <section
          key={tab}
          className="workspace-collection"
          aria-label={tr("ui.myRequests")}
        >
          <div className="collection-heading">
            <h2>{tr("ui.yourRequests")}</h2>
            <p>
              {tr(
                "ui.openARequestToCompareRepliesAnd",
              )}
            </p>
          </div>
          {data.requests.length ? (
            <div className="request-list">
              {data.requests.map((r) => (
                <RequestCard key={r.id} item={r} showStatus />
              ))}
            </div>
          ) : (
            <Empty
              illustration="conversation"
              title={tr("ui.noRequestsYet")}
              description={tr(
                "ui.needHelpPostARequestToReceive",
              )}
            >
              <button
                className="button primary"
                onClick={() => create("request")}
              >
                {tr("ui.postARequest")}
              </button>
            </Empty>
          )}
        </section>
      ) : tab === "listings" ? (
        <section
          key={tab}
          className="workspace-collection"
          aria-labelledby="workspace-listings-title"
        >
          <div className="collection-heading">
            <h2 id="workspace-listings-title">{tr("ui.myListings")}</h2>
            <p>{tr("ui.servicesAndGoodsPeopleCanFindIn")}</p>
          </div>
          {data.listings.length ? (
            <div className="listing-grid workspace-listings">
              {data.listings.map((item) => (
                <ListingCard key={item.id} listing={item} editable onDelete={()=>setDeleting(item)} />
              ))}
            </div>
          ) : (
            <Empty title={tr("ui.publishYourFirstListing")}>
              <button
                className="button primary"
                onClick={() => create("listing")}
              >
                {tr("ui.addAListing2")}
              </button>
            </Empty>
          )}
        </section>
      ) : (
        <section
          key={tab}
          className="workspace-collection"
          aria-label={tr("ui.disputes")}
        >
          <div className="collection-heading">
            <h2>{tr("ui.resolveDisputes2")}</h2>
            <p>
              {tr(
                "ui.eachDisputeContainsTheConversationOrderHistory",
              )}
            </p>
          </div>
          {data.incidents.length ? (
            <ul className="workspace-incident-list">
              {data.incidents.map((i) => (
                <li key={i.id}>
                  <Link to={`/orders/${i.orderId}`}>
                    <CircleAlert size={22} />
                    <div>
                      <h3>{i.title}</h3>
                      <p>
                        {i.customerName} · {i.providerName}
                      </p>
                    </div>
                    <span
                      className={`status-pill ${i.status === "open" ? "status-disputed" : "status-completed"}`}
                    >
                      {i.status === "open"
                        ? tr("ui.decisionNeeded")
                        : tr("ui.decisionMade")}
                    </span>
                    <ArrowUpRight size={17} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={tr("ui.allCaughtUp")}
              description={tr("ui.thereAreNoOpenDisputes")}
              illustration="conversation"
            />
          )}
        </section>
      )}
      {deleting && <ListingDeletion listing={deleting} onClose={()=>setDeleting(null)}/>}
    </WorkspaceFrame>
  );
}

export function OrdersPage({
  create,
  requireLogin,
}: {
  create: CreateAction;
  requireLogin: () => void;
}) {
  const tr = useUiText();
  const { user, loading } = useAuth();
  const { data, isPending, error, refetch } = useWorkspace(user);
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const search = (params.get("q") || "").slice(0, 200);
  const phase = ["active", "completed", "disputed"].includes(
    params.get("phase") || "",
  )
    ? params.get("phase")!
    : "all";
  const kind = ["service", "delivery"].includes(params.get("kind") || "")
    ? params.get("kind")!
    : "all";
  const sort = ["price", "price_desc"].includes(params.get("sort") || "")
    ? params.get("sort")!
    : "newest";
  function update(key: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        value && value !== "all" && value !== "newest"
          ? next.set(key, value)
          : next.delete(key);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }
  if (loading)
    return (
      <div className="page-shell">
        <Loading />
      </div>
    );
  if (!user) return <AccountRequired onLogin={requireLogin} />;
  const orders = data?.orders || [];
  const filtered = orders
    .filter(
      (o) =>
        (phase === "all" ||
          (phase === "active" && active(o)) ||
          (phase === "completed" && completed(o)) ||
          (phase === "disputed" && o.status === "disputed")) &&
        (kind === "all" || o.kind === kind) &&
        [o.title, o.customerName, o.providerName, o.city]
          .join(" ")
          .toLocaleLowerCase("ru")
          .includes(search.trim().toLocaleLowerCase("ru")),
    )
    .sort(
      sort === "price"
        ? (a, b) => a.price - b.price
        : sort === "price_desc"
          ? (a, b) => b.price - a.price
          : newest,
    );
  const phases = [
    { id: "all", label: tr("ui.all"), count: orders.length },
    {
      id: "active",
      label: tr("ui.active"),
      count: orders.filter(active).length,
    },
    {
      id: "completed",
      label: tr("ui.completed"),
      count: orders.filter((o) => !active(o)).length,
    },
    {
      id: "disputed",
      label: tr("ui.disputes"),
      count: orders.filter((o) => o.status === "disputed").length,
    },
  ];
  const hasFilters =
    !!search || phase !== "all" || kind !== "all" || sort !== "newest";
  return (
    <WorkspaceFrame user={user}>
      <div className="workspace-heading orders-heading">
        <div>
          <span className="section-kicker">
            {tr("ui.trackYourOrders")}
          </span>
          <h1>
            {tr("ui.my")} <em>{tr("ui.orders")}</em>
          </h1>
          <p>{tr("ui.trackServicesDeliveriesAndAgreementsInOne")}</p>
        </div>
        <button className="button primary" onClick={() => create("request")}>
          <Plus size={17} />
          {tr("ui.newRequest")}
        </button>
      </div>
      {isPending ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState error={error} retry={refetch} />
      ) : (
        <>
          <div
            className="workspace-tabs order-phase-tabs"
            role="group"
            aria-label={tr("ui.orderStatus")}
          >
            {phases.map((item) => (
              <button
                key={item.id}
                aria-pressed={phase === item.id}
                onClick={() => update("phase", item.id)}
              >
                {item.label}
                <span>{item.count}</span>
              </button>
            ))}
          </div>
          <div className="orders-toolbar glass-panel">
            <label className="orders-search">
              <Search size={18} />
              <span className="visually-hidden">{tr("ui.searchOrders")}</span>
              <input
                type="search"
                placeholder={tr("ui.titlePersonOrCity")}
                maxLength={200}
                value={search}
                onChange={(e) => update("q", e.target.value)}
              />
              {search && (
                <button
                  aria-label={tr("ui.clearOrderSearch")}
                  onClick={() => update("q", "")}
                >
                  <X size={16} />
                </button>
              )}
            </label>
            <button
              className="button secondary orders-filter-toggle"
              aria-expanded={filtersOpen}
              aria-controls="order-filter-options"
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal size={16} />
              {tr("ui.filters")}
              {kind !== "all" && <span className="filter-indicator" />}
            </button>
            <div
              id="order-filter-options"
              className={`orders-filter-options ${filtersOpen ? "is-open" : ""}`}
            >
              <label>
                <span className="visually-hidden">{tr("ui.orderType")}</span>
                <select
                  aria-label={tr("ui.orderType")}
                  value={kind}
                  onChange={(e) => update("kind", e.target.value)}
                >
                  <option value="all">{tr("ui.allTypes")}</option>
                  <option value="service">{tr("ui.services")}</option>
                  <option value="delivery">{tr("ui.deliveries")}</option>
                </select>
              </label>
              <label>
                <span className="visually-hidden">
                  {tr("ui.sortOrders")}
                </span>
                <select
                  aria-label={tr("ui.sortOrders")}
                  value={sort}
                  onChange={(e) => update("sort", e.target.value)}
                >
                  <option value="newest">{tr("ui.newestFirst")}</option>
                  <option value="price">{tr("ui.lowestPriceFirst")}</option>
                  <option value="price_desc">{tr("ui.highestPriceFirst")}</option>
                </select>
              </label>
            </div>
          </div>
          <div className="orders-result-summary">
            <span role="status">
              {filtered.length}{" "}
              {plural(filtered.length, [
                tr("ui.order2"),
                tr("ui.orders2"),
                tr("ui.orders3"),
              ])}
              {kind === "delivery"
                ? tr("ui.deliveries2")
                : kind === "service"
                  ? tr("ui.services2")
                  : ""}
            </span>
            {hasFilters && (
              <button
                onClick={() => setParams({}, { preventScrollReset: true })}
              >
                {tr("ui.resetFilters")}
                <X size={13} />
              </button>
            )}
          </div>
          {filtered.length ? (
            <OrderRows orders={filtered} user={user} />
          ) : orders.length ? (
            <Empty
              title={tr("ui.noMatchingOrders")}
              description={tr(
                "ui.tryAnotherTitleCityOrCombinationOf",
              )}
            >
              <button
                className="button secondary"
                onClick={() => setParams({}, { preventScrollReset: true })}
              >
                {tr("ui.showAllOrders")}
              </button>
            </Empty>
          ) : (
            <Empty
              title={tr("ui.yourFirstOrderStartsWithARequest")}
              illustration="orders"
              description={tr(
                "ui.acceptAReplyToSeeTheOrder",
              )}
            >
              <button
                className="button primary"
                onClick={() => create("request")}
              >
                {tr("ui.postYourFirstRequest")}
                <ArrowRight size={16} />
              </button>
            </Empty>
          )}
          <p className="orders-footnote">
            <ShieldCheck size={15} />
            {tr(
              "ui.termsMessagesAndStatusChangesAreSaved",
            )}
          </p>
        </>
      )}
    </WorkspaceFrame>
  );
}
