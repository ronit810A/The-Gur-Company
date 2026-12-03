import { Heart, ShoppingBag, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { removeWishlistItem } from "./wishlistData";

function WishlistItems({ items, onItemsChange, onError }) {
  const handleRemove = (itemId) => {
    try {
      const updatedItems = removeWishlistItem(itemId);
      onItemsChange(updatedItems);
    } catch (error) {
      onError(error.message);
    }
  };

  if (items.length === 0) {
    return (
      <section className="wishlist-content">
        <div className="container">
          <div className="wishlist-empty heading">
            <span className="wishlist-empty-icon"><Heart size={28} /></span>
            <p className="wishlist-eyebrow">A LITTLE ROOM FOR LOVE</p>
            <h2>Your wishlist is waiting.</h2>
            <p>
              Save your favourite Gur Company products and they’ll be right
              here whenever you need them.
            </p>
            <Link className="wishlist-button" to="/products">
              Add more products <ShoppingBag size={17} />
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="wishlist-content">
      <div className="container">
        <div className="wishlist-section-heading heading">
          <div>
            <h6>SAVED WITH LOVE</h6>
            <h2>Your favourites</h2>
          </div>
          <div className="wishlist-heading-actions">
            <span>{items.length} {items.length === 1 ? "item" : "items"}</span>
            <Link className="wishlist-button" to="/products">
              Add more products <ShoppingBag size={17} />
            </Link>
          </div>
        </div>

        <div className="wishlist-grid">
          {items.map((item) => {
            const productPath = `/products/${encodeURIComponent(String(item.id))}`;
            return (
              <article className="wishlist-card" key={item.id}>
                <Link
                  className="wishlist-card-image"
                  to={productPath}
                  aria-label={`View ${item.name}`}
                >
                  {item.image ? (
                    <img src={item.image} alt={item.name} loading="lazy" decoding="async" />
                  ) : (
                    <span><Heart size={30} /></span>
                  )}
                </Link>
                <div className="wishlist-card-info">
                  <div>
                    <h3><Link className="wishlist-product-link" to={productPath}>{item.name}</Link></h3>
                    {item.price && <p>{item.price}</p>}
                  </div>
                  <button
                    type="button"
                    className="wishlist-remove"
                    aria-label={`Remove ${item.name} from wishlist`}
                    onClick={() => handleRemove(item.id)}
                  >
                    <Trash2 size={17} />
                    <span>Remove</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default WishlistItems;
