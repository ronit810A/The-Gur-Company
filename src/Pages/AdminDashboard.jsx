import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Check,
  CircleDollarSign,
  CreditCard,
  LayoutDashboard,
  Leaf,
  LogOut,
  Eye,
  EyeOff,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import "../Css/admin.css";

const categories = [
  { value: "powder", label: "Jaggery powder" },
  { value: "block", label: "Jaggery block" },
  { value: "syrup", label: "Jaggery syrup" },
];

const emptyForm = {
  name: "",
  category: "powder",
  price: "",
  stock: "",
  status: "active",
  description: "",
  image: "",
  packages: [],
};

const maxProductImageSize = 10 * 1024 * 1024;
const maxStoredProductImageSize = 2.5 * 1024 * 1024;
const maxProductImageDimension = 2048;
const productImageTypes = ["image/jpeg", "image/png", "image/webp"];
const formatPrice = (price) => `₹${Number(price).toLocaleString("en-IN")}`;

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Product image could not be read."));
    };
    reader.onerror = () => reject(new Error("Product image could not be read."));
    reader.readAsDataURL(blob);
  });
}

async function optimizeProductImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image could not be opened. Try another image file.");
  }

  try {
    const scale = Math.min(1, maxProductImageDimension / Math.max(bitmap.width, bitmap.height));
    let width = Math.max(1, Math.floor(bitmap.width * scale));
    let height = Math.max(1, Math.floor(bitmap.height * scale));
    const canvas = document.createElement("canvas");

    for (let attempt = 0; attempt < 12; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Product image could not be processed.");
      context.drawImage(bitmap, 0, 0, width, height);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
      if (!blob || blob.type !== "image/webp") {
        throw new Error("This browser could not optimize the image. Try another browser.");
      }
      if (blob.size <= maxStoredProductImageSize) return readBlobAsDataUrl(blob);

      width = Math.max(1, Math.floor(width * 0.8));
      height = Math.max(1, Math.floor(height * 0.8));
    }

    throw new Error("This image could not be reduced to the required size.");
  } finally {
    bitmap.close();
  }
}

async function fetchProducts() {
  const response = await fetch("/api/admin/products");
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Products could not be loaded.");
  if (!Array.isArray(result)) throw new Error("Product data is in an unexpected format.");
  return result;
}

async function fetchOrders() {
  const response = await fetch("/api/admin/orders");
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Orders could not be loaded.");
  if (!Array.isArray(result)) throw new Error("Order data is in an unexpected format.");
  return result;
}

function AdminDashboard({ userEmail, onLogout }) {
  const imageReaderRef = useRef(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [paymentSettings, setPaymentSettings] = useState({
    codEnabled: true,
    stripeEnabled: false,
    publishableKey: "",
    secretKey: "",
    hasSecretKey: false,
  });
  const [savingPayments, setSavingPayments] = useState(false);
  const [showStripeSecret, setShowStripeSecret] = useState(false);

  const loadProducts = useCallback(async () => {
    try {
      setProducts(await fetchProducts());
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchProducts()
      .then((items) => {
        if (active) setProducts(items);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadOrders = () => {
      fetchOrders()
        .then((items) => {
          if (active) setOrders(items);
        })
        .catch((loadError) => {
          if (active) setError(loadError.message);
        })
        .finally(() => {
          if (active) setOrdersLoading(false);
        });
    };

    loadOrders();
    const refreshInterval = window.setInterval(loadOrders, 15000);
    return () => {
      active = false;
      window.clearInterval(refreshInterval);
    };
  }, []);

  useEffect(() => {
    fetch("/api/admin/payment-settings")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Payment settings could not be loaded.");
        setPaymentSettings((current) => ({ ...current, ...result }));
      })
      .catch((loadError) => setError(loadError.message));
  }, []);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = categoryFilter === "all" || product.category === categoryFilter;
      const matchesSearch = !query || product.name.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [categoryFilter, products, search]);

  const activeCount = products.filter((product) => product.status === "active").length;
  const stockCount = products.reduce((total, product) => total + product.stock, 0);
  const inventoryValue = products.reduce((total, product) => total + product.price * product.stock, 0);

  const openForm = (product) => {
    setFormOpen(true);
    setEditingId(product?.id || "");
    setForm(product ? {
      name: product.name,
      category: product.category,
      price: String(product.price),
      stock: String(product.stock),
      status: product.status,
      description: product.description || "",
      image: product.image || "",
      packages: (product.packages || []).map((item) => ({
        weight: item.weight,
        price: String(item.price),
      })),
    } : { ...emptyForm });
    setError("");
  };

  const closeForm = () => {
    imageReaderRef.current = null;
    setFormOpen(false);
    setEditingId("");
    setForm({ ...emptyForm });
  };

  const updatePackage = (index, key, value) => {
    setForm((current) => ({
      ...current,
      packages: current.packages.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item
      ),
    }));
  };

  const addPackage = () => {
    setForm((current) => ({
      ...current,
      packages: [...current.packages, { weight: "", price: "" }],
    }));
  };

  const removePackage = (index) => {
    setForm((current) => ({
      ...current,
      packages: current.packages.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const uploadProductImage = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    imageReaderRef.current = null;
    if (!productImageTypes.includes(file.type)) {
      setError("Choose a JPG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }
    if (file.size > maxProductImageSize) {
      setError("Product image must be 10 MB or smaller.");
      event.target.value = "";
      return;
    }

    const uploadId = {};
    imageReaderRef.current = uploadId;
    setError("");
    event.target.value = "";
    try {
      const image = await optimizeProductImage(file);
      if (imageReaderRef.current !== uploadId) return;
      imageReaderRef.current = null;
      setForm((current) => ({ ...current, image }));
    } catch (imageError) {
      if (imageReaderRef.current !== uploadId) return;
      imageReaderRef.current = null;
      setError(imageError.message);
    }
  };

  const saveProduct = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    const payload = {
      ...form,
      name: form.name.trim(),
      price: Number(form.price),
      stock: Number(form.stock),
      description: form.description.trim(),
      image: form.image.trim(),
      packages: form.packages.map((item) => ({
        weight: item.weight.trim(),
        price: Number(item.price),
      })),
    };

    try {
      const response = await fetch(editingId ? `/api/products/${encodeURIComponent(editingId)}` : "/api/products", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(result?.error || "Product could not be saved.");
      closeForm();
      await loadProducts();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (product) => {
    if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
    setError("");
    try {
      const response = await fetch(`/api/products/${encodeURIComponent(product.id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Product could not be deleted.");
      setProducts((current) => current.filter((item) => item.id !== product.id));
    } catch (deleteError) {
      setError(deleteError.message);
    }
  };

  const updateOrderStatus = async (orderId, status) => {
    setError("");
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Order status could not be updated.");
      setOrders((current) => current.map((order) => order.id === orderId ? result : order));
    } catch (statusError) {
      setError(statusError.message);
    }
  };

  const savePaymentSettings = async (event) => {
    event.preventDefault();
    setSavingPayments(true);
    setError("");
    try {
      const response = await fetch("/api/admin/payment-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codEnabled: paymentSettings.codEnabled,
          stripeEnabled: paymentSettings.stripeEnabled,
          publishableKey: paymentSettings.publishableKey,
          secretKey: paymentSettings.secretKey,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Payment settings could not be saved.");
      setPaymentSettings((current) => ({ ...current, ...result, secretKey: "" }));
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSavingPayments(false);
    }
  };

  const logout = async () => {
    setError("");
    try {
      const response = await fetch("/api/admin/logout", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not sign out.");
      onLogout();
    } catch (logoutError) {
      setError(logoutError.message);
    }
  };

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/" aria-label="The Gur Company home">
          <span className="admin-brand-icon"><Leaf size={21} /></span>
          <span>The Gur Company<small>STORE ADMIN</small></span>
        </a>
        <div className="admin-nav-label">WORKSPACE</div>
        <a className="admin-nav-link is-current" href="/admin"><LayoutDashboard size={18} /> Dashboard</a>
        <a className="admin-nav-link" href="/powder"><Package size={18} /> Storefront</a>
        <div className="admin-sidebar-bottom">
          <span className="admin-status-dot" />
          Local product API connected
        </div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <div><span className="admin-breadcrumb">Workspace /</span> Products</div>
          <div className="admin-account">
            <span>{userEmail}</span>
            <a className="admin-store-link" href="/" target="_blank" rel="noreferrer">View storefront <span aria-hidden="true">↗</span></a>
            <button type="button" className="admin-logout-button" onClick={logout}><LogOut size={15} /> Sign out</button>
          </div>
        </header>

        <div className="admin-content">
          <div className="admin-page-heading">
            <div>
              <p className="admin-eyebrow">YOUR STORE AT A GLANCE</p>
              <h1>Product dashboard</h1>
              <p>Manage your jaggery collection, prices and stock in one place.</p>
            </div>
            <button type="button" className="admin-primary-button" onClick={() => openForm()}>
              <Plus size={18} /> Add product
            </button>
          </div>

          {error && <div className="admin-alert" role="alert"><AlertTriangle size={18} />{error}</div>}

          <section className="admin-payment-panel">
            <div className="admin-panel-heading">
              <div>
                <h2><CreditCard size={18} /> Payment settings</h2>
                <p>Enable Cash on Delivery and configure Stripe Checkout.</p>
              </div>
            </div>
            <form className="admin-payment-form" onSubmit={savePaymentSettings}>
              <label className="admin-payment-toggle">
                <input
                  type="checkbox"
                  checked={paymentSettings.codEnabled}
                  onChange={(event) => setPaymentSettings((current) => ({ ...current, codEnabled: event.target.checked }))}
                />
                <span><strong>Cash on Delivery</strong><small>Allow customers to pay when their order arrives.</small></span>
              </label>
              <label className="admin-payment-toggle">
                <input
                  type="checkbox"
                  checked={paymentSettings.stripeEnabled}
                  onChange={(event) => setPaymentSettings((current) => ({ ...current, stripeEnabled: event.target.checked }))}
                />
                <span><strong>Stripe Checkout</strong><small>Accept cards and UPI through Stripe.</small></span>
              </label>
              <label>Stripe publishable key
                <input
                  value={paymentSettings.publishableKey}
                  onChange={(event) => setPaymentSettings((current) => ({ ...current, publishableKey: event.target.value }))}
                  placeholder="pk_live_..."
                />
              </label>
              <label>Stripe secret key
                <span className="admin-secret-field">
                  <input
                    type={showStripeSecret ? "text" : "password"}
                    value={paymentSettings.secretKey}
                    onChange={(event) => setPaymentSettings((current) => ({ ...current, secretKey: event.target.value }))}
                    placeholder={paymentSettings.hasSecretKey ? "Secret key already configured" : "sk_live_..."}
                  />
                  <button
                    type="button"
                    className="admin-secret-toggle"
                    onClick={() => setShowStripeSecret((visible) => !visible)}
                    aria-label={showStripeSecret ? "Hide Stripe secret key" : "Show Stripe secret key"}
                    aria-pressed={showStripeSecret}
                  >
                    {showStripeSecret ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>
              <button className="admin-primary-button" type="submit" disabled={savingPayments}>
                <Check size={17} /> {savingPayments ? "Saving…" : "Save payment settings"}
              </button>
            </form>
          </section>

          <div className="admin-stats">
            <article className="admin-stat-card">
              <span className="admin-stat-icon icon-amber"><Package size={19} /></span>
              <span className="admin-stat-label">Total products</span>
              <strong>{products.length}</strong>
              <small>Across all categories</small>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-icon icon-green"><Boxes size={19} /></span>
              <span className="admin-stat-label">Orders placed</span>
              <strong>{orders.length}</strong>
              <small>Cash on Delivery and Stripe</small>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-icon icon-green"><Check size={19} /></span>
              <span className="admin-stat-label">Active products</span>
              <strong>{activeCount}</strong>
              <small>Visible on the storefront</small>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-icon icon-blue"><Boxes size={19} /></span>
              <span className="admin-stat-label">Units in stock</span>
              <strong>{stockCount.toLocaleString("en-IN")}</strong>
              <small>Across all products</small>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-icon icon-purple"><CircleDollarSign size={19} /></span>
              <span className="admin-stat-label">Stock value</span>
              <strong>{formatPrice(inventoryValue)}</strong>
              <small>Retail value of inventory</small>
            </article>
          </div>

          <section className="admin-orders-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Recent orders <span>{orders.length}</span></h2>
                <p>New customer orders appear here automatically.</p>
              </div>
            </div>
            {ordersLoading ? (
              <div className="admin-empty-state">Loading orders…</div>
            ) : orders.length === 0 ? (
              <div className="admin-empty-state">No orders have been placed yet.</div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table admin-orders-table">
                  <thead>
                    <tr><th>ORDER</th><th>CUSTOMER</th><th>ITEMS</th><th>TOTAL</th><th>PAYMENT</th><th>STATUS</th></tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td>
                          <strong>{order.id}</strong>
                          <small>{new Date(order.createdAt).toLocaleString("en-IN")}</small>
                        </td>
                        <td>
                          <strong>{order.customer?.name || "Customer"}</strong>
                          <small>{order.customer?.phone || ""}</small>
                        </td>
                        <td>
                          {(order.items || []).map((item) => (
                            <div key={`${order.id}-${item.productId}-${item.packageWeight}`}>
                              {item.name}{item.packageWeight ? ` · ${item.packageWeight}` : ""} × {item.quantity}
                            </div>
                          ))}
                        </td>
                        <td className="admin-price">{formatPrice(order.subtotal)}</td>
                        <td><span className="admin-category-tag">{order.paymentMethod === "cod" ? "Cash on Delivery" : "Stripe"}</span></td>
                        <td>
                          <select
                            className="admin-order-status-select"
                            value={order.status || "placed"}
                            onChange={(event) => updateOrderStatus(order.id, event.target.value)}
                            aria-label={`Update status for order ${order.id}`}
                          >
                            <option value="placed">Placed</option>
                            <option value="confirmed">Confirmed</option>
                            <option value="packed">Packed</option>
                            <option value="shipped">Shipped</option>
                            <option value="delivered">Delivered</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="admin-products-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>All products <span>{products.length}</span></h2>
                <p>Products listed here sync with your storefront.</p>
              </div>
              <div className="admin-filters">
                <label className="admin-search">
                  <Search size={17} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products" aria-label="Search products" />
                </label>
                <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter by category">
                  <option value="all">All categories</option>
                  {categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
                </select>
              </div>
            </div>

            {loading ? (
              <div className="admin-empty-state">Loading your products…</div>
            ) : filteredProducts.length === 0 ? (
              <div className="admin-empty-state">{products.length ? "No products match your filters." : "No products yet. Add your first product to get started."}</div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr><th>PRODUCT</th><th>CATEGORY</th><th>PRICE</th><th>STOCK</th><th>STATUS</th><th aria-label="Actions" /></tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((product) => (
                      <tr key={product.id}>
                        <td>
                          <div className="admin-product-name">
                            <span className="admin-product-thumb">
                              {product.image
                                ? <img src={product.image} alt="" loading="lazy" decoding="async" />
                                : <Package size={18} />}
                            </span>
                            <span><strong>{product.name}</strong><small>{product.description || "No description"}</small></span>
                          </div>
                        </td>
                        <td><span className="admin-category-tag">{categories.find((category) => category.value === product.category)?.label}</span></td>
                        <td className="admin-price">{formatPrice(product.price)}</td>
                        <td><span className={product.stock < 10 ? "admin-stock is-low" : "admin-stock"}>{product.stock} units</span></td>
                        <td><span className={`admin-product-status is-${product.status}`}>{product.status}</span></td>
                        <td>
                          <div className="admin-row-actions">
                            <button type="button" onClick={() => openForm(product)} aria-label={`Edit ${product.name}`}><Pencil size={16} /></button>
                            <button type="button" onClick={() => deleteProduct(product)} aria-label={`Delete ${product.name}`}><Trash2 size={16} /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </section>

      {formOpen ? (
        <div className="admin-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeForm();
        }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-form-title">
            <div className="admin-modal-heading">
              <div><p className="admin-eyebrow">{editingId ? "UPDATE YOUR CATALOGUE" : "GROW YOUR COLLECTION"}</p><h2 id="admin-form-title">{editingId ? "Edit product" : "Add a product"}</h2></div>
              <button type="button" className="admin-close-button" onClick={closeForm} aria-label="Close form"><X size={20} /></button>
            </div>
            <form onSubmit={saveProduct}>
              <label>Product name<input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Golden Jaggery Powder" /></label>
              <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
              <div className="admin-form-row">
                <label>Price (₹)<input required type="number" min="0.01" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="199" /></label>
                <label>Stock units<input required type="number" min="0" step="1" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} placeholder="24" /></label>
              </div>
              <section className="admin-packages" aria-labelledby="admin-packages-title">
                <div className="admin-packages-heading">
                  <div>
                    <h3 id="admin-packages-title">Package weights & prices</h3>
                    <p>Add exact prices for each package size. Leave empty to use the standard product price.</p>
                  </div>
                  <button type="button" className="admin-secondary-button" onClick={addPackage} disabled={form.packages.length >= 12}>Add package</button>
                </div>
                {form.packages.map((item, index) => (
                  <div className="admin-package-row" key={`package-${index}`}>
                    <label>
                      Weight
                      <input required maxLength={30} value={item.weight} onChange={(event) => updatePackage(index, "weight", event.target.value)} placeholder="e.g. 500 g" />
                    </label>
                    <label>
                      Price (₹)
                      <input required type="number" min="0.01" step="0.01" value={item.price} onChange={(event) => updatePackage(index, "price", event.target.value)} placeholder="e.g. 199" />
                    </label>
                    <button type="button" className="admin-remove-package" onClick={() => removePackage(index)} aria-label={`Remove package ${index + 1}`}><X size={16} /></button>
                  </div>
                ))}
              </section>
              <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="active">Active — visible in store</option><option value="draft">Draft — hidden from store</option></select></label>
              <label>Short description<textarea maxLength={400} rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Tell customers what makes this product special." /></label>
              <div className="admin-image-field">
                <label htmlFor="admin-product-image">Product image <span className="admin-optional">(optional · JPG, PNG, or WebP · max 10 MB; optimized automatically)</span></label>
                <input id="admin-product-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadProductImage} />
                {form.image && (
                  <div className="admin-image-preview">
                    <img src={form.image} alt="Product preview" />
                    <button type="button" className="admin-secondary-button" onClick={() => setForm((current) => ({ ...current, image: "" }))}>Remove image</button>
                  </div>
                )}
              </div>
              {error && <div className="admin-alert" role="alert"><AlertTriangle size={18} />{error}</div>}
              <div className="admin-form-actions">
                <button type="button" className="admin-secondary-button" onClick={closeForm}>Cancel</button>
                <button type="submit" className="admin-primary-button" disabled={saving}>{saving ? "Saving…" : <><Check size={17} /> {editingId ? "Save changes" : "Add product"}</>}</button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </main>
  );
}

export default AdminDashboard;
