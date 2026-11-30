import { useState } from "react";
import { Button } from "react-bootstrap";
import { addCartItem } from "./cartData";

function CartButton({ item, label = "Add To Cart" }) {
  const [notice, setNotice] = useState("");

  const handleAdd = () => {
    try {
      addCartItem(item);
      const packageLabel = item.packageWeight ? ` (${item.packageWeight})` : "";
      setNotice(`${item.name}${packageLabel} added to cart.`);
    } catch (error) {
      setNotice(error.message);
    }
  };

  return (
    <div className="cart-product-action">
      <Button className="gur-btn" type="button" onClick={handleAdd}>
        {label}
      </Button>
      {notice && <span className="cart-product-notice" role="status">{notice}</span>}
    </div>
  );
}

export default CartButton;
