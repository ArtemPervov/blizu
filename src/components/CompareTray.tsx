import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BadgeCheck, Columns3, Star, X } from "lucide-react";
import { useMarket } from "../market-state";
import { CATEGORIES } from "../../shared/types";
import { categoryLabel, fmt, plural, useI18n } from "../lib";
import { Empty, ErrorState, Loading, Modal } from "./ui";
import { useAvailableListings } from "../available-listings";
import { listingPrice, listingAuthor, listingCity } from "../listing-format";

export function CompareTray() {
  const { compared, toggleCompare, clearCompare } = useMarket();
  const { t } = useI18n();
  const k = t.compare;
  const [open, setOpen] = useState(false);
  const available = useAvailableListings(compared, open);
  if (!compared.length) return null;
  return (
    <>
      <aside className="compare-tray" aria-label={k.tray}>
        <div className="compare-preview">
          <Columns3 size={21} />
          <div>
            <strong>{k.shortlist}</strong>
            <span>{fmt(k.count, { n: compared.length })}</span>
          </div>
        </div>
        <div className="compare-thumbs">
          {compared.map((item) => (
            <button
              key={item.id}
              onClick={() => toggleCompare(item)}
              aria-label={fmt(k.remove, { title: item.title })}
            >
              <img src={item.image} alt="" />
              <X size={11} />
            </button>
          ))}
        </div>
        <button
          className="button dark"
          disabled={compared.length < 2}
          onClick={() => setOpen(true)}
        >
          {t.common.compare}
          <ArrowRight size={16} />
        </button>
        <button
          className="icon-button"
          aria-label={k.clear}
          onClick={clearCompare}
        >
          <X size={18} />
        </button>
      </aside>
      {open && (
        <Modal title={k.title} onClose={() => setOpen(false)}>
          <p className="muted">
            {k.intro}
          </p>
          {available.loading ? (
            <Loading />
          ) : available.error ? (
            <ErrorState error={available.error} retry={available.refetch} />
          ) : !available.items.length ? (
            <Empty
              title={k.unavailable}
              description={k.unavailableHint}
            />
          ) : (
            <div className="compare-table-wrap">
              <table className="compare-table">
                <caption className="visually-hidden">
                  {k.caption}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{k.what}</th>
                    {available.items.map((item) => (
                      <th key={item.id} scope="col">
                        <img src={item.image} alt="" />
                        {item.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">{k.price}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        <strong>{listingPrice(item)}</strong>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{k.city}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>{listingCity(item)}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{k.category}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        {categoryLabel(CATEGORIES.find((c) => c.id === item.category))}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{k.provider}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        {listingAuthor(item)}
                        {item.source && <small>{k.telegramAuthor}</small>}
                        {!item.source && item.providerVerified && (
                          <span className="compare-verified">
                            <BadgeCheck size={14} />
                            {k.verified}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{k.rating}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        {item.source ? (
                          <small>{k.noRatings}</small>
                        ) : (
                          <>
                            <Star size={13} />
                            {item.providerRating.toFixed(1)}
                            <small>
                              {item.reviewCount} {plural(item.reviewCount, k.ratings)}
                            </small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{k.next}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        <Link
                          className="button secondary"
                          to={`/listings/${item.id}`}
                          onClick={() => setOpen(false)}
                        >
                          {t.common.details}
                          <ArrowRight size={14} />
                        </Link>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
