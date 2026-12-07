import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  CheckCheck,
  CircleAlert,
  Clock3,
  ExternalLink,
  EyeOff,
  FileImage,
  Handshake,
  Heart,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  Send,
  ShieldCheck,
  Star,
  Truck,
  UserRound,
} from "lucide-react";
import {
  ALL_CITIES,
  CATEGORIES,
  CITIES,
  TELEGRAM_TAG,
  type Incident,
  type Listing,
  type Offer,
  type OrderDetail,
  type OrderStatus,
  type ServiceRequest,
} from "../shared/types";
import {
  api,
  categoryLabel,
  date,
  euro,
  fmt,
  json,
  plural,
  useAuth,
  useI18n,
  useToast,
} from "./lib";
import {
  Empty,
  ErrorState,
  Field,
  FormError,
  Loading,
  Modal,
} from "./components/ui";
import type { CreateAction } from "./App";
import { useMarket } from "./market-state";
import { OrderProgress } from "./components/OrderProgress";
import { BrandIllustration } from "./components/BrandIllustration";
import { getOrderAction } from "./order-state";
import { ReportButton, type ReportTarget } from "./components/ReportButton";
import { ListingGallery } from "./components/ListingGallery";
import { listingAuthor, listingCity } from "./listing-format";
import { useListingFavorite } from "./listing-favorite";

function LoginRequired({ onLogin }: { onLogin: () => void }) {
  const { t } = useI18n();
  return (
    <Empty title={t.pg.loginTitle} description={t.pg.loginText}>
      <button className="button primary" onClick={onLogin}>
        <UserRound size={17} />
        {t.auth.loginAccount}
      </button>
    </Empty>
  );
}
export function RequestCard({
  item,
  showStatus = false,
}: {
  item: ServiceRequest;
  showStatus?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Link className="request-card" to={`/requests/${item.id}`}>
      <div
        className={`request-category-icon ${item.kind === "delivery" ? "blue-bg" : ""}`}
      >
        {item.kind === "delivery" ? (
          <Package size={22} />
        ) : (
          <MessageCircle size={22} />
        )}
      </div>
      <div className="request-card-content">
        <div className="request-meta">
          <span>
            <MapPin size={12} />
            {item.city}
          </span>
          <span>
            {item.kind === "delivery"
              ? t.delivery
              : categoryLabel(CATEGORIES.find((c) => c.id === item.category))}
          </span>
          {showStatus && (
            <span className={`request-state request-state-${item.status}`}>
              {item.status === "open"
                ? t.common.open
                : item.status === "assigned"
                  ? t.pg.assigned
                  : t.pg.closed}
            </span>
          )}
        </div>
        <h3>{item.title}</h3>
        <p>{item.description}</p>
        <div className="request-card-footer">
          <span className="provider-line">
            <span className="mini-avatar">{item.customerName[0]}</span>
            {item.customerName}
          </span>
          <span>
            <MessageCircle size={13} />
            {item.offerCount} {plural(item.offerCount, t.plurals.offers)}
          </span>
        </div>
      </div>
      <div className="request-price">
        <strong>{item.budget ? euro(item.budget) : t.pg.discuss}</strong>
        <span>{item.budget ? t.pg.budget : t.pg.cost}</span>
        <ArrowUpRight size={20} />
      </div>
    </Link>
  );
}

export function RequestsPage({
  city,
  setCity,
  create,
}: {
  city: string;
  setCity: (value: string) => void;
  create: CreateAction;
}) {
  const { t } = useI18n();
  const [category, setCategory] = useState("all");
  const [kind, setKind] = useState("");
  const query = new URLSearchParams({
    city,
    category,
    ...(kind ? { kind } : {}),
  });
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["requests", city, category, kind],
    queryFn: () => api<{ items: ServiceRequest[] }>(`/requests?${query}`),
  });
  return (
    <div className="page-shell">
      <div className="page-heading heading-with-action">
        <div>
          <span className="section-kicker">{t.pg.reqKicker}</span>
          <h1>
            {t.requests}
            <span className="heading-dot">.</span>
          </h1>
          <p>{t.pg.reqText}</p>
        </div>
        <button className="button primary" onClick={() => create("request")}>
          <Plus size={18} />
          {t.newRequest}
        </button>
      </div>
      <div className="filter-bar">
        <div className="pill-tabs">
          {[
            ["", t.common.allRequests],
            ["service", t.ws.services],
            ["delivery", t.delivery],
          ].map(([value, label]) => (
            <button
              className={kind === value ? "active" : ""}
              aria-pressed={kind === value}
              key={value}
              onClick={() => setKind(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="filter-bar-selects"
          role="group"
          aria-label={t.pg.reqFilters}
        >
          <select
            aria-label={t.pg.reqCategory}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
          <select
            aria-label={t.pg.reqCity}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c === ALL_CITIES ? t.everywhere : c}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="two-column-page">
        <section className="request-list">
          {isPending ? (
            <Loading />
          ) : error ? (
            <ErrorState error={error} retry={refetch} />
          ) : data?.items.length ? (
            data.items.map((item) => <RequestCard key={item.id} item={item} />)
          ) : (
            <Empty
              title={t.pg.quiet}
              description={t.pg.quietText}
            >
              <button
                className="button primary"
                onClick={() => create("request")}
              >
                {t.newRequest}
              </button>
            </Empty>
          )}
        </section>
        <aside className="help-card">
          <span className="help-card-icon">
            <Handshake size={29} />
          </span>
          <h3>
            {t.pg.helpTitle1}
            <br />
            {t.pg.helpTitle2}
          </h3>
          <p>{t.pg.helpText}</p>
          <div className="help-divider" />
          <span>
            <Check size={15} />
            {t.pg.helpPrice}
          </span>
          <span>
            <Check size={15} />
            {t.pg.helpContacts}
          </span>
          <span>
            <Check size={15} />
            {t.pg.helpDispute}
          </span>
        </aside>
      </div>
    </div>
  );
}

export function RequestPage({ requireLogin }: { requireLogin: () => void }) {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const p = t.pg;
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["request", id, user?.id],
    queryFn: () =>
      api<{ item: ServiceRequest; offers: Offer[] }>(`/requests/${id}`),
  });
  const offer = useMutation({
    mutationFn: (f: FormData) =>
      api(`/requests/${id}/offers`, {
        method: "POST",
        body: json({ ...Object.fromEntries(f), price: Number(f.get("price")) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["request", id] });
      toast(p.offerSent);
    },
  });
  const accept = useMutation({
    mutationFn: (offerId: string) =>
      api<{ id: string }>(`/offers/${offerId}/accept`, {
        method: "POST",
        body: json({}),
      }),
    onSuccess: (r) => {
      qc.invalidateQueries();
      navigate(`/orders/${r.id}`);
      toast(p.accepted);
    },
  });
  if (isPending)
    return (
      <div className="page-shell">
        <Loading />
      </div>
    );
  if (error || !data)
    return (
      <div className="page-shell">
        <ErrorState error={error} retry={refetch} />
      </div>
    );
  const { item, offers } = data;
  const owner = user?.id === item.customerId;
  const already = offers.some((o) => o.providerId === user?.id);
  return (
    <div className="page-shell">
      <Link className="back-link" to="/requests">
        <ArrowLeft size={16} />
        {t.common.allRequests}
      </Link>
      <div className="detail-layout">
        <div>
          <span
            className={`status-pill ${item.status === "open" ? "green-pill" : ""}`}
          >
            {item.status === "open"
              ? p.seeking
              : item.status === "assigned"
                ? p.assigned
                : p.reqClosed}
          </span>
          <h1 className="detail-title">{item.title}</h1>
          <div className="detail-meta">
            <span>
              <MapPin size={15} />
              {item.city}
            </span>
            <span>
              <Clock3 size={15} />
              {date(item.createdAt)}
            </span>
            <span>
              <UserRound size={15} />
              {item.customerName}
            </span>
          </div>
          <section className="content-card">
            <h2>{p.aboutTask}</h2>
            <p className="preserve-lines">{item.description}</p>
            {item.kind === "delivery" && (
              <div className="delivery-details">
                <span>
                  <Package size={17} />
                  {fmt(p.origin, { origin: item.origin ?? "" })}
                </span>
                {item.productUrl && (
                  <a
                    href={item.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {p.viewProduct}
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>
            )}
          </section>
          <section className="content-card">
            <h2>
              {owner ? p.providerOffers : p.offers}{" "}
              <span className="count-badge">{item.offerCount}</span>
            </h2>
            {!user ? (
              <p className="muted">
                {p.loginToOffer}
              </p>
            ) : !owner && user.role !== "arbiter" ? (
              <p className="muted small">
                {p.onlyYours}
              </p>
            ) : null}
            {offers.length ? (
              offers.map((o) => (
                <div className="offer-card" key={o.id}>
                  <div className="offer-top">
                    <span className="large-avatar">{o.providerName[0]}</span>
                    <div>
                      <strong>{o.providerName}</strong>
                      <span className="offer-rating">
                        <Star size={12} fill="currentColor" />
                        {o.providerRating.toFixed(1)}
                        <span>{t.roles.provider}</span>
                      </span>
                    </div>
                    <strong className="offer-price">{euro(o.price)}</strong>
                  </div>
                  <p>{o.message}</p>
                  <span className="offer-eta">
                    <Clock3 size={14} />
                    {o.eta}
                  </span>
                  {owner && item.status === "open" && (
                    <button
                      className="button primary"
                      disabled={accept.isPending}
                      onClick={() => accept.mutate(o.id)}
                    >
                      {fmt(p.chooseFor, { price: euro(o.price) })}
                      <Check size={16} />
                    </button>
                  )}
                </div>
              ))
            ) : (
              <div className="muted padded">
                {owner
                  ? p.firstOffers
                  : p.noOffers}
              </div>
            )}
            <FormError message={accept.error?.message} />
          </section>
        </div>
        <aside className="sticky-aside">
          <div className="content-card">
            <span className="section-kicker">{p.budgetKicker}</span>
            <div className="big-price">
              {item.budget ? euro(item.budget) : p.discuss}
            </div>
            <p className="muted small">
              {p.priceFixed}
            </p>
            {!user ? (
              <button className="button primary full" onClick={requireLogin}>
                {p.loginAndOffer}
                <ArrowRight size={16} />
              </button>
            ) : user.role === "provider" &&
              !owner &&
              item.status === "open" &&
              !already ? (
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  offer.mutate(new FormData(e.currentTarget));
                }}
              >
                <h3>{p.canHelp}</h3>
                <Field label={p.yourPrice}>
                  <input
                    type="number"
                    name="price"
                    required
                    min={1}
                    max={1000000}
                    step="0.01"
                    placeholder={p.finalCost}
                  />
                </Field>
                <Field label={p.when}>
                  <input
                    name="eta"
                    required
                    minLength={3}
                    maxLength={120}
                    placeholder={p.whenExample}
                  />
                </Field>
                <Field label={p.message}>
                  <textarea
                    name="message"
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={3}
                    placeholder={p.messageExample}
                  />
                </Field>
                <FormError message={offer.error?.message} />
                <button
                  className="button primary full"
                  disabled={offer.isPending}
                >
                  {offer.isPending ? p.sending : p.sendOffer}
                  <Send size={16} />
                </button>
              </form>
            ) : (
              <div className="form-note">
                <ShieldCheck size={20} />
                <p>
                  {owner
                    ? p.compareChoose
                    : already
                      ? p.offerWaiting
                      : user.role === "provider"
                        ? p.alreadyAssigned
                        : p.providersOnly}
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export function ListingPage({
  create,
  report,
}: {
  create: CreateAction;
  report: (target: ReportTarget) => void;
}) {
  const { id } = useParams();
  const { user } = useAuth();
  const market = useMarket();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["listing", id, user?.id],
    queryFn: () => api<{ item: Listing }>(`/listings/${id}`),
  });
  useEffect(() => {
    if (data?.item && !data.item.hidden && !data.item.ownerBlocked)
      market.remember(data.item);
  }, [data?.item]);
  if (isPending)
    return (
      <div className="page-shell">
        <Loading />
      </div>
    );
  if (error || !data)
    return (
      <div className="page-shell">
        <ErrorState error={error} retry={refetch} />
      </div>
    );
  return <ListingDetail listing={data.item} create={create} report={report} />;
}

function ListingDetail({
  listing,
  create,
  report,
}: {
  listing: Listing;
  create: CreateAction;
  report: (target: ReportTarget) => void;
}) {
  const { user } = useAuth();
  const { t } = useI18n();
  const p = t.pg;
  const favorite = useListingFavorite(listing);
  const source = listing.source;
  const author = listingAuthor(listing);
  const category = categoryLabel(
    CATEGORIES.find((item) => item.id === listing.category),
  );
  const tags = listing.tags.filter((tag) => !source || tag !== TELEGRAM_TAG);
  return (
    <div className="page-shell listing-detail-page">
      <Link className="back-link listing-detail-back" to="/">
        <ArrowLeft size={16} /> {t.all}
      </Link>
      <header className="listing-detail-heading">
        <p className="listing-detail-kicker">
          {category ?? t.card.localOffer}
        </p>
        <h1>{listing.title}</h1>
        <div className="listing-detail-meta">
          <span>
            <MapPin size={15} />
            {listingCity(listing)}
          </span>
          {source ? (
            <span className="listing-detail-source">
              <Send size={14} />
              Telegram
            </span>
          ) : (
            listing.reviewCount > 0 && (
              <span>
                <Star size={14} fill="currentColor" />
                {listing.providerRating.toFixed(1)} · {listing.reviewCount}{" "}
                {plural(listing.reviewCount, t.compare.ratings)}
              </span>
            )
          )}
          <time dateTime={listing.createdAt}>
            <Clock3 size={14} />
            {date(listing.createdAt)}
          </time>
        </div>
      </header>
      {listing.hidden && (
        <p className="listing-moderation-notice">
          <EyeOff size={17} />
          {fmt(p.hiddenBy, { reason: listing.moderationReason ?? "" })}
        </p>
      )}
      {listing.ownerBlocked && (
        <p className="listing-moderation-notice">
          {p.ownerBlocked}
        </p>
      )}
      <div className="listing-detail-layout">
        <ListingGallery key={listing.id} listing={listing} />
        <aside
          className="listing-detail-panel"
          aria-label={p.pricePanel}
        >
          <p className="listing-detail-price-label">
            {source ? p.authorTerms : p.priceFrom}
          </p>
          <p
            className={
              source && !source.priceKnown
                ? "listing-detail-price is-text"
                : "listing-detail-price"
            }
          >
            {source ? source.priceLabel : euro(listing.price)}
            {!source && <small> / {listing.unit}</small>}
          </p>
          <div className="listing-detail-actions">
            {source ? (
              <a
                className="button primary full"
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {p.openTelegram} <ExternalLink size={17} />
              </a>
            ) : (
              <button
                className="button primary full"
                onClick={() => create("request", listing)}
              >
                {t.newRequest} <ArrowUpRight size={18} />
              </button>
            )}
            {!listing.hidden && !listing.ownerBlocked && (
              <button
                className="button secondary full listing-detail-save"
                type="button"
                aria-pressed={favorite.saved}
                aria-label={
                  favorite.saved ? t.card.unsave : t.card.save
                }
                aria-busy={favorite.busy}
                disabled={favorite.busy}
                onClick={favorite.toggle}
              >
                <Heart
                  size={17}
                  fill={favorite.saved ? "currentColor" : "none"}
                />
                {favorite.saved ? p.inFavorites : t.card.save}
              </button>
            )}
          </div>
          <div className="listing-detail-author">
            <span className="listing-detail-avatar" aria-hidden="true">
              {[...author].find((character) =>
                /[\p{L}\p{N}]/u.test(character),
              ) ?? "·"}
            </span>
            <div>
              <strong>
                {author}
                {!source && listing.providerVerified && (
                  <BadgeCheck
                    size={17}
                    className="green"
                    aria-label={t.card.verified}
                  />
                )}
              </strong>
              <span>
                {source ? p.telegramAuthor : p.localProvider}
              </span>
            </div>
          </div>
          <p className="listing-detail-hint">
            {source
              ? p.sourceHint
              : p.listingHint}
          </p>
          {!source && (
            <ReportButton
              targetType="user"
              targetId={listing.providerId}
              targetLabel={listing.providerName}
              ownerId={listing.providerId}
              onReport={report}
            />
          )}
        </aside>
        <section className="listing-detail-description">
          <h2>{source ? p.adText : p.howHelp}</h2>
          <p className="preserve-lines">{listing.description}</p>
          {!!tags.length && (
            <div className="tag-list">
              {tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          )}
          {source && (
            <div className="listing-detail-provenance">
              <Send size={17} />
              <div>
                <span>{fmt(p.publishedIn, { channel: source.channel })}</span>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {p.original} <ExternalLink size={13} />
                </a>
              </div>
            </div>
          )}
          <div className="listing-detail-support">
            <ReportButton
              targetType="listing"
              targetId={listing.id}
              targetLabel={listing.title}
              ownerId={listing.providerId}
              onReport={report}
            />
            {user?.isOperator && (
              <Link
                className="quiet-link"
                to={
                  "/operator?tab=listings&q=" + encodeURIComponent(listing.id)
                }
              >
                {p.moderate} <ArrowUpRight size={15} />
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function OrderPage({ requireLogin }: { requireLogin: () => void }) {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const p = t.pg;
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [message, setMessage] = useState("");
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["order", id, user?.id],
    queryFn: () => api<OrderDetail>(`/orders/${id}`),
    enabled: !!user,
    refetchInterval: 15000,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["order", id] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const status = useMutation({
    mutationFn: (newStatus: OrderStatus) =>
      api(`/orders/${id}/status`, {
        method: "PATCH",
        body: json({ status: newStatus }),
      }),
    onSuccess: () => {
      refresh();
      toast(p.statusUpdated);
    },
  });
  const send = useMutation({
    mutationFn: () =>
      api(`/orders/${id}/messages`, {
        method: "POST",
        body: json({ text: message }),
      }),
    onSuccess: () => {
      setMessage("");
      refresh();
    },
  });
  if (loading)
    return (
      <div className="page-shell">
        <Loading />
      </div>
    );
  if (!user)
    return (
      <div className="page-shell">
        <LoginRequired onLogin={requireLogin} />
      </div>
    );
  if (isPending)
    return (
      <div className="page-shell">
        <Loading />
      </div>
    );
  if (error || !data)
    return (
      <div className="page-shell">
        <ErrorState error={error} retry={refetch} />
      </div>
    );
  const { order, events, messages, incident } = data;
  const owner = order.customerId === user.id;
  const action = getOrderAction(order, user.id);
  return (
    <div className="page-shell">
      <Link className="back-link" to="/orders">
        <ArrowLeft size={16} />
        {t.ws.allOrders}
      </Link>
      <div className="page-heading">
        <span className="section-kicker">
          {fmt(p.orderNo, { id: order.id.slice(0, 8).toUpperCase() })}
        </span>
        <h1 className="order-title">{order.title}</h1>
        <div className="detail-meta">
          <span className={`status-pill status-${order.status}`}>
            {t.orderStatus[order.status]}
          </span>
          <span>
            <MapPin size={15} />
            {order.city}
          </span>
          <span>{fmt(p.updated, { date: date(order.updatedAt) })}</span>
        </div>
      </div>
      <div className="detail-layout">
        <div>
          <section className="content-card">
            <div className="card-section-header">
              <h2>
                {order.kind === "delivery"
                  ? p.parcelPath
                  : p.orderHistory}
              </h2>
              {order.kind === "delivery" && (
                <Truck size={23} className="muted" />
              )}
            </div>
            <OrderProgress order={order} />
            <div className="timeline">
              {events.map((event, i) => (
                <div
                  className={`timeline-item ${i === events.length - 1 ? "current" : ""}`}
                  key={event.id}
                >
                  <span className="timeline-marker">
                    {i === events.length - 1 ? <span /> : <Check size={12} />}
                  </span>
                  <div>
                    <span className="muted small">{date(event.createdAt)}</span>
                    <h3>{t.orderStatus[event.status]}</h3>
                    <p>{event.note}</p>
                  </div>
                </div>
              ))}
            </div>
            {action && (
              <button
                className="button primary"
                disabled={status.isPending}
                onClick={() => status.mutate(action.status)}
              >
                {status.isPending ? p.saving : action.label}
                <Check size={17} />
              </button>
            )}
            <FormError message={status.error?.message} />
          </section>
          {incident && (
            <section className="content-card incident-card">
              <span
                className={`status-pill ${incident.status === "open" ? "status-disputed" : "green-pill"}`}
              >
                <ShieldCheck size={13} />
                {incident.status === "open"
                  ? p.arbiterWorking
                  : p.decisionMade}
              </span>
              <h2>{p.problem}</h2>
              <p className="preserve-lines">{incident.description}</p>
              {incident.evidence && (
                <a
                  className="evidence-link"
                  href={`/api/incidents/${incident.id}/evidence`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileImage size={17} />
                  {p.evidence}
                  <ExternalLink size={13} />
                </a>
              )}
              {incident.status === "closed" && (
                <div className="resolution">
                  <strong>
                    {incident.decision === "refund"
                      ? p.fullRefund
                      : incident.decision === "partial"
                        ? p.partialRefund
                        : p.rejected}
                  </strong>
                  <p>{incident.resolution}</p>
                  <span>
                    {fmt(p.refundSum, { amount: euro(incident.refundAmount) })}
                  </span>
                  <small>{p.refundNote}</small>
                </div>
              )}
              {user.role === "arbiter" && incident.status === "open" && (
                <ResolveForm
                  incident={incident}
                  price={order.price}
                  onSuccess={refresh}
                />
              )}
            </section>
          )}
          <section className="content-card">
            <div className="card-section-header">
              <h2>{p.dialog}</h2>
              <MessageCircle size={21} className="muted" />
            </div>
            <p className="muted small">
              {p.dialogNote}
            </p>
            <div
              className="messages"
              role="log"
              aria-label={p.messages}
            >
              {messages.length ? (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`message ${m.authorId === user.id ? "own" : ""}`}
                  >
                    <strong>{m.authorName}</strong>
                    <p>{m.text}</p>
                    <small>{date(m.createdAt)}</small>
                  </div>
                ))
              ) : (
                <div className="conversation-empty">
                  <BrandIllustration kind="conversation" />
                  <p>{p.sayHello}</p>
                </div>
              )}
            </div>
            <form
              className="message-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (message.trim()) send.mutate();
              }}
            >
              <input
                aria-label={p.message}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                required
                placeholder={p.messagePlaceholder}
              />
              <button
                className="button primary"
                aria-label={p.sendMessage}
                disabled={send.isPending || !message.trim()}
              >
                <Send size={17} />
              </button>
            </form>
            <FormError message={send.error?.message} />
          </section>
        </div>
        <aside className="sticky-aside">
          <section className="content-card">
            <span className="section-kicker">{p.agreedKicker}</span>
            <div className="big-price">{euro(order.price)}</div>
            <div className="payment-note">
              <Handshake size={18} />
              <span>{p.cash}</span>
            </div>
            <div className="price-divider" />
            <h3>{p.contacts}</h3>
            <div className="contact-block">
              <span className="mini-avatar">{order.providerName[0]}</span>
              <div>
                <strong>{order.providerName}</strong>
                <span>{t.roles.provider}</span>
                <p>{order.providerContact}</p>
              </div>
            </div>
            <div className="contact-block">
              <span className="mini-avatar">{order.customerName[0]}</span>
              <div>
                <strong>{order.customerName}</strong>
                <span>{t.roles.customer}</span>
                <p>{order.customerContact}</p>
              </div>
            </div>
            {owner &&
              !incident &&
              !["resolved", "disputed"].includes(order.status) && (
                <button
                  className="button danger-outline full"
                  onClick={() => setIncidentOpen(true)}
                >
                  <CircleAlert size={16} />
                  {p.problem}
                </button>
              )}
            <p className="muted small">
              {p.contactsNote}
            </p>
          </section>
          <div className="aside-care">
            <ShieldCheck size={23} />
            <p>{p.care}</p>
          </div>
        </aside>
      </div>
      {incidentOpen && (
        <IncidentModal
          orderId={order.id}
          onClose={() => setIncidentOpen(false)}
          onSuccess={() => {
            setIncidentOpen(false);
            refresh();
            toast(p.disputeOpened);
          }}
        />
      )}
    </div>
  );
}

function IncidentModal({
  orderId,
  onClose,
  onSuccess,
}: {
  orderId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useI18n();
  const p = t.pg;
  const mutation = useMutation({
    mutationFn: (body: FormData) =>
      api(`/orders/${orderId}/incident`, { method: "POST", body }),
    onSuccess,
  });
  return (
    <Modal title={p.incidentTitle} onClose={onClose}>
      <p className="modal-description">
        {p.incidentText}
      </p>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate(new FormData(e.currentTarget));
        }}
      >
        <Field label={p.whatWrong}>
          <textarea
            name="description"
            required
            minLength={15}
            maxLength={5000}
            rows={5}
            placeholder={p.whatWrongExample}
          />
        </Field>
        <Field
          label={p.photo}
          hint={p.photoHint}
        >
          <input
            name="evidence"
            type="file"
            accept="image/jpeg,image/png,image/webp"
          />
        </Field>
        <FormError message={mutation.error?.message} />
        <button className="button primary full" disabled={mutation.isPending}>
          {mutation.isPending ? p.sending : p.openDispute}
          <ShieldCheck size={17} />
        </button>
      </form>
    </Modal>
  );
}

function ResolveForm({
  incident,
  price,
  onSuccess,
}: {
  incident: Incident;
  price: number;
  onSuccess: () => void;
}) {
  const [decision, setDecision] = useState("refund");
  const toast = useToast();
  const { t } = useI18n();
  const p = t.pg;
  const mutation = useMutation({
    mutationFn: (f: FormData) =>
      api(`/incidents/${incident.id}/resolve`, {
        method: "POST",
        body: json({
          ...Object.fromEntries(f),
          decision,
          refundAmount:
            decision === "refund"
              ? price
              : decision === "rejected"
                ? 0
                : Number(f.get("refundAmount")),
        }),
      }),
    onSuccess: () => {
      onSuccess();
      toast(p.resolved);
    },
  });
  return (
    <form
      className="form-stack resolve-form"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate(new FormData(e.currentTarget));
      }}
    >
      <h3>{p.arbiterDecision}</h3>
      <Field label={p.result}>
        <select value={decision} onChange={(e) => setDecision(e.target.value)}>
          <option value="refund">{p.fullRefund}</option>
          <option value="partial">{p.partialRefund}</option>
          <option value="rejected">{p.reject}</option>
        </select>
      </Field>
      {decision === "partial" && (
        <Field label={p.refundAmount}>
          <input
            name="refundAmount"
            type="number"
            min={0.01}
            max={price - 0.01}
            step="0.01"
            required
          />
        </Field>
      )}
      <Field label={p.comment}>
        <textarea
          name="resolution"
          minLength={15}
          maxLength={3000}
          rows={3}
          required
          placeholder={p.commentExample}
        />
      </Field>
      <Field label={p.guilty}>
        <select name="guilty">
          <option value="none">{p.guiltyNone}</option>
          <option value="provider">{p.guiltyProvider}</option>
          <option value="customer">{p.guiltyCustomer}</option>
        </select>
      </Field>
      <p className="muted small">
        {p.closesDispute}
      </p>
      <FormError message={mutation.error?.message} />
      <button className="button dark" disabled={mutation.isPending}>
        {p.fixDecision}
        <CheckCheck size={17} />
      </button>
    </form>
  );
}
