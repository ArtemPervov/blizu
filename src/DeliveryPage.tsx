import { lazy, Suspense, useState, type FormEvent } from "react";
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
import { ORIGINS } from "../shared/types";

const ParticleScene = lazy(() => import("./components/Particles"));

const STEP_ICONS = [Link2, Handshake, Truck, Check];

type OriginKey = keyof typeof ORIGINS;

export function DeliveryPage({ create }: { create: CreateAction }) {
  const { t } = useI18n();
  const d = t.deliveryPage;
  const [productUrl, setProductUrl] = useState("");
  const [origin, setOrigin] = useState<string>(ORIGINS.europe);
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const url = new URL(productUrl.trim());
      if (!["http:", "https:"].includes(url.protocol)) throw new Error();
      setError("");
      create("delivery", { productUrl: url.href, origin });
    } catch {
      setError(d.urlError);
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
          <span className="section-kicker">{d.kicker}</span>
          <h1 id="delivery-title">
            {d.title1}
            <br />
            <em>{d.title2}</em>
          </h1>
          <p>
            {d.intro}
          </p>
          <form
            className="delivery-quote glass-panel"
            onSubmit={submit}
            aria-label={d.form}
          >
            <label className="quote-url">
              <span>{d.what}</span>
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
                  placeholder={d.urlPlaceholder}
                  aria-label={d.urlLabel}
                  aria-describedby={error ? "quote-error" : "quote-help"}
                  aria-invalid={!!error}
                />
              </div>
            </label>
            <div className="quote-bottom">
              <label>
                <span>{d.from}</span>
                <select
                  aria-label={d.originLabel}
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                >
                  {(Object.keys(ORIGINS) as OriginKey[]).map((key) => (
                    <option key={key} value={ORIGINS[key]}>
                      {d.origins[key]}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button primary" type="submit">
                {d.submit}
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
            {d.help}
          </p>
        </div>
        <div
          className="delivery-visual"
          aria-label={d.visual}
        >
          <div className="delivery-visual-heading">
            <span className="tiny-label">{d.visualKicker}</span>
            <span>RU · CN · EU → ME</span>
          </div>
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
          <div className="delivery-destination glass-panel">
            <span className="destination-mark">
              <Package size={21} strokeWidth={1.4} />
            </span>
            <div>
              <small>{d.destination}</small>
              <strong>{d.montenegro}</strong>
            </div>
            <span className="destination-line" />
            <ArrowUpRight size={20} />
          </div>
          <p className="delivery-visual-caption">
            {d.caption}
          </p>
        </div>
      </section>
      <section
        className="delivery-process"
        aria-labelledby="delivery-process-title"
      >
        <div className="refined-section-heading">
          <div>
            <span className="section-kicker">{d.processKicker}</span>
            <h2 id="delivery-process-title">{d.processTitle}</h2>
          </div>
          <Link className="quiet-link" to="/orders?kind=delivery">
            {d.myDeliveries}
            <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="delivery-process-grid">
          {d.steps.map(({ title, text }, i) => {
            const Icon = STEP_ICONS[i];
            return (
            <div className="process-item" key={title}>
              <div className="process-item-top">
                <Icon size={23} strokeWidth={1.4} />
                <span>0{i + 1}</span>
              </div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
            );
          })}
        </div>
      </section>
      <section
        className="delivery-answers"
        aria-labelledby="delivery-answers-title"
      >
        <div>
          <span className="section-kicker">{d.answersKicker}</span>
          <h2 id="delivery-answers-title">
            {d.answersTitle1}
            <br />
            <em>{d.answersTitle2}</em>
          </h2>
          <p>{d.answersText}</p>
          <BrandIllustration kind="route" />
        </div>
        <div className="answer-list">
          {d.answers.map(({ q, a }) => (
            <Accordion key={q} title={q}>
              <p>{a}</p>
            </Accordion>
          ))}
        </div>
      </section>
    </div>
  );
}
