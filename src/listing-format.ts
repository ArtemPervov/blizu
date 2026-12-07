import { ALL_CITIES, type Listing } from "../shared/types";
import { euro, tr } from "./lib";

export const listingPrice = (listing: Listing) =>
  listing.source?.priceLabel ?? `${tr("from")} ${euro(listing.price)} / ${listing.unit}`;
export const listingAuthor = (listing: Listing) =>
  listing.source?.authorName ?? listing.providerName;
export const listingCity = (listing: Listing) =>
  listing.source && listing.city === ALL_CITIES
    ? tr("cityAskAuthor")
    : listing.city;
    