import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Globe2,
  Heart,
  House,
  Leaf,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Package,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import {
  ALL_CITIES,
  CITIES,
  type Listing,
  type Notification,
} from "../shared/types";
import { api, json, useAuth, useI18n, useToast } from "./lib";
import {
  Brand,
  Empty,
  ErrorState,
  ListingCard,
  Loading,
} from "./components/ui";
import {
  AuthModal,
  CreateModal,
  type CreateKind,
  type CreatePreset,
} from "./forms";
import { ListingPage, OrderPage, RequestPage, RequestsPage } from "./pages";
import { DeliveryPage } from "./DeliveryPage";
import { DashboardPage, OrdersPage } from "./WorkspacePages";
import { DiscoverPage } from "./DiscoverPage";
import { CompareTray } from "./components/CompareTray";
import { useMarket } from "./market-state";
import { BrandSpark } from "./components/BrandIllustration";
import { OperatorPage } from "./OperatorPage";
import { useAvailableListings } from "./available-listings";
import { ReportModal, type ReportTarget } from "./components/ReportButton";
import { CityPicker } from "./components/CityPicker";
export type CreateAction = (kind: CreateKind, preset?: CreatePreset) => void;

export default function App() {
  const { user, logout } = useAuth();
  const { t, language, setLanguage } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [authOpen, setAuthOpen] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [create, setCreate] = useState<{
    kind: CreateKind;
    preset?: CreatePreset;
  } | null>(null);
  const [userMenu, setUserMenu] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [city, setCityState] = useState<string>(ALL_CITIES);
  const setCity = (value: string) => {
    setCityState(value);
    if (location.pathname === "/") {
      const search = new URLSearchParams(location.search);
      search.set("city", value);
      search.delete("page");
      navigate(
        { pathname: "/", search: search.toString() },
        { preventScrollReset: true },
      );
    }
  };
  useEffect(() => {
    if (location.pathname !== "/") return;
    const selected = new URLSearchParams(location.search).get("city");
    setCityState(
      selected && CITIES.some((item) => item === selected)
        ? selected
        : ALL_CITIES,
    );
  }, [location.pathname, location.search]);
  const intent = useRef<(() => void) | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { data: meta } = useQuery({
    queryKey: ["meta"],
    queryFn: () =>
      api<{
        demo: boolean;
        stats: {
          listings: number;
          providers: number;
          requests: number;
          imported?: number;
        };
      }>("/meta"),
  });
  const { data: notifications } = useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: () => api<{ items: Notification[] }>("/notifications"),
    enabled: !!user,
    refetchInterval: 30000,
  });
  const createAction: CreateAction = (kind, preset) => {
    if (!user) {
      intent.current = () => setCreate({ kind, preset });
      setAuthOpen(true);
    } else setCreate({ kind, preset });
  };
  const reportAction = (target: ReportTarget) => {
    if (!user) {
      intent.current = () => setReport(target);
      setAuthOpen(true);
    } else setReport(target);
  };
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setUserMenu(false);
    setMobileOpen(false);
    setNotificationsOpen(false);
    setReport(null);
  }, [location.pathname]);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setUserMenu(false);
        setNotificationsOpen(false);
      }
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <>
      <a className="skip-link" href="#main-content">
        {t.app.skip}
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <nav className="desktop-nav" aria-label={t.app.mainNav}>
            <NavLink to="/" end>
              {t.services}
            </NavLink>
            <NavLink to="/requests">
              {t.app.navRequests}
            </NavLink>
            <NavLink to="/delivery">{t.delivery}</NavLink>
          </nav>
          <div className="header-actions">
            <CityPicker city={city} onChange={setCity} />
            <label className="language-control">
              <Globe2 size={15} />
              <select
                aria-label={t.app.language}
                value={language}
                onChange={(e) => setLanguage(e.target.value as typeof language)}
              >
                <option value="ru">RU</option>
                <option value="en">EN</option>
                <option value="sr">SR</option>
              </select>
            </label>
            <div className="account-controls" ref={menuRef}>
              <Link
                className="header-favorites icon-button"
                to="/favorites"
                aria-label={t.favorites}
              >
                <Heart size={20} />
              </Link>
              {user ? (
                <>
                  <button
                    className="icon-button notifications-button"
                    aria-label={t.app.notifications}
                    aria-expanded={notificationsOpen}
                    onClick={() => {
                      setNotificationsOpen((v) => !v);
                      setUserMenu(false);
                      if (!notificationsOpen) {
                        api("/notifications/read", { method: "POST" })
                          .then(() =>
                            qc.invalidateQueries({
                              queryKey: ["notifications"],
                            }),
                          )
                          .catch((e) => toast(e.message, "error"));
                      }
                    }}
                  >
                    <Bell size={19} />
                    {notifications?.items.some((n) => !n.read) && (
                      <span className="notification-dot" />
                    )}
                  </button>
                  <button
                    className="avatar-button"
                    aria-label={t.app.accountMenu}
                    aria-expanded={userMenu}
                    onClick={() => {
                      setUserMenu((v) => !v);
                      setNotificationsOpen(false);
                    }}
                  >
                    {user.name[0]}
                  </button>
                  {userMenu && (
                    <div className="dropdown account-dropdown">
                      <strong>{user.name}</strong>
                      <small>
                        {user.isOperator
                          ? t.roles.operator
                          : user.role === "arbiter"
                            ? t.roles.arbiter
                            : user.role === "provider"
                              ? t.roles.provider
                              : t.roles.customer}
                      </small>
                      <Link to="/dashboard">
                        <UserRound size={16} />
                        {t.app.dashboard}
                      </Link>
                      {user.isOperator && (
                        <Link to="/operator">
                          <ShieldCheck size={16} />
                          {t.app.operatorPanel}
                        </Link>
                      )}
                      <Link to="/orders">
                        <Package size={16} />
                        {t.app.myOrders}
                      </Link>
                      <Link to="/favorites">
                        <Heart size={16} />
                        {t.favorites}
                      </Link>
                      <button
                        onClick={async () => {
                          await logout();
                          setUserMenu(false);
                          navigate("/");
                          toast(t.app.loggedOut);
                        }}
                      >
                        <LogOut size={16} />
                        {t.app.logout}
                      </button>
                    </div>
                  )}
                  {notificationsOpen && (
                    <div className="dropdown notifications-dropdown">
                      <strong>
                        <BrandSpark />
                        {t.app.notifications}
                      </strong>
                      {notifications?.items.length ? (
                        notifications.items.map((n) => (
                          <Link key={n.id} to={n.href}>
                            <span className="notification-symbol">
                              <Bell size={15} />
                            </span>
                            <span>{n.text}</span>
                            <ArrowUpRight size={14} />
                          </Link>
                        ))
                      ) : (
                        <p className="muted">
                          {t.app.noNotifications}
                        </p>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <button
                  className="login-button"
                  onClick={() => setAuthOpen(true)}
                >
                  <UserRound size={17} />
                  {t.login}
                </button>
              )}
            </div>
            <button
              className="button primary header-create"
              onClick={() =>
                createAction(user?.role === "provider" ? "listing" : "request")
              }
            >
              <Plus size={18} />
              {user?.role === "provider" ? t.app.addService : t.newRequest}
            </button>
            <button
              className="icon-button mobile-toggle"
              aria-label={t.app.openMenu}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
            >
              {mobileOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {mobileOpen && (
          <nav className="mobile-nav">
            <NavLink to="/">{t.services}</NavLink>
            <NavLink to="/requests">{t.requests}</NavLink>
            <NavLink to="/delivery">{t.delivery}</NavLink>
            <NavLink to="/dashboard">{t.app.dashboard}</NavLink>
            <NavLink to="/orders">{t.app.myOrders}</NavLink>
            {user?.isOperator && (
              <NavLink to="/operator">{t.app.operatorPanel}</NavLink>
            )}
            <button onClick={() => createAction("request")}>
              {t.newRequest}
            </button>
          </nav>
        )}
      </header>
      <main id="main-content" tabIndex={-1}>
        <Routes>
          <Route
            path="/"
            element={
              <DiscoverPage
                city={city}
                setCity={setCity}
                create={createAction}
                meta={meta}
              />
            }
          />
          <Route
            path="/requests"
            element={
              <RequestsPage
                city={city}
                setCity={setCity}
                create={createAction}
              />
            }
          />
          <Route
            path="/requests/:id"
            element={<RequestPage requireLogin={() => setAuthOpen(true)} />}
          />
          <Route
            path="/delivery"
            element={<DeliveryPage create={createAction} />}
          />
          <Route
            path="/listings/:id"
            element={
              <ListingPage create={createAction} report={reportAction} />
            }
          />
          <Route
            path="/dashboard"
            element={
              <DashboardPage
                create={createAction}
                requireLogin={() => setAuthOpen(true)}
              />
            }
          />
          <Route
            path="/operator"
            element={<OperatorPage requireLogin={() => setAuthOpen(true)} />}
          />
          <Route
            path="/orders"
            element={
              <OrdersPage
                create={createAction}
                requireLogin={() => setAuthOpen(true)}
              />
            }
          />
          <Route
            path="/orders/:id"
            element={<OrderPage requireLogin={() => setAuthOpen(true)} />}
          />
          <Route
            path="/favorites"
            element={<Favorites requireLogin={() => setAuthOpen(true)} />}
          />
          <Route
            path="*"
            element={
              <div className="page-shell">
                <Empty
                  title={t.app.notFound}
                  description={t.app.notFoundHint}
                >
                  <Link className="button primary" to="/">
                    {t.app.toHome}
                  </Link>
                </Empty>
              </div>
            }
          />
        </Routes>
      </main>
      <nav className="bottom-navigation" aria-label={t.app.mobileNav}>
        <NavLink to="/" end>
          <House size={20} />
          <span>{t.home}</span>
        </NavLink>
        <NavLink to="/requests">
          <MessageCircle size={20} />
          <span>{t.app.requestsTab}</span>
        </NavLink>
        <button onClick={() => createAction("request")}>
          <Plus size={22} />
          <span>{t.app.createTab}</span>
        </button>
        <NavLink to="/favorites">
          <Heart size={20} />
          <span>{t.favorites}</span>
        </NavLink>
        <NavLink to="/dashboard">
          <UserRound size={20} />
          <span>{t.orders}</span>
        </NavLink>
      </nav>
      <CompareTray />
      <footer className="site-footer">
        <div className="footer-main">
          <div>
            <Brand />
            <p>
              {t.app.footerTagline1}
              <br />
              {t.app.footerTagline2}
            </p>
          </div>
          <div className="footer-links">
            <Link to="/">{t.services}</Link>
            <Link to="/requests">{t.app.findProvider}</Link>
            <Link to="/delivery">{t.app.orderDelivery}</Link>
            <Link to="/dashboard">{t.app.dashboard}</Link>
          </div>
          <div className="footer-note">
            <span>
              <Leaf size={16} />
              {t.app.madeFor}
            </span>
            <small>
              {t.app.footerNote1}
              <br />
              {t.app.footerNote2}
            </small>
          </div>
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} blizu ·{" "}
            <a href="/credits.html" target="_blank" rel="noreferrer">
              {t.app.photos}
            </a>
          </span>
          <span>
            {meta?.demo
              ? t.app.demoNote
              : t.app.paymentNote}
          </span>
          <span className="footer-coordinates">42°25′ N &nbsp; 18°46′ E</span>
        </div>
      </footer>
      {authOpen && (
        <AuthModal
          demo={!!meta?.demo}
          onClose={() => {
            setAuthOpen(false);
            intent.current = null;
          }}
          onSuccess={() => {
            setAuthOpen(false);
            intent.current?.();
            intent.current = null;
          }}
        />
      )}
      {report && user && (
        <ReportModal {...report} onClose={() => setReport(null)} />
      )}
      {create && (
        <CreateModal
          kind={create.kind}
          preset={create.preset}
          onClose={() => setCreate(null)}
        />
      )}
    </>
  );
}

function Favorites({ requireLogin }: { requireLogin: () => void }) {
  const { user, loading } = useAuth();
  const market = useMarket();
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const f = t.favoritesPage;
  const transfer = useMutation({
    mutationFn: () =>
      Promise.all(
        guestSaved.items.map((item) =>
          api(`/favorites/${item.id}`, {
            method: "PUT",
            body: json({ saved: true }),
          }),
        ),
      ),
    onSuccess: () => {
      market.clearSaved();
      qc.invalidateQueries({ queryKey: ["favorites"] });
      toast(f.moved);
    },
    onError: (error) => toast(error.message, "error"),
  });
  const ids = useQuery({
    queryKey: ["favorites", user?.id],
    queryFn: () => api<{ ids: string[]; items: Listing[] }>("/favorites"),
    enabled: !!user,
  });
  const guestSaved = useAvailableListings(market.saved);
  const items = user ? ids.data?.items : guestSaved.items;
  return (
    <div className="page-shell">
      {user && (
        <Link className="back-link" to="/dashboard">
          <ArrowLeft size={16} aria-hidden="true" />
          {f.toDashboard}
        </Link>
      )}
      <div className="page-heading">
        <span className="section-kicker">{f.kicker}</span>
        <h1>
          {t.favorites}
          <span className="heading-dot">.</span>
        </h1>
      </div>
      {user && guestSaved.items.length > 0 && (
        <div className="guest-saved-note">
          <Heart size={18} />
          <p>
            {f.transferAsk}
          </p>
          <button
            className="button primary"
            disabled={transfer.isPending}
            onClick={() => transfer.mutate()}
          >
            {transfer.isPending ? f.transferring : f.transfer}
          </button>
        </div>
      )}
      {!user && !!items?.length && (
        <div className="guest-saved-note">
          <Heart size={18} />
          <p>
            {f.guestNote}
          </p>
          <button className="button secondary" onClick={requireLogin}>
            {t.login}
          </button>
        </div>
      )}
      {loading || guestSaved.loading ? (
        <Loading />
      ) : !user && guestSaved.error ? (
        <ErrorState error={guestSaved.error} retry={guestSaved.refetch} />
      ) : !user && !items?.length ? (
        <Empty
          title={f.guestEmpty}
          illustration="favorites"
          description={f.guestEmptyHint}
        >
          <button className="button primary" onClick={requireLogin}>
            {f.loginAccount}
          </button>
        </Empty>
      ) : user && ids.isPending ? (
        <Loading />
      ) : user && ids.error ? (
        <ErrorState error={ids.error} />
      ) : items?.length ? (
        <div className="listing-grid">
          {items.map((l) => (
            <ListingCard key={l.id} listing={l} />
          ))}
        </div>
      ) : (
        <Empty
          title={f.empty}
          illustration="favorites"
          description={f.emptyHint}
        >
          <Link className="button primary" to="/">
            {f.findSomething}
          </Link>
        </Empty>
      )}
    </div>
  );
}
