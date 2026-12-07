import { useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import type { Listing } from "../../shared/types";
import { ListingPhoto, listingPhotos, photoPlaceholder } from "./ListingPhoto";
import { fmt, useI18n } from "../lib";
import { Modal } from "./ui";

export function ListingGallery({ listing }: { listing: Listing }) {
  const { t } = useI18n();
  const g = t.gallery;
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const photos = listingPhotos(listing);
  const index = Math.min(selected, photos.length - 1);
  const photo = photos[index];
  const multiple = photos.length > 1;
  const alt = `${listing.title}${multiple ? fmt(g.photoN, { n: index + 1 }) : ""}`;
  const move = (direction: number) =>
    setSelected((index + direction + photos.length) % photos.length);
  const handleKeys = (event: KeyboardEvent) => {
    if (!multiple || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  };
  const navigation = multiple && (
    <div className="listing-gallery-nav">
      <button
        type="button"
        aria-label={g.prev}
        onClick={() => move(-1)}
      >
        <ChevronLeft size={20} />
      </button>
      <span aria-live="polite">
        {index + 1} / {photos.length}
      </span>
      <button type="button" aria-label={g.next} onClick={() => move(1)}>
        <ChevronRight size={20} />
      </button>
    </div>
  );
  return (
    <section
      className="listing-gallery"
      aria-label={g.photos}
      onKeyDown={handleKeys}
    >
      <div className="listing-photo-frame listing-gallery-stage">
        <ListingPhoto src={photo} alt={alt} loading="eager" backdrop />
        {photo !== photoPlaceholder && (
          <button
            className="listing-gallery-expand"
            type="button"
            onClick={() => setExpanded(true)}
            aria-label={g.enlarge}
          >
            <Maximize2 size={19} />
          </button>
        )}
      </div>
      {multiple && (
        <div className="listing-gallery-toolbar">
          <div
            className="listing-gallery-thumbs"
            role="group"
            aria-label={g.choose}
          >
            {photos.map((url, photoIndex) => (
              <button
                key={`${url}-${photoIndex}`}
                className="listing-photo-frame"
                type="button"
                aria-label={fmt(g.show, { n: photoIndex + 1 })}
                aria-pressed={index === photoIndex}
                onClick={() => setSelected(photoIndex)}
              >
                <ListingPhoto src={url} alt="" />
              </button>
            ))}
          </div>
          {navigation}
        </div>
      )}
      {expanded && (
        <Modal
          title={g.photos}
          className="listing-lightbox"
          onClose={() => setExpanded(false)}
          onKeyDown={(event) => {
            handleKeys(event);
            event.stopPropagation();
          }}
        >
          <div className="listing-photo-frame listing-lightbox-stage">
            <ListingPhoto src={photo} alt={alt} loading="eager" backdrop />
          </div>
          {navigation}
        </Modal>
      )}
    </section>
  );
}
