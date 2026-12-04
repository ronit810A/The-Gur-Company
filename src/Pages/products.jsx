import ProductGrid from "../Component/ProductPageData/ProductGrid";
import "../Css/home.css";
import "../Css/powder.css";

function Products({ user }) {
  return (
    <main className="powder-page">
      <ProductGrid category="all" sectionId="all-products" eyebrow="OUR COLLECTION" accountId={user?.id} />
    </main>
  );
}

export default Products;
