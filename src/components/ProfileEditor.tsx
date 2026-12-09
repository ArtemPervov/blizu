import { TelegramNotifications } from "./CommerceControls";
import { useUiText } from "../lib";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell,LockKeyhole,Globe2, Mail, MessageCircle, Save, UserRound } from "lucide-react";
import { CITIES, type AccountProfile, type User } from "../../shared/types";
import { api, json, useI18n, useToast, type Language } from "../lib";
import { cityName } from "../market-copy";
import { availableLanguages, localeCatalogs } from "../locales";
import { ConnectedSignIns } from "./Membership";
import { ErrorState, Field, FormError, Loading } from "./ui";
import { UserAvatar } from "./UserAvatar";

export function ProfileEditor({ user }: { user: User }) {
  const tr = useUiText();
  const { language, setLanguage } = useI18n();
  const [section,setSection]=useState('profile');
  const query = useQuery({
    queryKey: ["account-profile", user.id],
    queryFn: ({ signal }) =>
      api<{ profile: AccountProfile }>("/profile", { signal }),
  });
  return (
    <div className="profile-settings">
      <div className="workspace-heading profile-heading">
        <UserAvatar user={user} />
        <div>
          <h1>{tr("ui.profileAndContacts")}</h1>
          <p>{tr("ui.tellPeopleHowToAddressYouAnd")}</p>
        </div>
      </div>
      <nav className="profile-sections" aria-label={tr('ui.profileSections')}>{[
        {id:'profile',label:'ui.profile',icon:UserRound},{id:'notifications',label:'ui.notifications',icon:Bell},{id:'account',label:'ui.signInSettings',icon:LockKeyhole}
      ].map(({id,label,icon:Icon})=><button type="button" key={id} aria-pressed={section===id} onClick={()=>setSection(id)}><Icon size={16}/>{tr(label)}</button>)}</nav>
      <div hidden={section!=='profile'}>
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorState error={query.error} retry={query.refetch} />
      ) : (
        <ProfileForm user={user} profile={query.data.profile} />
      )}
      </div>
      <div hidden={section!=='account'} className="profile-account-panels">
      {(user.email || availableLanguages.length > 1) && <section
        className="profile-panel glass-panel"
        aria-labelledby="profile-account"
      >
        <h2 id="profile-account">
          <Globe2 size={19} /> {tr("ui.account")}
        </h2>
        <div className="profile-form-grid">
          {user.email && <div className="profile-email">
            <span>
              <Mail size={15} /> {tr("ui.signInEmail")}
            </span>
            <strong>{user.email}</strong>
          </div>}
          {availableLanguages.length > 1 && (
            <Field label={tr("ui.languageOnThisDevice")}>
              <select
                value={language}
                onChange={(event) => setLanguage(event.target.value as Language)}
              >
                {availableLanguages.map((value) => (
                  <option key={value} value={value}>{localeCatalogs[value].languageName}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
      </section>}
      <ConnectedSignIns />
      </div>
      <div hidden={section!=='notifications'}><TelegramNotifications /></div>
    </div>
  );
}

function ProfileForm({
  user,
  profile,
}: {
  user: User;
  profile: AccountProfile;
}) {
  const tr = useUiText();
  const [draft, setDraft] = useState(profile);
  const { language } = useI18n();
  const client = useQueryClient();
  const toast = useToast();
  const dirty = (Object.keys(profile) as (keyof AccountProfile)[]).some(
    (field) => draft[field] !== profile[field],
  );
  const save = useMutation({
    mutationFn: () =>
      api<{ profile: AccountProfile; user: User }>("/profile", {
        method: "PATCH",
        body: json(draft),
      }),
    onSuccess: async (result) => {
      await client.cancelQueries({ queryKey: ["me"] });
      if (
        client.getQueryData<{ user: User | null }>(["me"])?.user?.id !== user.id
      )
        return;
      client.setQueryData<{ user: User | null }>(["me"], (session) => ({ ...session, user: result.user }));
      client.setQueryData(["account-profile", user.id], {
        profile: result.profile,
      });
      setDraft(result.profile);
      for (const key of [
        "listings",
        "listing",
        "dashboard",
        "order",
        "favorites",
        "provider",
      ])
        void client.invalidateQueries({ queryKey: [key] });
      toast(tr("ui.profileSaved"), "success");
    },
  });
  const edit = <K extends keyof AccountProfile>(
    field: K,
    value: AccountProfile[K],
  ) => setDraft((current) => ({ ...current, [field]: value }));

  return (
    <form
      className="profile-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && !save.isPending) save.mutate();
      }}
    >
      <fieldset className="profile-editor-fields" disabled={save.isPending}>
        <section
          className="profile-panel glass-panel"
          aria-labelledby="profile-details-heading"
        >
          <h2 id="profile-details-heading">
            <UserRound size={19} /> {tr("ui.personalDetails")}
          </h2>
          <div className="profile-form-grid">
            <Field label={tr("ui.name")}>
              <input
                name="name"
                autoComplete="name"
                minLength={2}
                maxLength={80}
                required
                value={draft.name}
                onChange={(event) => edit("name", event.target.value)}
              />
            </Field>
            <Field label={tr("ui.profileCity")}>
              <select
                name="city"
                value={draft.city}
                onChange={(event) => edit("city", event.target.value)}
              >
                {CITIES.map((city) => (
                  <option key={city} value={city}>
                    {cityName(city, language)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={tr("ui.aboutYou")}>
            <textarea
              name="bio"
              rows={3}
              value={draft.bio}
              maxLength={500}
              aria-describedby="profile-bio-note"
              placeholder={tr("ui.addAShortDescription")}
              onChange={(event) => edit("bio", event.target.value)}
            />
          </Field>
          <div className="profile-bio-meta">
            <small id="profile-bio-note">
              {tr("ui.yourDescriptionAppearsOnYourListings")}
            </small>
            <small>{draft.bio.length} / 500</small>
          </div>
        </section>
        <section
          className="profile-panel glass-panel"
          aria-labelledby="profile-contacts-heading"
        >
          <h2 id="profile-contacts-heading">
            <MessageCircle size={19} /> {tr("ui.contacts")}
          </h2>
          <div className="profile-form-grid">
            <Field label="WhatsApp">
              <input name="whatsappPhone" type="tel" autoComplete="tel" maxLength={32}
                placeholder="+382 67 123 456" value={draft.whatsappPhone ?? ""}
                onChange={(event) => edit("whatsappPhone", event.target.value)} />
            </Field>
            <Field label="Viber">
              <input
                name="viber"
                type="tel"
                autoComplete="tel"
                maxLength={32}
                placeholder="+382 67 123 456"
                value={draft.viber}
                onChange={(event) => edit("viber", event.target.value)}
              />
            </Field>
            <Field label="Telegram">
              <input
                name="telegram"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={64}
                placeholder="@username"
                value={draft.telegram}
                onChange={(event) => edit("telegram", event.target.value)}
              />
            </Field>
          </div>
          <label className="profile-publication">
            <input
              type="checkbox"
              name="showListingContacts"
              checked={draft.showListingContacts}
              onChange={(event) =>
                edit("showListingContacts", event.target.checked)
              }
            />
            <span>
              <strong>
                {tr("ui.showViberAndTelegramOnListings")}
              </strong>
              <small>
                {tr(
                  "ui.theseContactsAppearOnListingsWithoutTheir",
                )}
              </small>
            </span>
          </label>
          <Field label={tr("ui.contactForOrders")}>
            <input
              name="contact"
              maxLength={150}
              placeholder={tr("ui.phoneNumberOrMessagingUsername")}
              aria-describedby="profile-order-contact-note"
              value={draft.contact}
              onChange={(event) => edit("contact", event.target.value)}
            />
          </Field>
          <small id="profile-order-contact-note" className="profile-field-note">
            {tr("ui.visibleToThePartiesAndArbitratorAfter")}
          </small>
        </section>
        <section className="profile-panel glass-panel" aria-labelledby="profile-capabilities-heading">
          <h2 id="profile-capabilities-heading">{tr("ui.providerCapabilities")}</h2>
          {(["canProvide", "canDeliver"] as const).map((field) => (
            <label key={field} className="profile-publication">
              <input type="checkbox" name={field} checked={draft[field] ?? field === "canProvide"}
                onChange={(event) => edit(field, event.target.checked)} />
              <span>{tr(field === "canProvide" ? "ui.canProvide" : "ui.canDeliver")}</span>
            </label>
          ))}
        </section>
      </fieldset>
      <FormError message={save.error?.message} />
      <div className={`profile-editor-actions${dirty ? " is-dirty" : ""}`}>
        {dirty && (
          <button
            type="button"
            className="button secondary"
            disabled={save.isPending}
            onClick={() => {
              setDraft(profile);
              save.reset();
            }}
          >
            {tr("ui.cancel")}
          </button>
        )}
        <button
          type="submit"
          className="button primary"
          disabled={!dirty || save.isPending}
        >
          <Save size={17} />
          {save.isPending ? tr("ui.saving") : tr("ui.saveProfile")}
        </button>
      </div>
    </form>
  );
}
