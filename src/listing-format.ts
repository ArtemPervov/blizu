import type { Listing } from "../shared/types";
import { euro, preferredLanguage } from "./lib";
import { translateUi } from "./ui-translations";
import { localeCatalogs } from "./locales";
import { allMontenegro } from "./market-copy";

export const listingPrice = (listing: Listing) => {
  const language = preferredLanguage();
  return listing.source
    ? translateUi(language, listing.source.priceLabel)
    : `${translateUi(language, "ui.from", euro(listing.price, language))} / ${translateUi(language, listing.unit)}`;
};
export const listingAuthor = (listing: Listing) =>
  listing.source?.authorName ?? listing.providerName;
export const listingCity = (
  listing: Listing,
  unknown = localeCatalogs[preferredLanguage()].common.searchCityUnknown,
) =>
  listing.source && listing.city === allMontenegro ? unknown : listing.city;
