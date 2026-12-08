import { AdminPage } from "./AdminPage";
import { useLiveUpdates } from "./useLiveUpdates";
import { hasSystemRole } from "../shared/types";
import { marketValues } from "../shared/market-values";
import { useUiText } from "./lib";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Navigate,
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
  ClipboardList,
  Heart,
  House,
  Leaf,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Package,
  ShieldCheck,
  ShoppingBag,
  Truck,
  UserRound,
  X,
  Trash2,
} from "lucide-react";
import { CITIES, type Listing, type Notification } from "../shared/types";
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
import {
  DashboardPage,
  OrdersPage,
  ProfilePage,
  WorkspaceFrame,
} from "./WorkspacePages";
import { OrderHelpPage, PublicProviderPage } from "./PublicPages";
import { ConversationsPage } from "./ConversationPages";
import { LanguagePicker, ThemeToggle } from "./components/AppearanceControls";
import { AuthOutcomeModal, CharterModal, MiniAppSignInModal } from "./components/Membership";
import { UserAvatar } from "./components/UserAvatar";
import { DiscoverPage } from "./DiscoverPage";
import { TelegramMiniApp, TelegramNavigation } from "./TelegramMiniApp";
import { isTelegramMiniApp } from "./telegram-runtime";
import { CompareTray } from "./components/CompareTray";
import { useMarket } from "./market-state";
import { BrandSpark } from "./components/BrandIllustration";
import { OperatorPage } from "./OperatorPage";
import { useAvailableListings } from "./available-listings";
import { ReportModal, type ReportTarget } from "./components/ReportButton";
import { CityPicker } from "./components/CityPicker";
import { DesktopNavigation } from "./components/DesktopNavigation";
import { AssistantWidget } from "./AssistantPage";
import { catalogCities, orderHelpPath } from "./market-copy";
export type CreateAction = (kind: CreateKind, preset?: CreatePreset) => void;

export default function App() {
  const tr = useUiText();
  const { user, pendingUser, membership, logout } = useAuth();
  useLiveUpdates(user?.id);
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const authResult = membership ? new URLSearchParams(location.search).get("auth") : null;
  const [authOpen, setAuthOpen] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [create, setCreate] = useState<{
    kind: CreateKind;
    preset?: CreatePreset;
  } | null>(null);
  const [userMenu, setUserMenu] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [city, setCityState] = useState(marketValues.allCities);
  const activeCatalogCities =
    location.pathname === "/"
      ? catalogCities(new URLSearchParams(location.search))
      : [];
  const setCity = (value: string) => {
    setCityState(value);
    if (location.pathname === "/") {
      const search = new URLSearchParams(location.search);
      search.delete("cities");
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
    const [selected] = catalogCities(new URLSearchParams(location.search));
    setCityState(
      selected && CITIES.some((item) => item === selected)
        ? selected
        : marketValues.allCities,
    );
  }, [location.pathname, location.search]);
  const intent = useRef<(() => void) | null>(null);
  function closeAuth() {
    setAuthOpen(false);
    intent.current = null;
    if (authResult) {
      const params = new URLSearchParams(location.search);
      params.delete("auth");
      navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true });
    }
  }
  function finishAuth() {
    const action = intent.current;
    closeAuth();
    action?.();
  }
  const menuRef = useRef<HTMLDivElement>(null);
  const { data: meta, isPending: metaPending } = useQuery({
    queryKey: ["meta"],
    queryFn: () =>
      api<{
        demo: boolean;
        deliveryEnabled: boolean;
        assistantEnabled?: boolean;
        stats: {
          listings: number;
          providers: number;
          requests: number;
          imported?: number;
        };
      }>("/meta"),
  });
  const deliveryEnabled = meta?.deliveryEnabled === true;
  const { data: notifications } = useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: () => api<{ items: Notification[] }>("/notifications"),
    enabled: !!user,
    refetchInterval: 30000,
  });
  const clearNotifications = useMutation({
    mutationFn: () =>
      api("/notifications", { method: "DELETE", body: json({}) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications", user?.id] });
    },
    onError: (error) => toast(error.message, "error"),
  });
  const authorize = (action: () => void) => {
    if (user) action();
    else {
      intent.current = action;
      setAuthOpen(true);
    }
  };
  const createAction: CreateAction = (kind, preset) => {
    if (kind === "delivery" && !deliveryEnabled) return;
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
    if (location.hash !== "#catalog")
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
        {tr("ui.skipToContent")}
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <DesktopNavigation deliveryEnabled={deliveryEnabled} />
          <div className="header-actions">
            <CityPicker
              city={city}
              summary={
                activeCatalogCities.length > 1
                  ? `${tr("ui.selected")} ${activeCatalogCities.length}`
                  : undefined
              }
              onChange={setCity}
            />
            <LanguagePicker />
            <ThemeToggle />
            <div className="account-controls" ref={menuRef}>
              <Link
                className="header-favorites icon-button"
                to="/favorites"
                aria-label={tr("ui.favorites")}
              >
                <Heart size={20} />
              </Link>
              {user ? (
                <>
                  <button
                    className="icon-button notifications-button"
                    aria-label={tr("ui.notifications")}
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
                    aria-label={tr("ui.accountMenu")}
                    aria-expanded={userMenu}
                    onClick={() => {
                      setUserMenu((v) => !v);
                      setNotificationsOpen(false);
                    }}
                  >
                    <UserAvatar user={user} />
                  </button>
                  {userMenu && (
                    <div className="dropdown account-dropdown">
                      <strong>{user.name}</strong>
                      <small>
                        {hasSystemRole(user, "admin")
                          ? tr("ui.adminRole")
                          : user.isOperator
                          ? tr("ui.operator")
                          : hasSystemRole(user, "arbiter")
                            ? tr("ui.arbitrator")
                            : user.role === "provider"
                              ? tr("ui.provider")
                              : tr("ui.customer")}
                      </small>
                      <Link to="/dashboard">
                        <UserRound size={16} />
                        {tr("ui.myAccount")}
                      </Link>
                      <Link
                        to="/dashboard?tab=listings"
                        onClick={() => setUserMenu(false)}
                      >
                        <ClipboardList size={16} />
                        {tr("ui.myListings")}
                      </Link>
                      {hasSystemRole(user, "admin") && (
                        <Link to="/admin"><ShieldCheck size={16}/>{tr("ui.adminPageTitle")}</Link>
                      )}
                      {user.isOperator && (
                        <Link to="/operator">
                          <ShieldCheck size={16} />
                          {tr("ui.operatorDashboard")}
                        </Link>
                      )}
                      <Link to="/orders">
                        <Package size={16} />
                        {tr("ui.myOrders")}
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
                          toast(tr("ui.youSignedOut"));
                        }}
                      >
                        <LogOut size={16} />
                        {tr("ui.signOut")}
                      </button>
                    </div>
                  )}
                  {notificationsOpen && (
                    <div className="dropdown notifications-dropdown">
                      <strong>
                        <BrandSpark />
                        {tr("ui.notifications")}
                      </strong>
                      {!!notifications?.items.length && (
                        <button
                          type="button"
                          className="notification-clear"
                          disabled={clearNotifications.isPending}
                          onClick={() => clearNotifications.mutate()}
                        >
                          <Trash2 size={15} /> {tr("ui.clearNotifications")}
                        </button>
                      )}
                      {notifications?.items.length ? (
                        notifications.items.map((n) => (
                          <Link key={n.id} to={n.href}>
                            <span className="notification-symbol">
                              <Bell size={15} />
                            </span>
                            <span>{tr(n.text)}</span>
                            <ArrowUpRight size={14} />
                          </Link>
                        ))
                      ) : (
                        <p className="muted">
                          {tr(
                            "ui.repliesAndUpdatesOnYourOrdersWill",
                          )}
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
              onClick={() => createAction("listing")}
            >
              <Plus size={18} />
              {t.newListing}
            </button>
            <button
              className="icon-button mobile-toggle"
              aria-label={mobileOpen ? tr("ui.closeMenu") : tr("ui.openMenu")}
              aria-expanded={mobileOpen}
              aria-controls={mobileOpen ? "mobile-menu" : undefined}
              onClick={() => setMobileOpen((v) => !v)}
            >
              {mobileOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {mobileOpen && (
          <nav
            className="mobile-nav"
            id="mobile-menu"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a, button"))
                setMobileOpen(false);
            }}
          >
            <NavLink to="/" end>
              {t.services}
            </NavLink>
            <NavLink to="/requests">{t.requests}</NavLink>
            {deliveryEnabled ? (
              <NavLink to="/delivery">{t.delivery}</NavLink>
            ) : (
              <NavLink to={orderHelpPath}>{t.orderHelp}</NavLink>
            )}
            <NavLink to="/dashboard">{t.orders}</NavLink>
            <NavLink to="/orders">{t.myOrders}</NavLink>
            {hasSystemRole(user ?? undefined, "admin") && <NavLink to="/admin">{tr("ui.adminPageTitle")}</NavLink>}
            {user?.isOperator && (
              <NavLink to="/operator">{tr("ui.operatorDashboard")}</NavLink>
            )}
            <button onClick={() => createAction("listing")}>
              {t.newListing}
            </button>
          </nav>
        )}
      </header>
      <main id="main-content" tabIndex={-1}>
        <TelegramNavigation />
        <Routes>
          <Route path="/mini-app" element={<TelegramMiniApp />} />
          <Route
            path="/"
            element={<DiscoverPage create={createAction} meta={meta} />}
          />
          <Route
            path="/requests"
            element={
              <RequestsPage
                city={city}
                setCity={setCity}
                create={createAction}
                deliveryEnabled={deliveryEnabled}
              />
            }
          />
          <Route
            path="/requests/:id"
            element={<RequestPage requireLogin={() => setAuthOpen(true)} />}
          />
          <Route
            path="/delivery"
            element={
              deliveryEnabled ? (
                <DeliveryPage create={createAction} />
              ) : metaPending ? (
                <Loading />
              ) : (
                <Navigate replace to={orderHelpPath} />
              )
            }
          />
          <Route
            path={orderHelpPath}
            element={<OrderHelpPage create={createAction} />}
          />
          <Route path="/providers/:id" element={<PublicProviderPage />} />
          <Route
            path="/listings/:id"
            element={
              <ListingPage authorize={authorize} report={reportAction} />
            }
          />
          <Route
            path="/dashboard"
            element={
              <DashboardPage
                create={createAction}
                deliveryEnabled={deliveryEnabled}
                requireLogin={() => setAuthOpen(true)}
              />
            }
          />
          <Route
            path="/dashboard/profile"
            element={<ProfilePage requireLogin={() => setAuthOpen(true)} />}
          />
          <Route
            path="/dashboard/messages/:id?"
            element={
              <ConversationsPage requireLogin={() => setAuthOpen(true)} />
            }
          />
          <Route path="/admin" element={<AdminPage requireLogin={()=>setAuthOpen(true)}/>}/>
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
          {meta?.assistantEnabled && (
            <Route
              path="/assistant"
              element={<Navigate to="/" replace state={{ openAssistant: true }} />}
            />
          )}
          <Route
            path="*"
            element={
              <div className="page-shell">
                <Empty
                  title={tr("ui.pageNotFound")}
                  description={tr(
                    "ui.tryExploringTheMarketplace",
                  )}
                >
                  <Link className="button primary" to="/">
                    {tr("ui.backToHome")}
                  </Link>
                </Empty>
              </div>
            }
          />
        </Routes>
      </main>
      <nav className="bottom-navigation" aria-label={t.mobileNav}>
        <NavLink to="/" end>
          <House size={20} />
          <span>{t.home}</span>
        </NavLink>
        <NavLink to="/requests">
          <MessageCircle size={20} />
          <span>{t.requestsShort}</span>
        </NavLink>
        {deliveryEnabled ? (
          <NavLink to="/delivery">
            <Truck size={20} />
            <span>{t.delivery}</span>
          </NavLink>
        ) : (
          <NavLink to={orderHelpPath}>
            <ShoppingBag size={20} />
            <span>{t.orderHelpShort}</span>
          </NavLink>
        )}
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
      {meta?.assistantEnabled && (
        <AssistantWidget
          openOnLoad={location.state?.openAssistant === true}
          editDraft={(action) => {
            const preset = { ...action.draft, id: `assistant-${action.id}` };
            if (action.kind === "requestDraft") {
              createAction("request", { ...preset, request: action.draft });
            } else {
              createAction("listing", preset);
            }
          }}
        />
      )}
      <footer className="site-footer">
        <div className="footer-main">
          <div>
            <Brand />
            <p>
              {tr("ui.closerToPeople")}
              <br />
              {tr("ui.closerToHome")}
            </p>
          </div>
          <div className="footer-links">
            <Link to="/">{tr("ui.servicesAndGoods")}</Link>
            <Link to="/requests">{tr("ui.findAProvider")}</Link>
            <Link to={deliveryEnabled ? "/delivery" : orderHelpPath}>
              {deliveryEnabled ? tr("ui.requestDelivery") : t.orderHelp}
            </Link>
            <Link to="/dashboard">{tr("ui.myAccount")}</Link>
          </div>
          <div className="footer-note">
            <span>
              <Leaf size={16} />
              {tr("ui.madeForLifeInMontenegro")}
            </span>
            <small>
              {tr("ui.makeArrangementsAndHelpEachOther")}
              <br />
              {tr("ui.andFeelAtHome")}
            </small>
          </div>
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} blizu ·{" "}
            <a href="/credits.html" target="_blank" rel="noreferrer">
              {tr("ui.photos")}
            </a>
          </span>
          <span>
            {meta?.demo
              ? tr("ui.listingsMarkedDemoContainSampleData")
              : tr("ui.payTheOtherPartyDirectly")}
          </span>
          <span className="footer-coordinates">42°25′ N &nbsp; 18°46′ E</span>
        </div>
      </footer>
      {authResult === "blocked" || authResult === "failed" || authResult === "linked" || authResult === "already-linked"
        ? <AuthOutcomeModal result={authResult} onClose={closeAuth} />
        : authResult === "mini-app-link"
          ? <MiniAppSignInModal external={!isTelegramMiniApp()} onClose={closeAuth} onSuccess={finishAuth} />
          : (authOpen || authResult === "link-existing" || (authResult === "charter" && pendingUser)) && (
            pendingUser && membership
              ? <CharterModal onClose={closeAuth} onSuccess={finishAuth} />
              : isTelegramMiniApp()
                ? <MiniAppSignInModal external={false} onClose={closeAuth} onSuccess={finishAuth} />
                : <AuthModal demo={!!meta?.demo} linkExisting={authResult === "link-existing"}
                    onClose={closeAuth} onSuccess={finishAuth} />
          )}
      {report && user && (
        <ReportModal {...report} onClose={() => setReport(null)} />
      )}
      {create && (
        <CreateModal
          kind={create.kind}
          preset={create.preset}
          deliveryEnabled={deliveryEnabled}
          onClose={() => setCreate(null)}
        />
      )}
    </>
  );
}

function Favorites({ requireLogin }: { requireLogin: () => void }) {
  const tr = useUiText();
  const { user, loading } = useAuth();
  const market = useMarket();
  const qc = useQueryClient();
  const toast = useToast();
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
      toast(tr("ui.favoritesMovedToYourAccount"));
    },
    onError: (error) => toast(error.message, "error"),
  });
  const { t } = useI18n();
  const ids = useQuery({
    queryKey: ["favorites", user?.id],
    queryFn: () => api<{ ids: string[]; items: Listing[] }>("/favorites"),
    enabled: !!user,
  });
  const guestSaved = useAvailableListings(market.saved);
  const items = user ? ids.data?.items : guestSaved.items;
  const content = (
    <>
      {user && (
        <Link className="back-link favorites-back" to="/dashboard">
          <ArrowLeft size={16} aria-hidden="true" />
          {tr("ui.backToMyAccount")}
        </Link>
      )}
      <div className="page-heading">
        <span className="section-kicker">{tr("ui.yourSavedItems")}</span>
        <h1>
          {t.favorites}
          <span className="heading-dot">.</span>
        </h1>
      </div>
      {user && guestSaved.items.length > 0 && (
        <div className="guest-saved-note">
          <Heart size={18} />
          <p>
            {tr(
              "ui.moveTheListingsSavedOnThisDevice",
            )}
          </p>
          <button
            className="button primary"
            disabled={transfer.isPending}
            onClick={() => transfer.mutate()}
          >
            {transfer.isPending ? tr("ui.moving") : tr("ui.moveFavorites")}
          </button>
        </div>
      )}
      {!user && !!items?.length && (
        <div className="guest-saved-note">
          <Heart size={18} />
          <p>
            {tr(
              "ui.yourFavoritesAreSavedOnThisDevice",
            )}
          </p>
          <button className="button secondary" onClick={requireLogin}>
            {tr("ui.signIn")}
          </button>
        </div>
      )}
      {loading || guestSaved.loading ? (
        <Loading />
      ) : !user && guestSaved.error ? (
        <ErrorState error={guestSaved.error} retry={guestSaved.refetch} />
      ) : !user && !items?.length ? (
        <Empty
          title={tr("ui.saveUsefulListings")}
          illustration="favorites"
          description={tr(
            "ui.tapTheHeartToSaveAListing",
          )}
        >
          <button className="button primary" onClick={requireLogin}>
            {tr("ui.signInToYourAccount")}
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
          title={tr("ui.startSavingFavorites")}
          illustration="favorites"
          description={tr(
            "ui.tapTheHeartOnAnyListingYou",
          )}
        >
          <Link className="button primary" to="/">
            {tr("ui.browseListings")}
          </Link>
        </Empty>
      )}
    </>
  );
  return user ? (
    <WorkspaceFrame user={user}>{content}</WorkspaceFrame>
  ) : (
    <div className="page-shell">{content}</div>
  );
}
