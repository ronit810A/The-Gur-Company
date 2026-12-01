import { formatCartPrice } from "./cartData";
import { Link } from "react-router-dom";

function CartSummary({ subtotal }) {
  return (
    <aside className="cart-summary">
      <div className="heading">
        <h6 className="cart-eyebrow">YOUR ORDER</h6>
        <h2>Order summary</h2>
      </div>
      <div className="cart-summary-row">
        <span>Subtotal</span>
        <strong>{formatCartPrice(subtotal)}</strong>
      </div>
      <div className="cart-summary-row">
        <span>Shipping</span>
        <span>Calculated at checkout</span>
      </div>
      <div className="cart-summary-total">
        <strong>Total</strong>
        <strong>{formatCartPrice(subtotal)}</strong>
      </div>
      <p className="cart-summary-note">
        Shipping is included in this demonstration checkout.
      </p>
      <Link className="cart-checkout-button" to="/checkout">
        Proceed to checkout
      </Link>
    </aside>
  );
}

export default CartSummary;
