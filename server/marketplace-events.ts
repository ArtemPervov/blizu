import { coreCategories } from "../shared/core-categories.js";
import { marketValues } from "../shared/market-values.js";
import { Store } from "./db.js";
import { VISIBLE_LISTING_SQL } from "./moderation.js";

export function notifyProvidersForRequest(store:Store,id:string) {
  const request=store.get<{customerId:string;category:string;city:string;kind:string;title:string}>("SELECT * FROM requests WHERE id=?",id)!;
  const canonical=coreCategories.includes(request.category as typeof coreCategories[number]);
  const category=canonical?'l.coreCategory':'l.category';
  const recipients=store.all<{id:string}>(`SELECT DISTINCT u.id FROM users u WHERE u.status='active' AND u.id<>?
    AND u.id NOT GLOB 'source-*' AND ${request.kind==='delivery'?'u.canDeliver=1':'u.canProvide=1'}
    AND (EXISTS(SELECT 1 FROM listings l WHERE l.providerId=u.id AND ${category}=?
      AND (l.city=? OR l.city=? OR ?=?) AND ${VISIBLE_LISTING_SQL})
      OR (?='delivery' AND (u.city=? OR u.city=? OR ?=?)))`,request.customerId,request.category,
      request.city,marketValues.allCities,request.city,marketValues.allCities,request.kind,
      request.city,marketValues.allCities,request.city,marketValues.allCities);
  for(const provider of recipients)store.notify(provider.id,`Новая заявка: ${request.title}`,`/requests/${id}`,'request');
}
