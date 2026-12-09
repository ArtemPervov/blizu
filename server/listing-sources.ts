import type { ListingSource } from "../shared/types.js";
import { Store } from "./db.js";
import {categoryIllustration,isStockListingImage} from '../shared/category-art.js';

type SourceRow = Omit<ListingSource, "kind" | "photos" | "priceKnown"> & {
  id: string;
  listingId: string | null;
  effectivePhotos: string;
  priceKnown: number;
};
export function attachListingSources<T extends Record<string, unknown>>(
  store: Store,
  items: T[],
): (T & { source?: ListingSource; photos?: string[] })[] {
  if (!items.length) return [];
  const media = new Map<string,{source?:ListingSource;photos:string[]}>(
    store
      .all<SourceRow>(
        `SELECT l.id,s.*,COALESCE(e.photos,s.photos) effectivePhotos
         FROM listings l LEFT JOIN listing_sources s ON s.listingId=l.id
         LEFT JOIN listing_edits e ON e.listingId=l.id
         WHERE l.id IN (${items.map(() => "?").join(",")})
           AND (s.listingId IS NOT NULL OR e.listingId IS NOT NULL)`,
        ...items.map((item) => String(item.id)),
      )
      .map((row) => {
        const photos = JSON.parse(row.effectivePhotos) as string[];
        if (!row.listingId) return [row.id, { photos }] as const;
        const source: ListingSource = {
          kind: "telegram",
          channel: row.channel,
          messageId: row.messageId,
          authorName: row.authorName,
          postedAt: row.postedAt,
          importedAt: row.importedAt,
          url: row.url,
          priceLabel: row.priceLabel,
          priceKnown: Boolean(row.priceKnown),
          photos,
        };
        return [row.id, { source, photos }] as const;
      }),
  );
  return items.map(item=>{
    const attached=media.get(String(item.id));
    const fallback=!attached?.source && !attached?.photos?.length && !String(item.providerId).startsWith('demo-') && isStockListingImage(String(item.image));
    return {...item,...(fallback?{image:categoryIllustration(String(item.category))}:{}),...attached};
  });
}
