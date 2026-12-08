import { marketValues } from "../shared/market-values";
import { useUiText } from "./lib";
import {
  lazy,
  Suspense,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Handshake,
  Link2,
  Package,
  ShieldCheck,
  Truck,
} from "lucide-react";
import type { CreateAction } from "./App";
import { Accordion } from "./components/Accordion";
import { BrandIllustration } from "./components/BrandIllustration";
import { useI18n } from "./lib";
import { localeCatalogs } from "./locales";

const ParticleScene = lazy(() => import("./components/Particles"));
const wideScreen = "(min-width: 761px)";
const isWideScreen = () => matchMedia(wideScreen).matches;
function observeScreen(onChange: () => void) {
  const media = matchMedia(wideScreen);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}


const steps = [
  {
    icon: Link2,
    title: "ui.describeYourPurchase",
    text: "ui.productLinkCountryOfOriginAndDestination",
  },
  {
    icon: Handshake,
    title: "ui.compareOffers",
    text: "ui.providersSuggestAPriceAndTimeframeChoose",
  },
  {
    icon: Truck,
    title: "ui.trackDelivery",
    text: "ui.messagesAndUpdatesAreSavedInThe",
  },
  {
    icon: Check,
    title: "ui.confirmReceipt",
    text: "ui.checkYourPurchaseAndCompleteTheOrder",
  },
];
const answers = [
  [
    "ui.howDoIGetAPrice",
    "ui.postARequestWithAProductLink",
  ],
  [
    "ui.canIDiscussTheDetailsWithThe",
    "ui.theProviderIncludesTermsWithTheirOffer",
  ],
  [
    "ui.howDoIPay",
    "ui.payTheProviderDirectlyAgreeOnPayment",
  ],
  [
    "ui.whatIfSomethingGoesWrong",
    "ui.openADisputeFromTheOrderExplain",
  ],
];

export function DeliveryPage({ create }: { create: CreateAction }) {
  const tr = useUiText();
  const { language, t } = useI18n();
  const showVisual = useSyncExternalStore(observeScreen, isWideScreen);
  const copy = localeCatalogs[language].delivery;
  const [productUrl, setProductUrl] = useState("");
  const [origin, setOrigin] = useState(marketValues.europeanOrigin);
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const url = new URL(productUrl.trim());
      if (!["http:", "https:"].includes(url.protocol)) throw new Error();
      setError("");
      create("delivery", { productUrl: url.href, origin });
    } catch {
      setError(copy.invalidUrl);
    }
  }
  return (
    <div className="page-shell delivery-page refined-page">
      <div className="page-breadcrumb">
        <Link to="/">{t.home}</Link>
        <span>/</span>
        <span>{t.delivery}</span>
      </div>
      <section className="delivery-intro" aria-labelledby="delivery-title">
        <div className="delivery-intro-copy">
          <span className="section-kicker">
            {tr("ui.fromAbroadToYourHome")}
          </span>
          <h1 id="delivery-title">
            <span className="desktop-delivery-title">
              {copy.title}
              <br />
              <em>{copy.subtitle}</em>
            </span>
            <span className="mobile-delivery-title">
              {t.deliveryMarketplaces}
            </span>
          </h1>
          <p>{copy.intro}</p>
          <form
            className="delivery-quote glass-panel"
            onSubmit={submit}
            aria-label={copy.form}
          >
            <label className="quote-url">
              <span>{copy.product}</span>
              <div>
                <Link2 size={18} />
                <input
                  type="url"
                  required
                  pattern="https?://.*"
                  maxLength={2000}
                  value={productUrl}
                  onChange={(e) => {
                    setProductUrl(e.target.value);
                    setError("");
                  }}
                  placeholder={copy.placeholder}
                  aria-label={copy.productLink}
                  autoCapitalize="none"
                  enterKeyHint="go"
                  aria-describedby={error ? "quote-error" : "quote-help"}
                  aria-invalid={!!error}
                />
              </div>
            </label>
            <div className="quote-bottom">
              <label>
                <span>{copy.origin}</span>
                <select
                  aria-label={copy.originLabel}
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                >
                  {marketValues.origins.map(
                    (value, index) => (
                      <option key={value} value={value}>
                        {copy.countries[index]}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <button className="button primary" type="submit">
                {copy.submit}
                <ArrowRight size={17} />
              </button>
            </div>
            {error && (
              <p id="quote-error" className="form-error" role="alert">
                {error}
              </p>
            )}
          </form>
          <p className="quote-help" id="quote-help">
            <ShieldCheck size={14} />
            {copy.help}
          </p>
          <Link className="quiet-link delivery-temu-link" to="/?q=Temu#catalog">
            {copy.temu} <ArrowUpRight size={16} />
          </Link>
        </div>
        <div
          className="delivery-visual"
          aria-label={tr("ui.deliveryFromRussiaChinaAndEuropeTo")}
        >
          <div className="delivery-visual-heading">
            <span className="tiny-label">{tr("ui.onTheWay")}</span>
            <span>RU · CN · EU → ME</span>
          </div>
          {showVisual && (
            <div className="parcel-art refined-parcel" aria-hidden="true">
              <Suspense
                fallback={
                  <div className="parcel-fallback">
                    <Package size={90} strokeWidth={0.8} />
                  </div>
                }
              >
                <ParticleScene variant="delivery" />
              </Suspense>
            </div>
          )}
          <div className="delivery-destination glass-panel">
            <span className="destination-mark">
              <Package size={21} strokeWidth={1.4} />
            </span>
            <div>
              <small>{tr("ui.destination")}</small>
              <strong>{tr("ui.montenegro")}</strong>
            </div>
            <span className="destination-line" />
            <ArrowUpRight size={20} />
          </div>
          <p className="delivery-visual-caption">
            {tr("ui.fromPurchaseToPickupInOneOrder")}
          </p>
        </div>
      </section>
      <section
        className="delivery-process"
        aria-labelledby="delivery-process-title"
      >
        <div className="refined-section-heading">
          <div>
            <span className="section-kicker">
              {tr("ui.deliveryMadeSimple")}
            </span>
            <h2 id="delivery-process-title">{tr("ui.fourEasySteps")}</h2>
          </div>
          <Link className="quiet-link" to="/orders?kind=delivery">
            {tr("ui.myDeliveries")}
            <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="delivery-process-grid">
          {steps.map(({ icon: Icon, title, text }, i) => (
            <div className="process-item" key={title}>
              <div className="process-item-top">
                <Icon size={23} strokeWidth={1.4} />
                <span>0{i + 1}</span>
              </div>
              <h3>{tr(title)}</h3>
              <p>{tr(text)}</p>
            </div>
          ))}
        </div>
      </section>
      <section
        className="delivery-answers"
        aria-labelledby="delivery-answers-title"
      >
        <div>
          <span className="section-kicker">{tr("ui.beforeYouStart")}</span>
          <h2 id="delivery-answers-title">
            {tr("ui.knowWhatTo")}
            <br />
            <em>{tr("ui.expect")}</em>
          </h2>
          <p>{tr("ui.answersToCommonDeliveryQuestions")}</p>
          <BrandIllustration kind="route" />
        </div>
        <div className="answer-list">
          {answers.map(([question, answer]) => (
            <Accordion key={question} title={tr(question)}>
              <p>{tr(answer)}</p>
            </Accordion>
          ))}
        </div>
      </section>
    </div>
  );
}
