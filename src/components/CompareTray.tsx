import { useUiText } from "../lib";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BadgeCheck, Columns3, Star, X } from "lucide-react";
import { useMarket } from "../market-state";
import { categoryName } from "../market-copy";
import { useI18n } from "../lib";
import { Empty, ErrorState, Loading, Modal } from "./ui";
import { useAvailableListings } from "../available-listings";
import { listingPrice, listingAuthor, listingCity } from "../listing-format";

export function CompareTray() {
  const tr = useUiText();
  const { language } = useI18n();
  const { compared, toggleCompare, clearCompare } = useMarket();
  const [open, setOpen] = useState(false);
  const available = useAvailableListings(compared, open);
  if (!compared.length) return null;
  return (
    <>
      <aside
        className="compare-tray"
        aria-label={tr("ui.listingsToCompare")}
      >
        <div className="compare-preview">
          <Columns3 size={21} />
          <div>
            <strong>{tr("ui.yourShortlist")}</strong>
            <span>
              {compared.length} {tr("ui.ofListings")}
            </span>
          </div>
        </div>
        <div className="compare-thumbs">
          {compared.map((item) => (
            <button
              key={item.id}
              onClick={() => toggleCompare(item)}
              aria-label={tr("ui.removeFromComparison2", item.title)}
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
          {tr("ui.compare")}
          <ArrowRight size={16} />
        </button>
        <button
          className="icon-button"
          aria-label={tr("ui.clearComparison")}
          onClick={clearCompare}
        >
          <X size={18} />
        </button>
      </aside>
      {open && (
        <Modal
          title={tr("ui.compareListings")}
          onClose={() => setOpen(false)}
        >
          <p className="muted">
            {tr(
              "ui.compareTheTermsAndOpenAListing",
            )}
          </p>
          {available.loading ? (
            <Loading />
          ) : available.error ? (
            <ErrorState error={available.error} retry={available.refetch} />
          ) : !available.items.length ? (
            <Empty
              title={tr("ui.theseListingsAreUnavailable")}
              description={tr("ui.chooseOtherListingsFromTheCatalog")}
            />
          ) : (
            <div className="compare-table-wrap">
              <table className="compare-table">
                <caption className="visually-hidden">
                  {tr("ui.compareSelectedListings")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("ui.details2")}</th>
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
                    <th scope="row">{tr("ui.startingPrice2")}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        <strong>{listingPrice(item)}</strong>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{tr("ui.city")}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>{listingCity(item)}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{tr("ui.category")}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        {categoryName(item.category, language)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{tr("ui.provider")}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        {listingAuthor(item)}
                        {item.source && <small>{tr("ui.telegramAuthor")}</small>}
                        {!item.source && item.providerVerified && (
                          <span className="compare-verified">
                            <BadgeCheck size={14} />
                            {tr("ui.verifiedProfile2")}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{tr("ui.rating2")}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        {item.source ? (
                          <small>{tr("ui.noRatingsOnBlizu")}</small>
                        ) : (
                          <>
                            <Star size={13} />
                            {item.providerRating.toFixed(1)}
                            <small>
                              {item.reviewCount} {tr("ui.ratings")}
                            </small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">{tr("ui.nextStep")}</th>
                    {available.items.map((item) => (
                      <td key={item.id}>
                        <Link
                          className="button secondary"
                          to={`/listings/${item.id}`}
                          onClick={() => setOpen(false)}
                        >
                          {tr("ui.viewDetails")}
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
