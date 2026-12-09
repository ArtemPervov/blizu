import { uiMessages } from "../shared/ui-messages.js";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import {
  maxListingPhotoBytes,
  type ListingEditorData,
  type ListingUpdate,
} from "../shared/listing-edit.js";
import type { Listing } from "../shared/types.js";
import type { Store } from "./db.js";
import { HttpError } from "./errors.js";
import { audit, isBlocked } from "./moderation.js";
import {categoryIllustration,isStockListingImage} from '../shared/category-art.js';

const uploadedImage = /^edit-[a-f0-9]{32}\.webp$/;
const importedImage = /^[a-f0-9]{64}\.(jpg|png|webp)$/;
export const isListingImageFile = (file: string) =>
  uploadedImage.test(file) || importedImage.test(file);

const formatPrice = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

type EditRow = Pick<
  Listing,
  "id" | "providerId" | "title" | "description" | "category" | "city" | "price" | "unit" | "image"
> & {
  revision: number;
  photos: string;
  imported: number;
  priceKnown: number;
  telegram: string;
  viber: string;
};

export function createListingEditor(store: Store, uploadDir: string) {
  function editable(id: string, actorId: string) {
    const row = store.get<EditRow>(
      `SELECT l.id,l.providerId,l.title,l.description,l.category,l.city,l.price,l.unit,l.image,
        COALESCE(e.revision,0) revision,COALESCE(e.photos,s.photos,'[]') photos,
        s.listingId IS NOT NULL imported,COALESCE(s.priceKnown,1) priceKnown,
        COALESCE(c.telegram,'') telegram,COALESCE(c.viber,'') viber
       FROM listings l LEFT JOIN listing_edits e ON e.listingId=l.id
       LEFT JOIN listing_sources s ON s.listingId=l.id
       LEFT JOIN listing_contacts c ON c.listingId=l.id WHERE l.id=?`,
      id,
    );
    if (!row) throw new HttpError(404, uiMessages["ui.listingNotFound"]);
    if (
      isBlocked(store, actorId) ||
      (row.providerId !== actorId && !store.get(
        "SELECT userId FROM operator_access WHERE userId=? UNION SELECT userId FROM user_system_roles WHERE userId=? AND role='admin'",
        actorId, actorId,
      ))
    )
      throw new HttpError(403, uiMessages["ui.theListingAuthorOrAnAdministratorCan"]);
    return row;
  }

  function read(id: string, actorId: string): ListingEditorData {
    const { providerId, image, photos, imported, priceKnown, price, ...fields } =
      editable(id, actorId);
    return {
      ...fields,
      price: priceKnown ? price : null,
      photos: JSON.parse(photos) as string[],
      imported: Boolean(imported),
    };
  }

  function enforceRevision(row: EditRow, revision: number) {
    if (revision !== row.revision) {
      throw new HttpError(409, uiMessages["ui.theListingHasChangedReopenTheEditor"]);
    }
  }

  async function removeUploads(files: string[]) {
    await Promise.allSettled(
      files.flatMap((file) => [
        rm(resolve(uploadDir, "listings", file), { force: true }),
        rm(resolve(uploadDir, "listing-previews", `${file}.640.webp`), { force: true }),
      ]),
    );
  }

  async function writePhoto(file: Express.Multer.File, name: string) {
    const photo = sharp(file.buffer, { limitInputPixels: 24_000_000 });
    let image: Buffer;
    try {
      const { format } = await photo.metadata();
      if (!format || !["jpeg", "png", "webp"].includes(format)) {
        throw new HttpError(400, uiMessages["ui.useJpegPngOrWebpPhotos"]);
      }
      image = await photo
        .autoOrient()
        .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, uiMessages["ui.couldnTProcessThisPhotoChooseAnother"]);
    }
    await writeFile(resolve(uploadDir, "listings", name), image, { flag: "wx" });
  }

  async function preparePhotos(id:string,files:Express.Multer.File[]){
    if(files.reduce((sum,file)=>sum+file.size,0)>maxListingPhotoBytes)
      throw new HttpError(413,uiMessages['ui.newPhotosExceedTheMbUploadLimit']);
    const created:string[]=[];
    try{
      if(files.length)await mkdir(resolve(uploadDir,'listings'),{recursive:true});
      for(const file of files){const name=`edit-${randomBytes(16).toString('hex')}.webp`;created.push(name);await writePhoto(file,name);}
      return {photos:created.map(name=>`/api/listing-images/${id}/${name}`),discard:()=>removeUploads(created)};
    }catch(error){await removeUploads(created);throw error;}
  }

  async function update(
    id: string,
    actorId: string,
    input: ListingUpdate,
    files: Express.Multer.File[],
  ) {
    const current = editable(id, actorId);
    enforceRevision(current, input.revision);
    if(input.category!==current.category && store.get("SELECT 1 FROM orders WHERE listingId=? AND bookedQuota=1 AND quotaReleased=0 LIMIT 1",id))
      throw new HttpError(409,uiMessages["ui.slotAlreadyBooked"]);
    if (input.price === null && !current.imported)
      throw new HttpError(400, uiMessages["ui.enterTheListingPrice"]);
    const original = JSON.parse(current.photos) as string[];
    const keep = input.photos.flatMap((photo) => "keep" in photo ? [photo.keep] : []);
    const uploads = input.photos.flatMap((photo) => "upload" in photo ? [photo.upload] : []);
    if (
      keep.some((url) => !original.includes(url)) ||
      new Set(keep).size !== keep.length ||
      files.length !== uploads.length ||
      new Set(uploads).size !== uploads.length ||
      uploads.some((index) => index >= files.length)
    )
      throw new HttpError(400, uiMessages["ui.checkListingPhotos"]);
    if (files.reduce((total, file) => total + file.size, 0) > maxListingPhotoBytes)
      throw new HttpError(413, uiMessages["ui.newPhotosExceedTheMbUploadLimit"]);

    const created: string[] = [];
    try {
      if (files.length) await mkdir(resolve(uploadDir, "listings"), { recursive: true });
      for (const file of files) {
        const name = `edit-${randomBytes(16).toString("hex")}.webp`;
        created.push(name);
        await writePhoto(file, name);
      }
      const photos = input.photos.map((photo) =>
        "keep" in photo ? photo.keep : `/api/listing-images/${id}/${created[photo.upload]}`,
      );
      const fallback = current.imported ? "/images/telegram-placeholder.svg" : categoryIllustration(input.category);
      const image = photos[0] ?? (original.length || !current.imported && isStockListingImage(current.image) || current.image.startsWith('/images/abstract/') ? fallback : current.image);
      store.transaction(() => {
        const latest = editable(id, actorId);
        enforceRevision(latest, input.revision);
        store.run(
          "UPDATE listings SET title=?, description=?, category=?, city=?, price=?, unit=?, image=? WHERE id=?",
          input.title, input.description, input.category, input.city, input.price ?? 0, input.unit, image, id,
        );
        store.run(
          `INSERT INTO listing_edits (listingId,revision,photos) VALUES (?,?,?)
           ON CONFLICT(listingId) DO UPDATE SET revision=excluded.revision,photos=excluded.photos`,
          id, input.revision + 1, JSON.stringify(photos),
        );
        if (input.telegram || input.viber) {
          store.run(
            `INSERT INTO listing_contacts (listingId,telegram,viber) VALUES (?,?,?)
             ON CONFLICT(listingId) DO UPDATE SET telegram=excluded.telegram,viber=excluded.viber`,
            id, input.telegram, input.viber,
          );
        } else store.run("DELETE FROM listing_contacts WHERE listingId=?", id);
        if (current.imported && input.price !== (current.priceKnown ? current.price : null)) {
          const label = input.price === null ? "Цена не указана"
            : input.price === 0 ? "Бесплатно" : formatPrice.format(input.price);
          store.run(
            "UPDATE listing_sources SET priceKnown=?, priceLabel=? WHERE listingId=?",
            Number(input.price !== null), label, id,
          );
        }
        if (actorId !== current.providerId) {
          audit(store, actorId, "listing.edit", "listing", id, input.title, "Редактирование объявления",
            { title: current.title, price: current.priceKnown ? current.price : null, photos: original.length },
            { title: input.title, price: input.price, photos: photos.length },
          );
        }
      });
    } catch (error) {
      await removeUploads(created);
      throw error;
    }
    await removeUploads(original
      .filter((url) => !keep.includes(url))
      .map((url) => url.slice(url.lastIndexOf("/") + 1))
      .filter((file) => uploadedImage.test(file)));
  }

  return { read, update, preparePhotos };
}
