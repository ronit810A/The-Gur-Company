import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, CreditCard, IndianRupee, Truck } from "lucide-react";
import {
  clearCartItems,
  formatCartPrice,
  getCartSubtotal,
  readCartItems,
} from "../Component/CartPageData/cartData";
import "../Css/checkout.css";

const emptyAddress = {
  name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
};

function Checkout() {
  const location = useLocation();
  const navigate = useNavigate();
  const isSuccess = location.pathname === "/checkout/success";
  const stripeSessionId = new URLSearchParams(location.search).get("session_id");
  const [items] = useState(readCartItems);
  const [address, setAddress] = useState(emptyAddress);
  const [paymentMethods, setPaymentMethods] = useState({ codEnabled: true, stripeEnabled: false });
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [orderId, setOrderId] = useState("");
  const [orderPlaced, setOrderPlaced] = useState(false);

  useEffect(() => {
    if (!orderPlaced) return undefined;
    const redirectTimer = window.setTimeout(() => navigate("/profile/orders"), 2500);
    return () => window.clearTimeout(redirectTimer);
  }, [navigate, orderPlaced]);

  useEffect(() => {
    fetch("/api/checkout/config")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Payment methods could not be loaded.");
        setPaymentMethods(result);
        if (!result.codEnabled && result.stripeEnabled) setPaymentMethod("stripe");
      })
      .catch((loadError) => setError(loadError.message));

    fetch("/api/auth/profile")
      .then(async (response) => {
        if (!response.ok) return;
        const result = await response.json();
        if (result.profile) {
          setAddress((current) => ({
            ...current,
            name: result.profile.name || "",
            email: result.profile.email || "",
            phone: result.profile.phone || "",
          }));
        }
      })
      .catch(() => {});

    if (isSuccess) {
      if (stripeSessionId) {
        fetch(`/api/checkout/stripe-session/${encodeURIComponent(stripeSessionId)}`)
          .then(async (response) => {
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Payment could not be verified.");
            setOrderId(result.orderId);
            clearCartItems();
            setOrderPlaced(true);
          })
          .catch((verifyError) => setError(verifyError.message));
      }
    }
  }, [isSuccess, stripeSessionId]);

  const verificationError = error || (
    isSuccess && !stripeSessionId
      ? "Stripe did not return a payment reference. Please contact the store if you were charged."
      : ""
  );

  const subtotal = useMemo(() => {
    try {
      return getCartSubtotal(items);
    } catch {
      return 0;
    }
  }, [items]);

  const updateAddress = (field) => (event) => {
    setAddress((current) => ({ ...current, [field]: event.target.value }));
  };

  const submitOrder = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const payload = { ...address, items, paymentMethod };
      const endpoint = paymentMethod === "stripe"
        ? "/api/checkout/stripe-session"
        : "/api/checkout/order";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Checkout could not be completed.");

      if (paymentMethod === "stripe") {
        window.location.assign(result.url);
        return;
      }

      setOrderId(result.orderId);
      clearCartItems();
      setOrderPlaced(true);
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <main className="checkout-page">
        <section className="checkout-success">
          <span className="checkout-success-icon"><CheckCircle2 size={34} /></span>
          <p className="checkout-eyebrow">
            {verificationError ? "PAYMENT STATUS" : orderPlaced ? "ORDER CONFIRMED" : "VERIFYING PAYMENT"}
          </p>
          <h1>{verificationError ? "We couldn’t confirm your order." : "Thank you for your order."}</h1>
          {orderId && <p className="checkout-order-id">Order: <strong>{orderId}</strong></p>}
          {verificationError && <p className="checkout-error" role="alert">{verificationError}</p>}
          {!verificationError && !orderId && <p>Verifying your payment…</p>}
          {orderPlaced && (
            <>
              <p className="checkout-redirect-note">Your order is confirmed. Opening My Orders shortly…</p>
              <button className="checkout-primary-button checkout-orders-button" type="button" onClick={() => navigate("/profile/orders")}>
                View my orders
              </button>
            </>
          )}
        </section>
      </main>
    );
  }

  if (orderPlaced) {
    return (
      <main className="checkout-page">
        <section className="checkout-success">
          <span className="checkout-success-icon"><CheckCircle2 size={34} /></span>
          <p className="checkout-eyebrow">ORDER CONFIRMED</p>
          <h1>Your COD order has been placed.</h1>
          <p className="checkout-order-id">Order: <strong>{orderId}</strong></p>
          <p className="checkout-redirect-note">Opening My Orders shortly…</p>
          <button className="checkout-primary-button checkout-orders-button" type="button" onClick={() => navigate("/profile/orders")}>
            View my orders
          </button>
        </section>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="checkout-page">
        <section className="checkout-empty">
          <h1>Your cart is empty.</h1>
          <a className="checkout-primary-button" href="/products">Continue shopping</a>
        </section>
      </main>
    );
  }

  return (
    <main className="checkout-page">
      <div className="checkout-container">
        <header className="checkout-heading">
          <p className="checkout-eyebrow">SECURE CHECKOUT</p>
          <h1>Complete your order</h1>
        </header>

        <form className="checkout-layout" onSubmit={submitOrder}>
          <div className="checkout-form">
            <section className="checkout-section">
              <h2><Truck size={20} /> Delivery details</h2>
              <div className="checkout-fields">
                <label>Full name<input required value={address.name} onChange={updateAddress("name")} maxLength={100} /></label>
                <label>Email<input required type="email" value={address.email} onChange={updateAddress("email")} maxLength={254} /></label>
                <label>Phone number<input required type="tel" value={address.phone} onChange={updateAddress("phone")} maxLength={40} /></label>
                <label className="checkout-field-wide">Address<textarea required value={address.address} onChange={updateAddress("address")} maxLength={300} rows={3} /></label>
                <label>City<input required value={address.city} onChange={updateAddress("city")} /></label>
                <label>State<input value={address.state} onChange={updateAddress("state")} /></label>
                <label>Pincode<input required value={address.pincode} onChange={updateAddress("pincode")} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} /></label>
              </div>
            </section>

            <section className="checkout-section">
              <h2><CreditCard size={20} /> Payment method</h2>
              <div className="checkout-payment-options">
                {paymentMethods.codEnabled && (
                  <label className={paymentMethod === "cod" ? "is-selected" : ""}>
                    <input type="radio" name="payment" value="cod" checked={paymentMethod === "cod"} onChange={() => setPaymentMethod("cod")} />
                    <span className="checkout-payment-icon"><IndianRupee size={18} /></span>
                    <span><strong>Cash on Delivery</strong><small>Pay when your order arrives</small></span>
                  </label>
                )}
                {paymentMethods.stripeEnabled && (
                  <label className={paymentMethod === "stripe" ? "is-selected" : ""}>
                    <input type="radio" name="payment" value="stripe" checked={paymentMethod === "stripe"} onChange={() => setPaymentMethod("stripe")} />
                    <span className="checkout-payment-icon"><CreditCard size={18} /></span>
                    <span><strong>Pay with Stripe</strong><small>UPI, cards and online payments</small></span>
                  </label>
                )}
              </div>
            </section>
          </div>

          <aside className="checkout-summary">
            <h2>Order summary</h2>
            {items.map((item) => (
              <div className="checkout-item" key={item.id}>
                <span>{item.name}{item.packageWeight ? ` · ${item.packageWeight}` : ""}<small>Qty: {item.quantity}</small></span>
                <strong>{formatCartPrice(getCartSubtotal([item]))}</strong>
              </div>
            ))}
            <div className="checkout-total"><strong>Total</strong><strong>{formatCartPrice(subtotal)}</strong></div>
            {error && <p className="checkout-error" role="alert">{error}</p>}
            <button className="checkout-primary-button" type="submit" disabled={submitting}>
              {submitting ? "Please wait…" : paymentMethod === "stripe" ? "Continue to Stripe" : "Place COD order"}
            </button>
          </aside>
        </form>
      </div>
    </main>
  );
}

export default Checkout;
