import { listingCategories } from "../shared/core-categories";
import { marketValues } from "../shared/market-values";
import { useUiText } from "./lib";
import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  ChevronDown,
  BriefcaseBusiness,
  Link2,
  Package,
  Plus,
  ShieldCheck,
  UserRound,
  Wrench,
} from "lucide-react";
import { CITIES, type Listing } from "../shared/types";
import { api, ApiError, json, useAuth, useI18n, useToast } from "./lib";
import { Field, FormError, Modal } from "./components/ui";
import { categoryName, cityName } from "./market-copy";
import type { RequestDraft } from "../shared/assistant-stream";
import { AuthOutcomeModal, ProviderSignIn } from "./components/Membership";
import {ListingPhotoPicker} from './components/ListingPhotoPicker';
import {prepareListingPhotos} from './components/ListingEditor';

export type CreateKind = "request" | "delivery" | "listing";
export type CreatePreset = Partial<Listing> & {
  productUrl?: string;
  origin?: string;
  request?: Pick<RequestDraft, "description" | "budget">;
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
  linkExisting = false,
  onClose,
  onSuccess,
}: {
  demo: boolean;
  linkExisting?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const tr = useUiText();
  const { language } = useI18n();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const auth = useAuth();
  const [legacy, setLegacy] = useState(linkExisting);
  const [denial, setDenial] = useState<{ reason?: string }>();
  const providers = auth.membership?.providers ?? [];
  const showPassword = !providers.length || legacy;
  const qc = useQueryClient();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setPending(true);
    const f = new FormData(e.currentTarget);
    try {
      if (mode === "login") {
        const account = await auth.login(String(f.get("email")), String(f.get("password")));
        if (account.charterPending) return;
      } else {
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
      if (e instanceof ApiError && e.code === "ACCOUNT_BLOCKED")
        setDenial({ reason: e.reason });
      else setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  if (denial) return <AuthOutcomeModal result="blocked" reason={denial.reason ?? ""} onClose={onClose} />;
  return (
    <Modal
      title={mode === "login" ? tr("ui.welcomeBack") : tr("ui.joinBlizu")}
      className="membership-modal"
      onClose={onClose}
    >
      <p className="modal-description">
        {mode === "login"
          ? tr("ui.findYourOrdersAndFavoritesHere")
          : tr("ui.connectWithPeopleInMontenegro")}
      </p>
      {linkExisting && <p className="modal-description">{tr("ui.linkExistingAccount")}</p>}
      {providers.length > 0 && (
        <>
          <ProviderSignIn providers={providers} disabled={pending} />
          <button type="button" className="button secondary full" aria-expanded={showPassword}
            onClick={() => setLegacy((open) => !open)}
          >{tr("ui.signInWithExistingPassword")}</button>
        </>
      )}
      {!auth.membership && <div className="segmented">
        <button
          className={mode === "login" ? "active" : ""}
          aria-pressed={mode === "login"}
          onClick={() => {
            setMode("login");
            setError("");
          }}
        >
          {tr("ui.signIn")}
        </button>
        <button
          className={mode === "register" ? "active" : ""}
          aria-pressed={mode === "register"}
          onClick={() => {
            setMode("register");
            setError("");
          }}
        >
          {tr("ui.createAnAccount")}
        </button>
      </div>}
      {showPassword && <form className="form-stack" onSubmit={submit}>
        {mode === "register" && (
          <>
            <Field label={tr("ui.whatShouldWeCallYou")}>
              <input
                name="name"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                placeholder={tr("ui.yourName")}
              />
            </Field>
            <div className="form-row">
              <Field label={tr("ui.yourCity")}>
                <select name="city" defaultValue={marketValues.defaultCity}>
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {cityName(c, language)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field
              label={tr("ui.contactDetails")}
              hint={tr(
                "ui.sharedWithTheOtherPartyAfterAn",
              )}
            >
              <input
                name="contact"
                required
                minLength={3}
                maxLength={150}
                placeholder={tr("ui.phoneOrTelegram")}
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
          label={tr("ui.password")}
          hint={mode === "register" ? tr("ui.atLeastCharacters") : undefined}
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
            placeholder={tr("ui.yourPassword")}
          />
        </Field>
        <FormError message={error} />
        <button className="button primary full" disabled={pending}>
          {pending
            ? tr("ui.pleaseWait")
            : mode === "login"
              ? tr("ui.signInToYourAccount")
              : tr("ui.createAnAccount")}
          <ArrowRight size={17} />
        </button>
      </form>}
      {demo && (
        <div className="demo-login">
          <span>{tr("ui.tryTheDemo")}</span>
          <div>
            {[
              ["customer", tr("ui.customer"), UserRound],
              ["provider", tr("ui.provider2"), Wrench],
              ["arbiter", tr("ui.arbitrator"), ShieldCheck],
              ["operator", tr("ui.operator"), BriefcaseBusiness],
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
                      const account = await auth.demoLogin(String(role));
                      if (!account.charterPending) onSuccess();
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
          <small>{tr("ui.demoAccountsAndSampleData")}</small>
        </div>
      )}
    </Modal>
  );
}

export function CreateModal({
  kind: initialKind,
  preset,
  onClose,
  deliveryEnabled,
}: {
  kind: CreateKind;
  preset?: CreatePreset;
  onClose: () => void;
  deliveryEnabled: boolean;
}) {
  const tr = useUiText();
  const { language } = useI18n();
  const { user } = useAuth();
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
  const requestPreset = kind === "request" ? preset?.request : undefined;
  const [selectedCategory, setSelectedCategory] = useState(
    drafts[initialKind]?.category ?? preset?.category ?? "repair",
  );
  const [slotType,setSlotType]=useState("standard");
  const [photos,setPhotos]=useState<File[]>([]);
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
      if (kind === "listing"){
        const payload={
            ...body,
            price: Number(f.get("price")),
            image: categoryImage[selectedCategory] ?? "home",
            listingType:slotType,
            ...(slotType==='advance_slot'?{
              totalQuota:Number(f.get('totalQuota')),quotaUnit:String(f.get('quotaUnit')),
              routeOrigin:String(f.get('routeOrigin')??'')||null,routeDestination:String(f.get('routeDestination')??'')||null,
              minThresholdEur:f.get('minThresholdEur')?Number(f.get('minThresholdEur')):null,
              maxCapEur:f.get('maxCapEur')?Number(f.get('maxCapEur')):null,
              slotDeadlineAt:f.get('slotDeadlineAt')?new Date(String(f.get('slotDeadlineAt'))).toISOString():null,
              slotExecutionAt:f.get('slotExecutionAt')?new Date(String(f.get('slotExecutionAt'))).toISOString():null,
              prepaymentRequired:f.get('prepaymentRequired')==='on',
            }:{}),
          };
        let requestBody:BodyInit=json(payload);
        if(photos.length){
          let prepared:Blob[];
          try{prepared=await prepareListingPhotos(photos);}catch(error){throw new Error(tr((error as Error).message));}
          const upload=new FormData();upload.set('data',json(payload));
          prepared.forEach((photo,index)=>upload.append('photos',photo,photos[index].name));requestBody=upload;
        }
        return api<{id:string}>('/listings',{method:'POST',body:requestBody});
      }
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
          ? tr("ui.listingPublished")
          : tr("ui.requestPostedYouLlBeNotifiedOf"),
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
          ? tr("ui.requestADelivery")
          : kind === "listing"
            ? tr("ui.yourListing")
            : tr("ui.whatDoYouNeedDone")
      }
      onClose={()=>{if(!mutation.isPending)onClose();}}
      className="publication-modal"
    >
      <p className="modal-description">
        {kind === "delivery"
          ? tr(
              "ui.addALinkSoProvidersCanEstimate",
            )
          : tr("ui.addEnoughDetailForPeopleToUnderstand")}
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
          {tr("ui.request")}
        </button>
        {deliveryEnabled && (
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
            {tr("ui.delivery")}
          </button>
        )}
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
          {tr("ui.listing")}
        </button>
      </div>
      <form
        key={kind}
        className={`form-stack publication-form${kind==='listing'?' is-listing':''}`}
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
        {kind==='listing' && <ListingPhotoPicker files={photos} onChange={setPhotos} category={selectedCategory} disabled={mutation.isPending}/>}
        <div className="publication-fields form-stack">
        {drafts[kind] && (
          <p className="draft-note">
            <Check size={15} />
            {tr("ui.draftSavedInThisTab")}
          </p>
        )}
        <Field
          label={
            kind === "listing"
              ? tr("ui.listingTitle")
              : tr("ui.requestTitle")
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
                ? tr("ui.forExampleDeliverAnEspressoMachineFrom")
                : tr("ui.forExampleFixAnAirConditionerIn")
            }
          />
        </Field>
        {kind === "request" && <Field label={tr("ui.optionalProductLink")}><input type="url" name="productUrl" pattern="https?://.*" maxLength={2000} defaultValue={draft.productUrl??""}/></Field>}
        {kind === "delivery" && (
          <>
            <Field label={tr("ui.productLink")}>
              <div className="input-with-icon">
                <Link2 size={17} />
                <input
                  name="productUrl"
                  defaultValue={draft.productUrl ?? preset?.productUrl ?? ""}
                  required
                  type="url"
                  pattern="https?://.*"
                  maxLength={2000}
                  placeholder={tr("ui.productUrlExample")}
                />
              </div>
            </Field>
            <Field label={tr("ui.shipsFrom")}>
              <select
                name="origin"
                defaultValue={draft.origin ?? preset?.origin ?? marketValues.defaultOrigin}
              >
                {marketValues.origins.map(
                  (origin) => (
                    <option key={origin} value={origin}>
                      {tr(origin)}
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
              ? tr("ui.describeYourListing")
              : tr("ui.details")
          }
        >
          <textarea
            name="description"
            defaultValue={
              draft.description ??
              (kind === "listing" ? preset?.description : requestPreset?.description) ??
              ""
            }
            required
            minLength={kind === "listing" ? 20 : 15}
            maxLength={5000}
            rows={4}
            placeholder={
              kind === "delivery"
                ? tr("ui.productWeightDimensionsAndPickupPreference")
                : tr("ui.whatNeedsDoingWhenAndAnythingElse")
            }
          />
        </Field>
        <div className="form-row">
          {kind !== "delivery" && (
            <Field label={tr("ui.category")}>
              <select
                name="category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                {listingCategories.map((id) => (
                  <option key={id} value={id}>
                    {categoryName(id, language)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={tr("ui.city")}>
            <select
              name="city"
              defaultValue={draft.city ?? preset?.city ?? user?.city ?? marketValues.defaultCity}
            >
              {CITIES.filter((c) => c !== marketValues.allCities).map((c) => (
                <option key={c} value={c}>
                  {cityName(c, language)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="form-row">
          <Field
            label={kind === "listing" ? tr("ui.startingPrice") : tr("ui.budget")}
            hint={
              kind === "listing"
                ? undefined
                : tr("ui.enterToDiscussTheBudgetInReplies")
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
                requestPreset?.budget ??
                preset?.price ??
                ""
              }
              required={kind === "listing"}
              placeholder={tr("ui.negotiable")}
            />
          </Field>
          {kind === "listing" && (
            <Field label={tr("ui.pricePer")}>
              <select
                name="unit"
                defaultValue={draft.unit ?? preset?.unit ?? marketValues.defaultUnit}
              >
                <option value={marketValues.units[0]}>{tr("ui.perService")}</option>
                <option value={marketValues.units[1]}>{tr("ui.perHour")}</option>
                <option value={marketValues.units[2]}>{tr("ui.perPortion")}</option>
                <option value={marketValues.units[3]}>{tr("ui.perItem")}</option>
                <option value={marketValues.units[4]}>{tr("ui.perKg")}</option>
                <option value={marketValues.units[5]}>{tr("ui.perConsultation")}</option>
              </select>
            </Field>
          )}
        </div>
        {kind === "listing" && <div className="form-stack commerce-panel">
          <Field label={tr("ui.listingFormat")}><select value={slotType} onChange={event=>setSlotType(event.target.value)}><option value="standard">{tr("ui.standardListing")}</option><option value="advance_slot">{tr("ui.quotaSlot")}</option></select></Field>
          {slotType==='advance_slot' && <>
            <div className="form-row"><Field label={tr("ui.slotTotalQuota")}><input name="totalQuota" type="number" min="0.01" max="1000000" step="0.01" required/></Field>
              <Field label={tr("ui.slotQuotaUnit")}><select key={selectedCategory} name="quotaUnit" defaultValue={selectedCategory==='group_buy'?'eur_share':'seats'}>{['seats','eur_share','kg','portions'].map(value=><option key={value} value={value}>{tr(`ui.quota${value}`)}</option>)}</select></Field></div>
            <div className="form-row"><Field label={tr("ui.routeOrigin")}><input name="routeOrigin" maxLength={120} required={selectedCategory==='carpool'}/></Field><Field label={tr("ui.routeDestination")}><input name="routeDestination" maxLength={120} required={selectedCategory==='carpool'}/></Field></div>
            <div className="form-row"><Field label={tr("ui.slotDeadline")}><input name="slotDeadlineAt" type="datetime-local" required/></Field><Field label={tr("ui.slotExecution")}><input name="slotExecutionAt" type="datetime-local" required/></Field></div>
            {selectedCategory==='group_buy' && <div className="form-row"><Field label={tr("ui.groupMin")}><input name="minThresholdEur" type="number" min={0} max={140} step="0.01" required/></Field><Field label={tr("ui.groupCap")}><input name="maxCapEur" type="number" min="0.01" max={140} step="0.01" required/></Field></div>}
            <label className="profile-publication"><input type="checkbox" name="prepaymentRequired"/><span>{tr("ui.slotPrepayment")}</span></label>
          </>}
        </div>}
        {kind === "listing" && (
          <details
            className="listing-contact-fields"
            open={!!(draft.telegram || draft.viber)}
          >
            <summary>
              {tr("ui.listingContactDetails")}{" "}
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <p>
              {tr(
                "ui.addOnlyTheContactsYouWantTo",
              )}
            </p>
            <div className="form-row">
              <Field label="Telegram">
                <input
                  name="telegram"
                  placeholder="@username"
                  defaultValue={draft.telegram ?? ""}
                  maxLength={33}
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </Field>
              <Field label="Viber">
                <input
                  type="tel"
                  name="viber"
                  placeholder="+382…"
                  defaultValue={draft.viber ?? ""}
                  maxLength={32}
                />
              </Field>
            </div>
          </details>
        )}
        <div className="form-note">
          <ShieldCheck size={19} />
          <p>
            {tr(
              "ui.agreeOnThePriceAndTimingBefore",
            )}
          </p>
        </div>
        </div>
        <div className="publication-footer">
        <FormError message={mutation.error?.message} />
        <button
          className="button primary full publication-submit"
          disabled={mutation.isPending}
        >
          {mutation.isPending
            ? tr("ui.publishing")
            : kind === "listing"
              ? tr("ui.publishListing")
              : tr("ui.postARequest")}
          <Plus size={18} />
        </button>
        </div>
      </form>
    </Modal>
  );
}
