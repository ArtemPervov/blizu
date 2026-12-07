import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  BriefcaseBusiness,
  Link2,
  Package,
  Plus,
  ShieldCheck,
  UserRound,
  Wrench,
} from "lucide-react";
import {
  ALL_CITIES,
  CATEGORIES,
  CITIES,
  DEFAULT_CITY,
  ORIGINS,
  UNITS,
  type Listing,
} from "../shared/types";
import { api, categoryLabel, json, useAuth, useI18n, useToast } from "./lib";
import { Field, FormError, Modal } from "./components/ui";

export type CreateKind = "request" | "delivery" | "listing";
export type CreatePreset = Partial<Listing> & {
  productUrl?: string;
  origin?: string;
};
const categoryImage: Record<string, string> = {
  repair: "repair",
  food: "food",
  auto: "auto",
  beauty: "wellness",
  business: "business",
  goods: "market",
  delivery: "delivery",
};

export function AuthModal({
  demo,
  onClose,
  onSuccess,
}: {
  demo: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const auth = useAuth();
  const qc = useQueryClient();
  const { t } = useI18n();
  const a = t.auth;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setPending(true);
    const f = new FormData(e.currentTarget);
    try {
      if (mode === "login")
        await auth.login(String(f.get("email")), String(f.get("password")));
      else {
        const result = await api("/auth/register", {
          method: "POST",
          body: json(Object.fromEntries(f)),
        });
        await qc.cancelQueries();
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
        qc.setQueryData(["me"], result);
      }
      onSuccess();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal
      title={mode === "login" ? a.welcomeBack : a.join}
      onClose={onClose}
    >
      <p className="modal-description">
        {mode === "login"
          ? a.loginIntro
          : a.registerIntro}
      </p>
      <div className="segmented">
        <button
          className={mode === "login" ? "active" : ""}
          aria-pressed={mode === "login"}
          onClick={() => {
            setMode("login");
            setError("");
          }}
        >
          {t.login}
        </button>
        <button
          className={mode === "register" ? "active" : ""}
          aria-pressed={mode === "register"}
          onClick={() => {
            setMode("register");
            setError("");
          }}
        >
          {a.createAccount}
        </button>
      </div>
      <form className="form-stack" onSubmit={submit}>
        {mode === "register" && (
          <>
            <Field label={a.name}>
              <input
                name="name"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                placeholder={a.namePlaceholder}
              />
            </Field>
            <div className="form-row">
              <Field label={a.city}>
                <select name="city" defaultValue={DEFAULT_CITY}>
                  {CITIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label={a.purpose}>
                <select name="role">
                  <option value="customer">{a.purposeCustomer}</option>
                  <option value="provider">{a.purposeProvider}</option>
                </select>
              </Field>
            </div>
            <Field
              label={a.contact}
              hint={a.contactHint}
            >
              <input
                name="contact"
                required
                minLength={3}
                maxLength={150}
                placeholder={a.contactPlaceholder}
                autoComplete="tel"
              />
            </Field>
          </>
        )}
        <Field label="Email">
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            placeholder="you@example.com"
          />
        </Field>
        <Field
          label={a.password}
          hint={mode === "register" ? a.passwordHint : undefined}
        >
          <input
            name="password"
            type="password"
            required
            minLength={mode === "register" ? 10 : 1}
            maxLength={128}
            autoComplete={
              mode === "register" ? "new-password" : "current-password"
            }
            placeholder={a.passwordPlaceholder}
          />
        </Field>
        <FormError message={error} />
        <button className="button primary full" disabled={pending}>
          {pending
            ? a.wait
            : mode === "login"
              ? a.loginAccount
              : a.createAccount}
          <ArrowRight size={17} />
        </button>
      </form>
      {demo && (
        <div className="demo-login">
          <span>{a.demoKicker}</span>
          <div>
            {[
              ["customer", t.roles.customer, UserRound],
              ["provider", a.demoProvider, Wrench],
              ["arbiter", t.roles.arbiter, ShieldCheck],
              ["operator", t.roles.operator, BriefcaseBusiness],
            ].map(([role, name, Icon]) => {
              const I = Icon as typeof UserRound;
              return (
                <button
                  disabled={pending}
                  key={String(role)}
                  onClick={async () => {
                    setPending(true);
                    setError("");
                    try {
                      await auth.demoLogin(String(role));
                      onSuccess();
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setPending(false);
                    }
                  }}
                >
                  <I size={17} />
                  {String(name)}
                </button>
              );
            })}
          </div>
          <small>{a.demoNote}</small>
        </div>
      )}
    </Modal>
  );
}

export function CreateModal({
  kind: initialKind,
  preset,
  onClose,
}: {
  kind: CreateKind;
  preset?: CreatePreset;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { t } = useI18n();
  const c = t.createForm;
  const [kind, setKind] = useState(initialKind);
  const draftKey = `blizu.draft.${user?.id}.${preset?.id ?? preset?.productUrl ?? "new"}`;
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>(
    () => {
      try {
        const value = JSON.parse(sessionStorage.getItem(draftKey) || "{}");
        return value && typeof value === "object" && !Array.isArray(value)
          ? value
          : {};
      } catch {
        return {};
      }
    },
  );
  const draft = drafts[kind] || {};
  const [selectedCategory, setSelectedCategory] = useState(
    drafts[initialKind]?.category ?? preset?.category ?? "repair",
  );
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: async (f: FormData) => {
      const body = {
        ...Object.fromEntries(f),
        kind: kind === "delivery" ? "delivery" : "service",
        category: kind === "delivery" ? "delivery" : selectedCategory,
      };
      if (kind === "listing")
        return api<{ id: string }>("/listings", {
          method: "POST",
          body: json({
            ...body,
            price: Number(f.get("price")),
            image: categoryImage[selectedCategory] ?? "home",
          }),
        });
      return api<{ id: string }>("/requests", {
        method: "POST",
        body: json({ ...body, budget: Number(f.get("budget") || 0) }),
      });
    },
    onSuccess: (result) => {
      try {
        const next = { ...drafts };
        delete next[kind];
        sessionStorage.setItem(draftKey, JSON.stringify(next));
      } catch {}
      qc.invalidateQueries();
      onClose();
      navigate(
        kind === "listing"
          ? `/listings/${result.id}`
          : `/requests/${result.id}`,
      );
      toast(
        kind === "listing"
          ? c.published
          : c.requestCreated,
      );
    },
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    mutation.mutate(new FormData(e.currentTarget));
  }
  return (
    <Modal
      title={
        kind === "delivery"
          ? c.titleDelivery
          : kind === "listing"
            ? c.titleListing
            : c.titleRequest
      }
      onClose={onClose}
    >
      <p className="modal-description">
        {kind === "delivery"
          ? c.introDelivery
          : c.introOther}
      </p>
      <div className="create-tabs">
        <button
          disabled={mutation.isPending}
          className={kind === "request" ? "active" : ""}
          aria-pressed={kind === "request"}
          onClick={() => {
            setKind("request");
            setSelectedCategory(
              drafts.request?.category ?? preset?.category ?? "repair",
            );
            mutation.reset();
          }}
        >
          <Wrench size={16} />
          {c.tabRequest}
        </button>
        <button
          disabled={mutation.isPending}
          className={kind === "delivery" ? "active" : ""}
          aria-pressed={kind === "delivery"}
          onClick={() => {
            setKind("delivery");
            mutation.reset();
          }}
        >
          <Package size={16} />
          {c.tabDelivery}
        </button>
        {user?.role === "provider" && (
          <button
            disabled={mutation.isPending}
            className={kind === "listing" ? "active" : ""}
            aria-pressed={kind === "listing"}
            onClick={() => {
              setKind("listing");
              setSelectedCategory(
                drafts.listing?.category ?? preset?.category ?? "repair",
              );
              mutation.reset();
            }}
          >
            <BriefcaseBusiness size={16} />
            {c.tabListing}
          </button>
        )}
      </div>
      <form
        key={kind}
        className="form-stack"
        onSubmit={submit}
        onChange={(event) => {
          const values = Object.fromEntries(
            new FormData(event.currentTarget),
          ) as Record<string, string>;
          const next = { ...drafts, [kind]: values };
          setDrafts(next);
          try {
            sessionStorage.setItem(draftKey, JSON.stringify(next));
          } catch {}
        }}
      >
        {drafts[kind] && (
          <p className="draft-note">
            <Check size={15} />
            {c.draftSaved}
          </p>
        )}
        <Field
          label={
            kind === "listing" ? c.listingName : c.taskShort
          }
        >
          <input
            name="title"
            required
            minLength={5}
            maxLength={120}
            defaultValue={draft.title ?? preset?.title ?? ""}
            placeholder={
              kind === "delivery"
                ? c.deliveryExample
                : c.taskExample
            }
          />
        </Field>
        {kind === "delivery" && (
          <>
            <Field label={c.productUrl}>
              <div className="input-with-icon">
                <Link2 size={17} />
                <input
                  name="productUrl"
                  defaultValue={draft.productUrl ?? preset?.productUrl ?? ""}
                  required
                  type="url"
                  pattern="https?://.*"
                  maxLength={2000}
                  placeholder={c.urlExample}
                />
              </div>
            </Field>
            <Field label={c.originLabel}>
              <select
                name="origin"
                defaultValue={draft.origin ?? preset?.origin ?? ORIGINS.russia}
              >
                {(Object.keys(ORIGINS) as (keyof typeof ORIGINS)[]).map(
                  (key) => (
                    <option key={key} value={ORIGINS[key]}>
                      {t.deliveryPage.origins[key]}
                    </option>
                  ),
                )}
              </select>
            </Field>
          </>
        )}
        <Field
          label={
            kind === "listing"
              ? c.aboutListing
              : c.details
          }
        >
          <textarea
            name="description"
            defaultValue={draft.description ?? ""}
            required
            minLength={kind === "listing" ? 20 : 15}
            maxLength={5000}
            rows={4}
            placeholder={
              kind === "delivery"
                ? c.deliveryDetails
                : c.taskDetails
            }
          />
        </Field>
        <div className="form-row">
          {kind !== "delivery" && (
            <Field label={c.category}>
              <select
                name="category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={c.city}>
            <select
              name="city"
              defaultValue={draft.city ?? preset?.city ?? user?.city ?? DEFAULT_CITY}
            >
              {CITIES.filter((c) => c !== ALL_CITIES).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="form-row">
          <Field
            label={kind === "listing" ? c.priceFrom : c.budget}
            hint={
              kind === "listing"
                ? undefined
                : c.budgetHint
            }
          >
            <input
              name={kind === "listing" ? "price" : "budget"}
              type="number"
              min={kind === "listing" ? 1 : 0}
              max={1000000}
              step="0.01"
              defaultValue={
                draft[kind === "listing" ? "price" : "budget"] ??
                preset?.price ??
                ""
              }
              required={kind === "listing"}
              placeholder={c.negotiable}
            />
          </Field>
          {kind === "listing" && (
            <Field label={c.per}>
              <select name="unit" defaultValue={draft.unit ?? UNITS.service}>
                {(Object.keys(UNITS) as (keyof typeof UNITS)[]).map((key) => (
                  <option key={key} value={UNITS[key]}>
                    {t.units[key]}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <div className="form-note">
          <ShieldCheck size={19} />
          <p>
            {c.note}
          </p>
        </div>
        <FormError message={mutation.error?.message} />
        <button className="button primary full" disabled={mutation.isPending}>
          {mutation.isPending
            ? c.publishing
            : kind === "listing"
              ? c.publish
              : t.newRequest}
          <Plus size={18} />
        </button>
      </form>
    </Modal>
  );
}
