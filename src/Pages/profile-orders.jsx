import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  CreditCard,
  PackageCheck,
  ShoppingBag,
  Truck,
  XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";
import { readAuthResponse } from "../Component/AuthPageData/authApi";

const formatPrice = (price) => `₹${Number(price || 0).toLocaleString("en-IN")}`;
const formatDate = (date) => new Date(date).toLocaleDateString("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const formatStatus = (status = "placed") => status.charAt(0).toUpperCase() + status.slice(1);
const trackingStages = [
  { status: "placed", label: "Order placed" },
  { status: "confirmed", label: "Confirmed" },
  { status: "packed", label: "Packed" },
  { status: "shipped", label: "Shipped" },
  { status: "delivered", label: "Delivered" },
];

function ProfileOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancellingOrderId, setCancellingOrderId] = useState("");
  const activeOrders = orders.filter((order) => !["delivered", "cancelled"].includes(order.status));
  const deliveredOrders = orders.filter((order) => order.status === "delivered");

  const cancelOrder = async (order) => {
    if (!window.confirm(`Cancel order ${order.id}? This action cannot be undone.`)) return;
    setCancelError("");
    setCancellingOrderId(order.id);
    try {
      const response = await fetch(`/api/auth/orders/${encodeURIComponent(order.id)}/cancel`, {
        method: "POST",
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || "This order could not be cancelled.");
      setOrders((current) => current.map((item) => item.id === order.id ? result : item));
    } catch (cancelRequestError) {
      setCancelError(cancelRequestError.message);
    } finally {
      setCancellingOrderId("");
    }
  };

  useEffect(() => {
    let active = true;
    const loadOrders = async () => {
      try {
        const response = await fetch("/api/auth/orders");
        const result = await readAuthResponse(response);
        if (!response.ok) throw new Error(result.error || "Your orders could not be loaded.");
        if (active) setOrders(Array.isArray(result) ? result : []);
        if (active) setError("");
      } catch (loadError) {
        if (active) setError(loadError.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOrders();
    const refreshInterval = window.setInterval(loadOrders, 15000);
    return () => {
      active = false;
      window.clearInterval(refreshInterval);
    };
  }, []);

  return (
    <main className="profile-page">
      <section className="profile-content">
        <div className="container">
          <div className="profile-orders">
            <div className="profile-orders-heading">
              <div>
                <p className="profile-eyebrow">YOUR GUR COMPANY ACCOUNT</p>
                <h1>Your orders</h1>
                <p className="profile-orders-intro">Follow every order from confirmation to your doorstep.</p>
              </div>
              <Link className="profile-orders-back" to="/profile">
                <ArrowLeft size={16} /> <span>Back to profile</span>
              </Link>
            </div>

            {!loading && !error && orders.length > 0 && (
              <div className="profile-order-overview" aria-label="Order summary">
                <div>
                  <span className="profile-order-overview-icon"><ShoppingBag size={18} /></span>
                  <span><small>All orders</small><strong>{orders.length}</strong></span>
                </div>
                <div>
                  <span className="profile-order-overview-icon"><Truck size={18} /></span>
                  <span><small>On the way</small><strong>{activeOrders.length}</strong></span>
                </div>
                <div>
                  <span className="profile-order-overview-icon"><PackageCheck size={18} /></span>
                  <span><small>Delivered</small><strong>{deliveredOrders.length}</strong></span>
                </div>
              </div>
            )}

            {cancelError && <p className="profile-order-cancel-error" role="alert">{cancelError}</p>}

            {loading ? (
              <div className="profile-order-loading" role="status">Loading your orders...</div>
            ) : error ? (
              <p className="profile-error" role="alert">{error}</p>
            ) : orders.length === 0 ? (
              <div className="profile-orders-empty">
                <PackageCheck size={34} />
                <h2>No orders yet</h2>
                <p>When you place an order, it will appear here.</p>
                <Link className="profile-orders-shop" to="/products">Start shopping</Link>
              </div>
            ) : (
              <div className="profile-order-list">
                {orders.map((order) => (
                  <article className="profile-order-card" key={order.id}>
                    <div className="profile-order-card-heading">
                      <div>
                        <span className="profile-order-kicker">ORDER NUMBER</span>
                        <strong className="profile-order-id">{order.id}</strong>
                      </div>
                      <div className="profile-order-date">
                        <CalendarDays size={15} />
                        <span>{formatDate(order.createdAt)}</span>
                      </div>
                      <span className={`profile-order-status is-${order.status || "placed"}`}>
                        <i aria-hidden="true" />
                        {formatStatus(order.status)}
                      </span>
                    </div>
                    {order.status === "cancelled" ? (
                      <div className="profile-order-tracking is-cancelled">This order was cancelled.</div>
                    ) : (
                      <div className="profile-order-tracking">
                        <div className="profile-tracking-heading">
                          <span>Delivery progress</span>
                          <strong>{formatStatus(order.status)}</strong>
                        </div>
                        <ol aria-label={`Order status: ${order.status || "placed"}`}>
                        {trackingStages.map((stage, index) => {
                          const currentIndex = trackingStages.findIndex((item) => item.status === (order.status || "placed"));
                          const active = index <= Math.max(currentIndex, 0);
                          return (
                            <li className={`profile-tracking-step ${active ? "is-active" : ""}`} key={stage.status}>
                              <span className="profile-tracking-marker">{index + 1}</span>
                              <small>{stage.label}</small>
                            </li>
                          );
                        })}
                        </ol>
                      </div>
                    )}
                    <div className="profile-order-items">
                      {(order.items || []).map((item) => (
                        <div className="profile-order-item" key={`${order.id}-${item.productId}-${item.packageWeight}`}>
                          <div>
                            <span className="profile-order-item-icon"><PackageCheck size={18} /></span>
                            <span className="profile-order-item-name">
                              <strong>{item.name}</strong>
                            {item.packageWeight && <small>{item.packageWeight}</small>}
                            </span>
                          </div>
                          <span className="profile-order-item-quantity">Qty {item.quantity}</span>
                          <strong>{formatPrice(item.price * item.quantity)}</strong>
                        </div>
                      ))}
                    </div>
                    <footer>
                      <span className="profile-order-payment"><CreditCard size={16} />{order.paymentMethod === "cod" ? "Cash on Delivery" : "Online payment"}</span>
                      <strong><span>Order total</span><b>{formatPrice(order.subtotal)}</b></strong>
                      {["placed", "confirmed", "packed"].includes(order.status || "placed") && (
                        <button
                          className="profile-order-cancel-button"
                          type="button"
                          onClick={() => cancelOrder(order)}
                          disabled={cancellingOrderId === order.id}
                        >
                          <XCircle size={15} />
                          {cancellingOrderId === order.id ? "Cancelling..." : "Cancel order"}
                        </button>
                      )}
                    </footer>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

export default ProfileOrders;
