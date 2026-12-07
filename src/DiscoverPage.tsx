import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BriefcaseBusiness,
  CarFront,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Grid2X2,
  LayoutGrid,
  List,
  MapPin,
  MessageCircle,
  Package,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Wrench,
  X,
} from "lucide-react";
import {
  ALL_CITIES,
  CATEGORIES,
  CITIES,
  type Listing,
  type ServiceRequest,
} from "../shared/types";
import { api, categoryLabel, euro, fmt, plural, useI18n } from "./lib";
import { useMarket } from "./market-state";
import { Empty, ErrorState, ListingCard, Modal } from "./components/ui";
import type { CreateAction } from "./App";
import { useAvailableListings } from "./available-listings";
import { AdriaticLight } from "./components/AdriaticLight";
import { listingCity, listingPrice } from "./listing-format";

const icons = {
  all: Grid2X2,
  repair: Wrench,
  food: ChefHat,
  auto: CarFront,
  beauty: Sparkles,
  business: BriefcaseBusiness,
  goods: ShoppingBag,
  delivery: Package,
};
const PAGE_SIZE = 12;
function storedHistory(): string[] {
  try {
    const history: unknown = JSON.parse(
      localStorage.getItem("blizu.search-history") || "[]",
    );
    return Array.isArray(history)
      ? history
          .filter(
            (item): item is string =>
              typeof item === "string" && item.length <= 200,
          )
          .slice(0, 4)
      : [];
  } catch {
    return [];
  }
}
function price(value: string | null) {
  if (!value?.trim()) return "";
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= 1000000
    ? String(amount)
    : "";
}
function scrollResults() {
  document.getElementById("catalog")?.scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
    block: "start",
  });
}

export function DiscoverPage({
  city,
  setCity,
  create,
  meta,
}: {
  city: string;
  setCity: (value: string) => void;
  create: CreateAction;
  meta?: {
    demo: boolean;
    stats: {
      listings: number;
      providers: number;
      requests: number;
      imported?: number;
    };
  };
}) {
  const { t } = useI18n();
  const d = t.discover;
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") || "").slice(0, 200);
  const telegramOnly = params.get("source") === "telegram";
  const category = CATEGORIES.some((item) => item.id === params.get("category"))
    ? params.get("category")!
    : "all";
  const sort = [
    "recommended",
    "price",
    "price_desc",
    "newest",
    "rating",
  ].includes(params.get("sort") || "")
    ? params.get("sort")!
    : "recommended";
  const min = price(params.get("minPrice")),
    max = price(params.get("maxPrice"));
  const verified = params.get("verified") === "1",
    rated = params.get("minRating") === "4.5";
  const page = Math.max(
    1,
    Math.min(8334, Math.floor(Number(params.get("page")) || 1)),
  );
  const [search, setSearch] = useState(q),
    [history, setHistory] = useState(storedHistory);
  const [minDraft, setMinDraft] = useState(min),
    [maxDraft, setMaxDraft] = useState(max),
    [priceError, setPriceError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem("blizu.catalog-view") === "list"
        ? "list"
        : "grid";
    } catch {
      return "grid";
    }
  });
  const market = useMarket();
  const recent = useAvailableListings(market.recent.slice(0, 4));
  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    setMinDraft(min);
    setMaxDraft(max);
    setPriceError("");
  }, [min, max]);
  const query = new URLSearchParams({
    q,
    category,
    city,
    sort,
    ...(telegramOnly ? { source: "telegram" } : {}),
    limit: String(PAGE_SIZE),
    offset: String((page - 1) * PAGE_SIZE),
    ...(min ? { minPrice: min } : {}),
    ...(max ? { maxPrice: max } : {}),
    ...(verified ? { verified: "1" } : {}),
    ...(rated ? { minRating: "4.5" } : {}),
  });
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["listings", query.toString()],
    queryFn: () =>
      api<{ items: Listing[]; total: number }>(`/listings?${query}`),
    placeholderData: keepPreviousData,
  });
  const requests = useQuery({
    queryKey: ["discovery-requests", city],
    queryFn: () =>
      api<{ items: ServiceRequest[] }>(
        `/requests?${new URLSearchParams({ city })}`,
      ),
  });
  const update = (values: Record<string, string>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("page");
        for (const [key, value] of Object.entries(values))
          value && value !== "all" ? next.set(key, value) : next.delete(key);
        return next;
      },
      { preventScrollReset: true },
    );
  const rememberSearch = (term: string) => {
    if (!term) return;
    const next = [term, ...history.filter((item) => item !== term)].slice(0, 4);
    setHistory(next);
    try {
      localStorage.setItem("blizu.search-history", JSON.stringify(next));
    } catch {
      /* Optional history. */
    }
  };
  const find = (term: string) => {
    const clean = term.trim().slice(0, 200);
    setSearch(clean);
    update({ q: clean });
    rememberSearch(clean);
    scrollResults();
  };
  const reset = () => {
    setParams({});
    setSearch("");
    setMinDraft("");
    setMaxDraft("");
    setPriceError("");
  };
  const applyPrice = (event: FormEvent) => {
    event.preventDefault();
    if (
      minDraft !== "" &&
      maxDraft !== "" &&
      Number(minDraft) > Number(maxDraft)
    ) {
      setPriceError(d.priceError);
      return;
    }
    setPriceError("");
    update({ minPrice: minDraft, maxPrice: maxDraft });
    setFiltersOpen(false);
  };
  const chips = [
    ...(telegramOnly
      ? [{ label: d.fromTelegram, clear: () => update({ source: "" }) }]
      : []),
    ...(q
      ? [
          {
            label: `«${q}»`,
            clear: () => {
              setSearch("");
              update({ q: "" });
            },
          },
        ]
      : []),
    ...(category !== "all"
      ? [
          {
            label: categoryLabel(
              CATEGORIES.find((item) => item.id === category),
            )!,
            clear: () => update({ category: "" }),
          },
        ]
      : []),
    ...(city !== ALL_CITIES
      ? [{ label: city, clear: () => setCity(ALL_CITIES) }]
      : []),
    ...(min || max
      ? [
          {
            label: `${min ? fmt(d.chipFrom, { n: min }) : ""}${min && max ? " " : ""}${max ? fmt(d.chipTo, { n: max }) : ""} €`,
            clear: () => update({ minPrice: "", maxPrice: "" }),
          },
        ]
      : []),
    ...(verified
      ? [{ label: d.verified, clear: () => update({ verified: "" }) }]
      : []),
    ...(rated
      ? [{ label: d.rated, clear: () => update({ minRating: "" }) }]
      : []),
  ];
  const filterPanel = (
    <div className="filter-panel">
      <div className="filter-panel-title">
        <h3>{d.filtersTitle}</h3>
        <SlidersHorizontal size={17} />
      </div>
      <form onSubmit={applyPrice}>
        <fieldset aria-label={d.priceFieldset}>
          <legend>{d.price}</legend>
          <div className="price-fields">
            <label>
              <span className="price-field-label">{d.from}</span>
              <span className="price-field-control">
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  aria-label={d.minPrice}
                  aria-invalid={!!priceError}
                  min={0}
                  max={1000000}
                  value={minDraft}
                  onChange={(event) => {
                    setMinDraft(event.target.value);
                    setPriceError("");
                  }}
                  placeholder="—"
                />
                <span aria-hidden="true">€</span>
              </span>
            </label>
            <label>
              <span className="price-field-label">{d.to}</span>
              <span className="price-field-control">
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  aria-label={d.maxPrice}
                  aria-invalid={!!priceError}
                  min={0}
                  max={1000000}
                  value={maxDraft}
                  onChange={(event) => {
                    setMaxDraft(event.target.value);
                    setPriceError("");
                  }}
                  placeholder="—"
                />
                <span aria-hidden="true">€</span>
              </span>
            </label>
          </div>
          <p className="filter-hint">{d.priceHint}</p>
          {priceError && (
            <p className="form-error" role="alert">
              {priceError}
            </p>
          )}
        </fieldset>
        <fieldset>
          <legend>{d.confidence}</legend>
          <label className="filter-check">
            <input
              type="checkbox"
              checked={rated}
              onChange={(event) =>
                update({ minRating: event.target.checked ? "4.5" : "" })
              }
            />
            <span>
              <Star size={16} />
              {d.rated}
            </span>
          </label>
          <label className="filter-check">
            <input
              type="checkbox"
              checked={verified}
              onChange={(event) =>
                update({ verified: event.target.checked ? "1" : "" })
              }
            />
            <span>
              <BadgeCheck size={17} />
              {d.verified}
            </span>
          </label>
        </fieldset>
        <button className="button secondary full">
          {d.apply}
          <ArrowRight size={15} />
        </button>
      </form>
      {chips.length > 0 && (
        <button className="filter-reset" onClick={reset}>
          {d.resetAll}
        </button>
      )}
      <div className="filter-help">
        <span className="filter-help-icon">
          <MessageCircle size={22} />
        </span>
        <h3>{d.easier}</h3>
        <p>{d.easierText}</p>
        <button
          onClick={() => {
            setFiltersOpen(false);
            create("request", {
              city: city === ALL_CITIES ? undefined : city,
              category: category === "all" ? undefined : category,
            });
          }}
        >
          {t.newRequest}
          <ArrowUpRight size={17} />
        </button>
      </div>
    </div>
  );
  return (
    <div className="discover-page">
      <section className="discover-hero" aria-labelledby="discover-title">
        <div className="discover-intro">
          <AdriaticLight />
          <div className="discovery-eyebrow">
            <span />
            {d.eyebrow}
          </div>
          <h1 id="discover-title">
            {t.hero1} <span>{t.hero2}</span>
          </h1>
          <p>{d.subtitle}</p>
          <form
            className="discovery-search glass-panel"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              find(search);
            }}
          >
            <label className="discovery-search-field">
              <Search size={21} />
              <span className="visually-hidden">{t.search}</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                maxLength={200}
                placeholder={d.searchPlaceholder}
                list="search-ideas"
                autoComplete="off"
              />
              <datalist id="search-ideas">
                {[
                  ...new Set([
                    ...history,
                    ...d.ideas,
                  ]),
                ].map((term) => (
                  <option key={term} value={term} />
                ))}
              </datalist>
            </label>
            <label className="discovery-city">
              <MapPin size={16} />
              <span className="visually-hidden">{d.searchCity}</span>
              <select
                value={city}
                onChange={(event) => setCity(event.target.value)}
              >
                {CITIES.map((item) => (
                  <option key={item} value={item}>
                    {item === ALL_CITIES ? t.everywhere : item}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="discovery-search-submit"
              type="submit"
              aria-label={d.findListings}
            >
              {t.find}
              <ArrowRight size={18} />
            </button>
          </form>
          <div className="discovery-suggestions">
            <span>
              {history.length ? (
                <>
                  <Clock3 size={13} />
                  {d.recent}
                </>
              ) : (
                d.example
              )}
            </span>
            {(history.length
              ? history.slice(0, 3)
              : d.examples
            ).map((term) => (
              <button key={term} onClick={() => find(term)}>
                {term}
              </button>
            ))}
            {history.length > 0 && (
              <button
                className="clear-history"
                aria-label={d.clearHistory}
                onClick={() => {
                  setHistory([]);
                  try {
                    localStorage.removeItem("blizu.search-history");
                  } catch {}
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div className="discovery-hero-links">
            <button onClick={() => create("request")}>
              {d.needHelp}{" "}
              <span>
                {d.createRequest}
                <ArrowUpRight size={14} />
              </span>
            </button>
            <span className="hero-link-divider" />
            <Link to="/delivery">
              {d.fromAfar}{" "}
              <span>
                {d.orderDelivery}
                <ArrowUpRight size={14} />
              </span>
            </Link>
          </div>
        </div>
      </section>
      <nav className="discovery-categories" aria-label={d.categories}>
        {CATEGORIES.map((item) => {
          const Icon = icons[item.id];
          return (
            <button
              key={item.id}
              aria-label={categoryLabel(item)}
              aria-pressed={category === item.id}
              onClick={() => {
                update({ category: item.id });
                scrollResults();
              }}
            >
              <Icon size={21} strokeWidth={1.6} />
              <span>{d.short[item.id]}</span>
              {category === item.id && <span className="category-active-dot" />}
            </button>
          );
        })}
      </nav>
      <section className="discovery-catalog" id="catalog">
        <div className="discovery-section-heading">
          <div>
            <span className="section-kicker">{d.catalogKicker}</span>
            <h2>
              {q
                ? d.searchResults
                : category !== "all"
                  ? categoryLabel(
                      CATEGORIES.find((item) => item.id === category),
                    )
                  : d.findYours}
            </h2>
            <p aria-live="polite">
              {isFetching
                ? d.updating
                : `${data?.total ?? 0} ${plural(data?.total ?? 0, t.plurals.listings)}${city !== ALL_CITIES ? fmt(d.inCity, { city }) : d.everywhere}`}
              {meta?.demo && (
                <span className="demo-tag">
                  {meta.stats.imported ? d.localVersion : d.demoCatalog}
                </span>
              )}
            </p>
          </div>
          <Link className="quiet-link" to="/requests">
            {d.viewRequests}
            <ArrowUpRight size={16} />
          </Link>
        </div>
        {!!meta?.stats.imported && (
          <div
            className="catalog-source-switch"
            role="group"
            aria-label={d.source}
          >
            <button
              type="button"
              aria-pressed={!telegramOnly}
              onClick={() => update({ source: "" })}
            >
              {t.all}
            </button>
            <button
              type="button"
              aria-pressed={telegramOnly}
              onClick={() => update({ source: "telegram", sort: "newest" })}
            >
              <Send size={14} /> {d.fromTelegram}{" "}
              <span>{meta.stats.imported}</span>
            </button>
          </div>
        )}
        <div className="catalog-layout">
          <aside className="catalog-sidebar" aria-label={d.sidebar}>
            {filterPanel}
          </aside>
          <div className="catalog-results" aria-busy={isFetching}>
            <div className="catalog-toolbar">
              <button
                className="button secondary mobile-filter-button"
                onClick={() => setFiltersOpen(true)}
              >
                <SlidersHorizontal size={17} />
                {d.filters}
                {chips.length > 0 && <span>{chips.length}</span>}
              </button>
              <label className="catalog-sort">
                <span>{d.show}</span>
                <select
                  aria-label={d.sortLabel}
                  value={sort}
                  onChange={(event) => update({ sort: event.target.value })}
                >
                  {(Object.keys(d.sort) as (keyof typeof d.sort)[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {d.sort[key]}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <div
                className="view-switch"
                role="group"
                aria-label={d.view}
              >
                {["grid", "list"].map((mode) => (
                  <button
                    key={mode}
                    aria-label={mode === "grid" ? d.grid : d.list}
                    aria-pressed={view === mode}
                    onClick={() => {
                      setView(mode);
                      try {
                        localStorage.setItem("blizu.catalog-view", mode);
                      } catch {}
                    }}
                  >
                    {mode === "grid" ? (
                      <LayoutGrid size={17} />
                    ) : (
                      <List size={18} />
                    )}
                  </button>
                ))}
              </div>
            </div>
            {chips.length > 0 && (
              <div className="discovery-filter-chips">
                {chips.map((chip) => (
                  <button
                    key={chip.label}
                    onClick={chip.clear}
                    aria-label={fmt(d.removeFilter, { label: chip.label })}
                  >
                    {chip.label}
                    <X size={13} />
                  </button>
                ))}
              </div>
            )}
            {isPending ? (
              <div className="market-grid">
                {Array.from({ length: 6 }, (_, i) => (
                  <div className="skeleton-card" key={i}>
                    <span />
                    <i />
                    <i />
                    <i />
                  </div>
                ))}
              </div>
            ) : error ? (
              <ErrorState error={error} retry={refetch} />
            ) : data?.items.length ? (
              <div
                className={`market-grid ${view === "list" ? "market-list" : ""}`}
              >
                {data.items.map((item) => (
                  <ListingCard
                    key={item.id}
                    listing={item}
                    compared={market.compared.some(
                      (other) => other.id === item.id,
                    )}
                    onCompare={() => market.toggleCompare(item)}
                  />
                ))}
              </div>
            ) : (
              <Empty
                title={d.quiet}
                description={d.quietHint}
              >
                <div className="empty-actions">
                  <button className="button secondary" onClick={reset}>
                    {t.reset}
                  </button>
                  <button
                    className="button primary"
                    onClick={() =>
                      create("request", {
                        title: q || undefined,
                        city: city === ALL_CITIES ? undefined : city,
                      })
                    }
                  >
                    {t.newRequest}
                    <ArrowRight size={16} />
                  </button>
                </div>
              </Empty>
            )}
            {data && data.total > PAGE_SIZE && (
              <nav
                className="catalog-pagination"
                aria-label={d.pages}
              >
                <button
                  className="button secondary"
                  disabled={page === 1 || isFetching}
                  onClick={() => {
                    update({ page: String(page - 1) });
                    scrollResults();
                  }}
                >
                  <ChevronLeft size={17} />
                  {t.common.back}
                </button>
                <span>
                  {page} / {Math.ceil(data.total / PAGE_SIZE)}
                </span>
                <button
                  className="button secondary"
                  disabled={page * PAGE_SIZE >= data.total || isFetching}
                  onClick={() => {
                    update({ page: String(page + 1) });
                    scrollResults();
                  }}
                >
                  {t.common.next}
                  <ChevronRight size={17} />
                </button>
              </nav>
            )}
          </div>
        </div>
      </section>
      <section className="discovery-request-banner">
        <div>
          <span className="section-kicker">
            {d.bannerKicker}
          </span>
          <h2>{d.bannerTitle}</h2>
          <p>{d.bannerText}</p>
        </div>
        <button className="button primary" onClick={() => create("request")}>
          {d.bannerButton}
          <ArrowUpRight size={18} />
        </button>
      </section>
      {recent.items.length > 0 && (
        <section className="recent-section">
          <div className="discovery-section-heading">
            <div>
              <span className="section-kicker">
                {d.recentKicker}
              </span>
              <h2>{d.recentTitle}</h2>
            </div>
          </div>
          <div className="recent-grid">
            {recent.items.map((item) => (
              <Link key={item.id} to={`/listings/${item.id}`}>
                <img src={item.image} alt="" />
                <div>
                  <strong>{item.title}</strong>
                  <span>
                    {listingCity(item)} · {listingPrice(item)}
                  </span>
                </div>
                <ArrowUpRight size={16} />
              </Link>
            ))}
          </div>
        </section>
      )}
      {requests.data?.items.some((item) => item.status === "open") && (
        <section className="discovery-open-requests">
          <div className="discovery-section-heading">
            <div>
              <span className="section-kicker">
                {d.requestsKicker}
              </span>
              <h2>{d.requestsTitle}</h2>
            </div>
            <Link className="quiet-link" to="/requests">
              {t.common.allRequests}
              <ArrowUpRight size={16} />
            </Link>
          </div>
          <div className="discovery-request-grid">
            {requests.data.items
              .filter((item) => item.status === "open")
              .slice(0, 3)
              .map((item) => (
                <Link key={item.id} to={`/requests/${item.id}`}>
                  <span>
                    <MapPin size={13} />
                    {item.city}
                    <i>{t.common.open}</i>
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  <footer>
                    <strong>
                      {item.budget
                        ? fmt(t.common.upTo, { amount: euro(item.budget) })
                        : t.common.negotiable}
                    </strong>
                    <span>
                      {item.offerCount}{" "}
                      {plural(item.offerCount, t.plurals.offers)}
                      <ArrowUpRight size={16} />
                    </span>
                  </footer>
                </Link>
              ))}
          </div>
        </section>
      )}
      <section className="discovery-how" id="how-it-works">
        <div>
          <span className="section-kicker">
            {d.howKicker}
          </span>
          <h2>
            {d.howTitle1}
            <br />
            <span>{d.howTitle2}</span>
          </h2>
          <Link className="quiet-link" to="/delivery">
            {d.howDelivery}
            <ArrowUpRight size={16} />
          </Link>
        </div>
        {d.steps
          .map((step, i) => ({
            ...step,
            icon: [Search, MessageCircle, ShieldCheck][i],
          }))
          .map((item, i) => (
          <div className="discovery-step" key={item.title}>
            <span>
              <item.icon size={21} />
              <small>0{i + 1}</small>
            </span>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </div>
        ))}
      </section>
      {filtersOpen && (
        <Modal
          title={d.filtersModal}
          onClose={() => setFiltersOpen(false)}
        >
          {filterPanel}
        </Modal>
      )}
    </div>
  );
}
