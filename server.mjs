import { createServer } from "node:http";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  configureProductStore,
  createUserAccount,
  createProduct,
  createOrder,
  deleteProduct,
  findAuthSession,
  findProductById,
  findUserByEmail,
  findUserById,
  listProducts,
  listStorefrontProducts,
  listOrders,
  listCustomerOrders,
  updateOrderStatus,
  cancelCustomerOrder,
  getPaymentSettings,
  removeAuthSession,
  saveAuthSession,
  updateCustomerProfile,
  updateProduct,
  updatePaymentSettings,
} from "./lib/product-store.mjs";
import { hashPassword, verifyPassword } from "./lib/passwords.mjs";
import Stripe from "stripe";

const port = Number(process.env.API_PORT || 3001);
const categories = new Set(["powder", "block", "syrup"]);
const statuses = new Set(["active", "draft"]);
const bodyLimit = 4 * 1024 * 1024;
const productImageLimit = 2.5 * 1024 * 1024;

function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, { ...headers, "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

export function productWithImageUrl(product) {
  const { imageVersion, ...publicProduct } = product;
  if (typeof product.image !== "string" || !product.image.startsWith("data:image/")) {
    return publicProduct;
  }
  const version = imageVersion || "legacy";
  return {
    ...publicProduct,
    image: `/api/products/${encodeURIComponent(product.id)}/image?v=${version}`,
  };
}

function isProductImageReference(image, productId) {
  const prefix = `/api/products/${encodeURIComponent(productId)}/image?v=`;
  return typeof image === "string" &&
    image.startsWith(prefix) &&
    /^(?:legacy|[a-f0-9]{12})$/.test(image.slice(prefix.length));
}

function readCookie(request, name) {
  const sessionCookie = (request.headers.cookie || "")
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${name}=`));
  return sessionCookie?.split("=", 2)[1] || "";
}

async function getAuthSession(request, auth, role, cookieName) {
  const token = readCookie(request, cookieName);
  if (!token) return null;
  const session = await findAuthSession(token, auth.sessions);
  return session?.role === role ? session : null;
}

function publicAccount(account) {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    phone: account.phone || "",
  };
}

function isSecureRequest(request) {
  return request.socket.encrypted || request.headers["x-forwarded-proto"] === "https";
}

function sessionCookie(request, name, token, maxAge) {
  const secure = isSecureRequest(request) ? "; Secure" : "";
  return `${name}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

function validEmail(email) {
  return typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function validPassword(password) {
  return typeof password === "string" && password.length >= 8 && password.length <= 1024;
}

function issueAuthSession(request, account, auth, cookieName, maxAge) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + maxAge * 1000;
  return saveAuthSession(
    token,
    {
      userId: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
      expiresAt,
    },
    auth.sessions
  ).then(() => ({
    "Set-Cookie": sessionCookie(request, cookieName, token, maxAge),
  }));
}

async function effectivePaymentSettings() {
  const stored = await getPaymentSettings();
  return {
    codEnabled: stored.codEnabled !== false,
    stripeEnabled: Boolean(
      stored.stripeEnabled &&
      (stored.secretKey || process.env.STRIPE_SECRET_KEY)
    ),
    publishableKey: stored.publishableKey || process.env.STRIPE_PUBLISHABLE_KEY || "",
    secretKey: stored.secretKey || process.env.STRIPE_SECRET_KEY || "",
  };
}

async function calculateCheckoutItems(payloadItems) {
  if (!Array.isArray(payloadItems) || payloadItems.length === 0) {
    throw Object.assign(new Error("Your cart is empty."), { status: 400 });
  }
  const products = await listStorefrontProducts({ imageReferences: true });
  const productById = new Map(products.map((product) => [product.id, product]));
  let subtotal = 0;
  const items = payloadItems.map((item) => {
    if (!item || typeof item.id !== "string" || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      throw Object.assign(new Error("Your cart contains an invalid item."), { status: 400 });
    }
    const productId = item.id.includes("::") ? item.id.split("::", 1)[0] : item.id;
    const product = productById.get(productId);
    if (!product || product.status !== "active") {
      throw Object.assign(new Error("One or more cart items are no longer available."), { status: 409 });
    }
    let price = product.price;
    if (item.packageWeight) {
      const selectedPackage = (product.packages || []).find(
        (pkg) => pkg.weight === item.packageWeight
      );
      if (!selectedPackage) {
        throw Object.assign(new Error("A selected package is no longer available."), { status: 409 });
      }
      price = selectedPackage.price;
    }
    subtotal += price * item.quantity;
    return {
      productId: product.id,
      name: product.name,
      packageWeight: item.packageWeight || "",
      price,
      quantity: item.quantity,
    };
  });
  return { items, subtotal };
}

function validateCheckoutAddress(payload) {
  if (
    !payload ||
    typeof payload.name !== "string" ||
    !payload.name.trim() ||
    payload.name.trim().length > 100 ||
    !validEmail(payload.email) ||
    typeof payload.phone !== "string" ||
    payload.phone.trim().length < 7 ||
    payload.phone.trim().length > 40 ||
    typeof payload.address !== "string" ||
    !payload.address.trim() ||
    payload.address.trim().length > 300 ||
    typeof payload.city !== "string" ||
    !payload.city.trim() ||
    payload.city.trim().length > 100 ||
    (typeof payload.state === "string" && payload.state.trim().length > 100) ||
    typeof payload.pincode !== "string" ||
    !/^\d{6}$/.test(payload.pincode.trim())
  ) {
    throw Object.assign(new Error("Enter a valid name, email, phone, address, city and 6-digit pincode."), { status: 400 });
  }
  return {
    name: payload.name.trim(),
    email: payload.email.trim(),
    phone: payload.phone.trim(),
    address: payload.address.trim(),
    city: payload.city.trim(),
    state: typeof payload.state === "string" ? payload.state.trim() : "",
    pincode: payload.pincode.trim(),
  };
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > bodyLimit) {
        reject(Object.assign(new Error("Request body is too large."), { status: 413 }));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

export function validateProductImage(image) {
  if (image === undefined || image === "") return "";
  if (typeof image !== "string") {
    return "Product image must be a URL or a supported image upload.";
  }

  if (image.startsWith("data:")) {
    const upload = image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!upload) {
      return "Product image must be a JPG, PNG, or WebP upload.";
    }

    const imageBytes = Buffer.from(upload[2], "base64");
    if (
      imageBytes.length === 0 ||
      imageBytes.length > productImageLimit ||
      imageBytes.toString("base64") !== upload[2]
    ) {
      return "Product image must be 2.5 MB or smaller and contain valid image data.";
    }

    const isJpeg = upload[1] === "image/jpeg" &&
      imageBytes[0] === 0xff && imageBytes[1] === 0xd8 && imageBytes[2] === 0xff;
    const isPng = upload[1] === "image/png" &&
      imageBytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp = upload[1] === "image/webp" &&
      imageBytes.toString("ascii", 0, 4) === "RIFF" &&
      imageBytes.toString("ascii", 8, 12) === "WEBP";
    if (!isJpeg && !isPng && !isWebp) {
      return "Product image content does not match its file type.";
    }
    return "";
  }

  try {
    const imageUrl = new URL(image);
    if (!["http:", "https:"].includes(imageUrl.protocol)) {
      return "Product image must use an HTTP or HTTPS URL.";
    }
  } catch {
    if (!image.startsWith("/") || image.startsWith("//")) {
      return "Product image must be a valid HTTP or HTTPS URL.";
    }
  }
  return "";
}

function validateProduct(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "A product object is required.";
  }
  if (typeof value.name !== "string" || !value.name.trim() || value.name.trim().length > 100) {
    return "Product name must be between 1 and 100 characters.";
  }
  if (!categories.has(value.category)) {
    return "Choose a valid product category.";
  }
  if (typeof value.price !== "number" || !Number.isFinite(value.price) || value.price <= 0) {
    return "Price must be a positive number.";
  }
  if (!Number.isInteger(value.stock) || value.stock < 0) {
    return "Stock must be a non-negative whole number.";
  }
  if (value.status !== undefined && !statuses.has(value.status)) {
    return "Product status must be active or draft.";
  }
  if (value.description !== undefined && (typeof value.description !== "string" || value.description.length > 400)) {
    return "Description must be 400 characters or fewer.";
  }
  if (value.packages !== undefined) {
    if (!Array.isArray(value.packages) || value.packages.length > 12) {
      return "Packages must be a list with no more than 12 options.";
    }
    const weights = new Set();
    for (const item of value.packages) {
      if (
        !item ||
        typeof item.weight !== "string" ||
        !item.weight.trim() ||
        item.weight.trim().length > 30 ||
        typeof item.price !== "number" ||
        !Number.isFinite(item.price) ||
        item.price <= 0
      ) {
        return "Each package needs a weight and a positive price.";
      }
      const normalizedWeight = item.weight.trim().toLowerCase();
      if (weights.has(normalizedWeight)) {
        return "Package weights must be unique.";
      }
      weights.add(normalizedWeight);
    }
  }
  const imageError = validateProductImage(value.image);
  if (imageError) return imageError;
  return "";
}

async function handleRequest(request, response, auth) {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (url.pathname === "/api/auth/signup" && request.method === "POST") {
    const payload = await readRequestBody(request);
    if (
      !payload ||
      typeof payload.name !== "string" ||
      !payload.name.trim() ||
      payload.name.trim().length > 100 ||
      !validEmail(payload.email) ||
      !validPassword(payload.password)
    ) {
      sendJson(response, 400, { error: "Enter a name, valid email, and password with at least 8 characters." });
      return;
    }

    const email = payload.email.trim();
    const { salt, hash } = await hashPassword(payload.password);
    const account = {
      id: randomUUID(),
      name: payload.name.trim(),
      email,
      emailNormalized: email.toLowerCase(),
      phone: "",
      role: "customer",
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    try {
      await createUserAccount(account);
    } catch (error) {
      if (error.code === 11000) {
        sendJson(response, 409, { error: "An account already exists for that email." });
        return;
      }
      throw error;
    }

    const cookieHeaders = await issueAuthSession(
      request,
      account,
      auth,
      "gurcompany-user-session",
      30 * 24 * 60 * 60
    );
    sendJson(response, 201, { user: publicAccount(account) }, cookieHeaders);
    return;
  }

  if (url.pathname === "/api/auth/login" && request.method === "POST") {
    const payload = await readRequestBody(request);
    if (!payload || !validEmail(payload.email) || !validPassword(payload.password)) {
      sendJson(response, 400, { error: "Enter a valid email address and password." });
      return;
    }

    const account = await findUserByEmail(payload.email.trim().toLowerCase());
    if (
      !account ||
      account.role !== "customer" ||
      !await verifyPassword(payload.password, account.passwordSalt, account.passwordHash)
    ) {
      sendJson(response, 401, { error: "The email or password is incorrect." });
      return;
    }

    const cookieHeaders = await issueAuthSession(
      request,
      account,
      auth,
      "gurcompany-user-session",
      30 * 24 * 60 * 60
    );
    sendJson(response, 200, { user: publicAccount(account) }, cookieHeaders);
    return;
  }

  if (url.pathname === "/api/auth/session" && request.method === "GET") {
    const session = await getAuthSession(request, auth, "customer", "gurcompany-user-session");
    const account = session ? await findUserById(session.userId) : null;
    sendJson(response, 200, {
      authenticated: Boolean(account && account.role === "customer"),
      user: account?.role === "customer" ? publicAccount(account) : null,
    });
    return;
  }

  if (url.pathname === "/api/auth/logout" && request.method === "POST") {
    const token = readCookie(request, "gurcompany-user-session");
    await removeAuthSession(token, auth.sessions);
    sendJson(
      response,
      200,
      { authenticated: false },
      { "Set-Cookie": sessionCookie(request, "gurcompany-user-session", "", 0) }
    );
    return;
  }

  if (
    url.pathname === "/api/auth/profile" &&
    ["GET", "PUT"].includes(request.method)
  ) {
    const session = await getAuthSession(request, auth, "customer", "gurcompany-user-session");
    if (!session) {
      sendJson(response, 401, { error: "Sign in to view your account." });
      return;
    }

    if (request.method === "GET") {
      const account = await findUserById(session.userId);
      if (!account || account.role !== "customer") {
        sendJson(response, 404, { error: "Customer account not found." });
        return;
      }
      sendJson(response, 200, { profile: publicAccount(account) });
      return;
    }

    const payload = await readRequestBody(request);
    if (
      !payload ||
      typeof payload.name !== "string" ||
      !payload.name.trim() ||
      payload.name.trim().length > 100 ||
      !validEmail(payload.email) ||
      typeof payload.phone !== "string" ||
      payload.phone.length > 40
    ) {
      sendJson(response, 400, { error: "Enter a valid name, email, and phone number." });
      return;
    }

    const email = payload.email.trim();
    let account;
    try {
      account = await updateCustomerProfile(session.userId, {
        name: payload.name.trim(),
        email,
        emailNormalized: email.toLowerCase(),
        phone: payload.phone.trim(),
      });
    } catch (error) {
      if (error.code === 11000) {
        sendJson(response, 409, { error: "An account already exists for that email." });
        return;
      }
      throw error;
    }
    if (!account) {
      sendJson(response, 404, { error: "Customer account not found." });
      return;
    }
    sendJson(response, 200, { profile: publicAccount(account) });
    return;
  }

  if (url.pathname === "/api/auth/orders" && request.method === "GET") {
    const session = await getAuthSession(request, auth, "customer", "gurcompany-user-session");
    if (!session) {
      sendJson(response, 401, { error: "Sign in to view your orders." });
      return;
    }
    const account = await findUserById(session.userId);
    if (!account || account.role !== "customer") {
      sendJson(response, 404, { error: "Customer account not found." });
      return;
    }
    sendJson(response, 200, await listCustomerOrders(account.id, account.email));
    return;
  }

  const customerOrderCancelMatch = url.pathname.match(/^\/api\/auth\/orders\/([^/]+)\/cancel$/);
  if (customerOrderCancelMatch && request.method === "POST") {
    const session = await getAuthSession(request, auth, "customer", "gurcompany-user-session");
    if (!session) {
      sendJson(response, 401, { error: "Sign in to cancel an order." });
      return;
    }
    let orderId;
    try {
      orderId = decodeURIComponent(customerOrderCancelMatch[1]);
    } catch {
      sendJson(response, 400, { error: "Invalid order ID." });
      return;
    }
    const account = await findUserById(session.userId);
    if (!account || account.role !== "customer") {
      sendJson(response, 404, { error: "Customer account not found." });
      return;
    }
    const result = await cancelCustomerOrder(orderId, account.id, account.email);
    if (!result) {
      sendJson(response, 404, { error: "Order not found." });
      return;
    }
    if (result.conflict) {
      sendJson(response, 409, { error: "This order can no longer be cancelled." });
      return;
    }
    sendJson(response, 200, result.order);
    return;
  }

  if (url.pathname === "/api/admin/session" && request.method === "GET") {
    const session = await getAuthSession(request, auth, "admin", "gurcompany-admin-session");
    sendJson(response, 200, { authenticated: Boolean(session), email: session?.email || null });
    return;
  }

  if (url.pathname === "/api/admin/login" && request.method === "POST") {
    const payload = await readRequestBody(request);
    if (
      !payload ||
      !validEmail(payload.email) ||
      typeof payload.password !== "string" ||
      payload.password.length > 1024
    ) {
      sendJson(response, 400, { error: "Enter a valid email address and password." });
      return;
    }

    const account = await findUserByEmail(payload.email.trim().toLowerCase());
    if (
      !account ||
      account.role !== "admin" ||
      !await verifyPassword(payload.password, account.passwordSalt, account.passwordHash)
    ) {
      sendJson(response, 401, { error: "The email or password is incorrect." });
      return;
    }

    const cookieHeaders = await issueAuthSession(
      request,
      account,
      auth,
      "gurcompany-admin-session",
      8 * 60 * 60
    );
    sendJson(
      response,
      200,
      { authenticated: true, email: account.email },
      cookieHeaders
    );
    return;
  }

  if (url.pathname === "/api/admin/logout" && request.method === "POST") {
    const token = readCookie(request, "gurcompany-admin-session");
    await removeAuthSession(token, auth.sessions);
    sendJson(
      response,
      200,
      { authenticated: false },
      { "Set-Cookie": sessionCookie(request, "gurcompany-admin-session", "", 0) }
    );
    return;
  }

  if (url.pathname === "/api/admin/payment-settings" && request.method === "GET") {
    if (!await getAuthSession(request, auth, "admin", "gurcompany-admin-session")) {
      sendJson(response, 401, { error: "Sign in as a super admin to manage payments." });
      return;
    }
    const settings = await getPaymentSettings();
    sendJson(response, 200, {
      codEnabled: settings.codEnabled !== false,
      stripeEnabled: Boolean(settings.stripeEnabled),
      publishableKey: settings.publishableKey || "",
      hasSecretKey: Boolean(settings.secretKey || process.env.STRIPE_SECRET_KEY),
    });
    return;
  }

  if (url.pathname === "/api/admin/payment-settings" && request.method === "PUT") {
    if (!await getAuthSession(request, auth, "admin", "gurcompany-admin-session")) {
      sendJson(response, 401, { error: "Sign in as a super admin to manage payments." });
      return;
    }
    const payload = await readRequestBody(request);
    if (!payload || typeof payload.codEnabled !== "boolean" || typeof payload.stripeEnabled !== "boolean") {
      sendJson(response, 400, { error: "Choose valid payment settings." });
      return;
    }
    const publishableKey = typeof payload.publishableKey === "string" ? payload.publishableKey.trim() : "";
    const secretKey = typeof payload.secretKey === "string" ? payload.secretKey.trim() : "";
    const changes = {
      codEnabled: payload.codEnabled,
      stripeEnabled: payload.stripeEnabled,
      publishableKey,
    };
    if (secretKey) changes.secretKey = secretKey;
    const settings = await updatePaymentSettings(changes);
    sendJson(response, 200, {
      codEnabled: settings.codEnabled !== false,
      stripeEnabled: Boolean(settings.stripeEnabled),
      publishableKey: settings.publishableKey || "",
      hasSecretKey: Boolean(settings.secretKey || process.env.STRIPE_SECRET_KEY),
    });
    return;
  }

  if (url.pathname === "/api/checkout/config" && request.method === "GET") {
    const settings = await effectivePaymentSettings();
    sendJson(response, 200, {
      codEnabled: settings.codEnabled,
      stripeEnabled: settings.stripeEnabled,
    });
    return;
  }

  if (url.pathname === "/api/checkout/order" && request.method === "POST") {
    const payload = await readRequestBody(request);
    if (!payload || payload.paymentMethod !== "cod") {
      sendJson(response, 400, { error: "Choose Cash on Delivery." });
      return;
    }
    const settings = await effectivePaymentSettings();
    if (!settings.codEnabled) {
      sendJson(response, 409, { error: "Cash on Delivery is not available." });
      return;
    }
    const address = validateCheckoutAddress(payload);
    const checkout = await calculateCheckoutItems(payload.items);
    const customerSession = await getAuthSession(request, auth, "customer", "gurcompany-user-session");
    const customer = customerSession ? await findUserById(customerSession.userId) : null;
    const order = {
      id: `GUR-${randomUUID().slice(0, 8).toUpperCase()}`,
      userId: customer?.role === "customer" ? customer.id : null,
      customer: address,
      items: checkout.items,
      subtotal: checkout.subtotal,
      paymentMethod: "cod",
      paymentStatus: "pending",
      status: "placed",
      createdAt: new Date(),
      updatedAt: new Date(),
      tracking: [{ status: "placed", at: new Date() }],
    };
    await createOrder(order);
    sendJson(response, 201, { orderId: order.id, status: order.status });
    return;
  }

  if (url.pathname === "/api/checkout/stripe-session" && request.method === "POST") {
    const payload = await readRequestBody(request);
    if (!payload || payload.paymentMethod !== "stripe") {
      sendJson(response, 400, { error: "Choose Stripe payment." });
      return;
    }
    const settings = await effectivePaymentSettings();
    if (!settings.stripeEnabled || !settings.secretKey) {
      sendJson(response, 409, { error: "Stripe is not configured." });
      return;
    }
    const address = validateCheckoutAddress(payload);
    const checkout = await calculateCheckoutItems(payload.items);
    const customerSession = await getAuthSession(request, auth, "customer", "gurcompany-user-session");
    const customer = customerSession ? await findUserById(customerSession.userId) : null;
    const origin = isSecureRequest(request) ? "https" : "http";
    const host = request.headers["x-forwarded-host"] || request.headers.host;
    const successUrl = `${origin}://${host}/checkout/success?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${origin}://${host}/checkout`;
    const stripe = new Stripe(settings.secretKey);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: address.email,
      line_items: checkout.items.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: "inr",
          unit_amount: Math.round(item.price * 100),
          product_data: {
            name: item.packageWeight ? `${item.name} — ${item.packageWeight}` : item.name,
            metadata: {
              product_id: item.productId,
              package_weight: item.packageWeight,
            },
          },
        },
      })),
      shipping_address_collection: { allowed_countries: ["IN"] },
      metadata: {
        user_id: customer?.role === "customer" ? customer.id : "",
        customer_name: address.name,
        customer_phone: address.phone,
        customer_address: address.address,
        customer_city: address.city,
        customer_pincode: address.pincode,
      },
      success_url: successUrl,
      cancel_url: cancelUrl,
    });
    sendJson(response, 200, { url: session.url });
    return;
  }

  const stripeVerifyMatch = url.pathname.match(/^\/api\/checkout\/stripe-session\/([^/]+)$/);
  if (stripeVerifyMatch && request.method === "GET") {
    const settings = await effectivePaymentSettings();
    if (!settings.secretKey) {
      sendJson(response, 409, { error: "Stripe is not configured." });
      return;
    }
    let sessionId;
    try {
      sessionId = decodeURIComponent(stripeVerifyMatch[1]);
    } catch {
      sendJson(response, 400, { error: "Invalid Stripe session." });
      return;
    }
    const stripe = new Stripe(settings.secretKey);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== "paid") {
      sendJson(response, 409, { error: "Payment is not complete." });
      return;
    }
    const existingId = `GUR-STRIPE-${sessionId.slice(-8).toUpperCase()}`;
    const metadata = session.metadata || {};
    const stripeLineItems = await stripe.checkout.sessions.listLineItems(sessionId, {
      limit: 100,
      expand: ["data.price.product"],
    });
    const items = stripeLineItems.data.map((lineItem) => {
      const product = typeof lineItem.price?.product === "object"
        ? lineItem.price.product
        : null;
      const quantity = lineItem.quantity || 1;
      const amountPerItem = lineItem.price?.unit_amount ??
        (lineItem.amount_subtotal ? lineItem.amount_subtotal / quantity : 0);
      return {
        productId: product?.metadata?.product_id || product?.id || lineItem.id,
        name: product?.name || lineItem.description || "Product",
        packageWeight: product?.metadata?.package_weight || "",
        price: amountPerItem / 100,
        quantity,
      };
    });
    if (items.length === 0) {
      sendJson(response, 409, {
        error: "Payment was received, but the order items could not be verified. Please contact the store with your Stripe receipt.",
      });
      return;
    }
    const amount = session.amount_total ? session.amount_total / 100 : 0;
    await createOrder({
      id: existingId,
      userId: metadata.user_id || null,
      customer: {
        name: metadata.customer_name || "",
        email: session.customer_details?.email || session.customer_email || "",
        phone: metadata.customer_phone || "",
        address: metadata.customer_address || "",
        city: metadata.customer_city || "",
        pincode: metadata.customer_pincode || "",
        state: "",
      },
      items,
      subtotal: amount,
      paymentMethod: "stripe",
      paymentStatus: "paid",
      status: "placed",
      createdAt: new Date(),
      updatedAt: new Date(),
      tracking: [{ status: "placed", at: new Date() }],
      stripeSessionId: sessionId,
    });
    sendJson(response, 200, { orderId: existingId, status: "placed" });
    return;
  }

  if (url.pathname === "/api/admin/products" && request.method === "GET") {
    if (!await getAuthSession(request, auth, "admin", "gurcompany-admin-session")) {
      sendJson(response, 401, { error: "Sign in as a super admin to access the dashboard." });
      return;
    }
    sendJson(response, 200, (await listProducts({ imageReferences: true })).map(productWithImageUrl));
    return;
  }

  if (url.pathname === "/api/admin/orders" && request.method === "GET") {
    if (!await getAuthSession(request, auth, "admin", "gurcompany-admin-session")) {
      sendJson(response, 401, { error: "Sign in as a super admin to access the dashboard." });
      return;
    }
    sendJson(response, 200, await listOrders());
    return;
  }

  const adminOrderStatusMatch = url.pathname.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
  if (adminOrderStatusMatch && request.method === "PUT") {
    if (!await getAuthSession(request, auth, "admin", "gurcompany-admin-session")) {
      sendJson(response, 401, { error: "Sign in as a super admin to update orders." });
      return;
    }
    let orderId;
    try {
      orderId = decodeURIComponent(adminOrderStatusMatch[1]);
    } catch {
      sendJson(response, 400, { error: "Invalid order ID." });
      return;
    }
    const payload = await readRequestBody(request);
    const allowedStatuses = new Set(["placed", "confirmed", "packed", "shipped", "delivered", "cancelled"]);
    if (!payload || !allowedStatuses.has(payload.status)) {
      sendJson(response, 400, { error: "Choose a valid order status." });
      return;
    }
    const order = await updateOrderStatus(orderId, payload.status);
    if (!order) {
      sendJson(response, 404, { error: "Order not found." });
      return;
    }
    sendJson(response, 200, order);
    return;
  }

  if (!url.pathname.startsWith("/api/products")) {
    sendJson(response, 404, { error: "API route not found." });
    return;
  }

  const productImageMatch = url.pathname.match(/^\/api\/products\/([^/]+)\/image$/);
  if (productImageMatch && request.method === "GET") {
    let productId;
    try {
      productId = decodeURIComponent(productImageMatch[1]);
    } catch {
      sendJson(response, 400, { error: "Product ID is invalid." });
      return;
    }

    const product = await findProductById(productId);
    const adminSession = product?.status !== "active" &&
      await getAuthSession(request, auth, "admin", "gurcompany-admin-session");
    const imageMatch = product?.image?.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
    const imageVersion = product?.imageVersion || "legacy";
    if (
      !product ||
      (product.status !== "active" && !adminSession) ||
      !imageMatch ||
      url.searchParams.get("v") !== imageVersion
    ) {
      sendJson(response, 404, { error: "Product image not found." });
      return;
    }

    response.writeHead(200, {
      "Content-Type": imageMatch[1],
      "Cache-Control": product.status === "active"
        ? "public, max-age=31536000, immutable"
        : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(Buffer.from(imageMatch[2], "base64"));
    return;
  }

  if (url.pathname === "/api/products" && request.method === "GET") {
    sendJson(response, 200, (await listStorefrontProducts({ imageReferences: true })).map(productWithImageUrl));
    return;
  }

  if (
    url.pathname.startsWith("/api/products") &&
    ["POST", "PUT", "DELETE"].includes(request.method) &&
    !await getAuthSession(request, auth, "admin", "gurcompany-admin-session")
  ) {
    sendJson(response, 401, { error: "Sign in as a super admin to manage products." });
    return;
  }

  if (url.pathname === "/api/products" && request.method === "POST") {
    const payload = await readRequestBody(request);
    const validationError = validateProduct(payload);
    if (validationError) {
      sendJson(response, 400, { error: validationError });
      return;
    }
    const product = {
      id: randomUUID(),
      name: payload.name.trim(),
      category: payload.category,
      price: payload.price,
      stock: payload.stock,
      status: payload.status || "active",
      description: (payload.description || "").trim(),
      image: (payload.image || "").trim(),
      imageVersion: payload.image?.startsWith("data:image/")
        ? createHash("sha256").update(payload.image).digest("hex").slice(0, 12)
        : "",
      packages: payload.packages || [],
    };
    sendJson(response, 201, productWithImageUrl(await createProduct(product)));
    return;
  }

  const productMatch = url.pathname.match(/^\/api\/products\/([^/]+)$/);
  if (!productMatch) {
    sendJson(response, 404, { error: "API route not found." });
    return;
  }

  let productId;
  try {
    productId = decodeURIComponent(productMatch[1]);
  } catch {
    sendJson(response, 400, { error: "Product ID is invalid." });
    return;
  }

  if (request.method === "PUT") {
    const payload = await readRequestBody(request);
    const validationError = validateProduct(payload);
    if (validationError) {
      sendJson(response, 400, { error: validationError });
      return;
    }
    const changes = {
      name: payload.name.trim(),
      category: payload.category,
      price: payload.price,
      stock: payload.stock,
      status: payload.status || "active",
      description: (payload.description || "").trim(),
    };
    if (!isProductImageReference(payload.image, productId)) {
      changes.image = (payload.image || "").trim();
      changes.imageVersion = changes.image.startsWith("data:image/")
        ? createHash("sha256").update(changes.image).digest("hex").slice(0, 12)
        : "";
    }
    if (payload.packages !== undefined) {
      changes.packages = payload.packages;
    }
    const updatedProduct = await updateProduct(productId, changes);
    if (!updatedProduct) {
      sendJson(response, 404, { error: "Product not found." });
      return;
    }
    sendJson(response, 200, productWithImageUrl(updatedProduct));
    return;
  }

  if (request.method === "DELETE") {
    if (!await deleteProduct(productId)) {
      sendJson(response, 404, { error: "Product not found." });
      return;
    }
    sendJson(response, 200, { success: true });
    return;
  }

  sendJson(response, 405, { error: "Method not allowed." });
}

function handleApiError(error, response) {
  console.error("Product API request failed:", error);
  if (!response.headersSent) {
    if (typeof error.type === "string" && error.type.startsWith("Stripe")) {
      let message = "Stripe could not complete the checkout. Check the Stripe dashboard and try again.";
      if (error.type === "StripeAuthenticationError") {
        message = "Stripe rejected the configured secret key. Check the key in admin payment settings.";
      } else if (error.type === "StripeInvalidRequestError" || error.type === "StripePermissionError") {
        message = `Stripe rejected the checkout request: ${error.message}`;
      } else if (error.type === "StripeConnectionError") {
        message = "The store could not connect to Stripe. Please try again shortly.";
      } else if (error.type === "StripeRateLimitError") {
        message = "Stripe is receiving too many requests. Please try again shortly.";
      }
      sendJson(response, 502, { error: message });
      return;
    }
    if (
      error.name === "MongoServerSelectionError" ||
      error.name === "MongoNetworkError"
    ) {
      sendJson(response, 503, {
        error: "Account service is temporarily unavailable. Check MongoDB Atlas network access and connection settings.",
      });
      return;
    }
    if (error.message?.includes("MONGODB_URI must be configured")) {
      sendJson(response, 503, {
        error: "Database storage is not configured. Set MONGODB_URI before using accounts.",
      });
      return;
    }
    sendJson(response, error.status || 500, { error: error.status ? error.message : "The product request could not be completed." });
  } else {   
    response.destroy();
  }
}

export function createProductApiMiddleware({
  mongodbUri = process.env.MONGODB_URI,
  mongodbDatabase = process.env.MONGODB_DATABASE,
} = {}) {
  configureProductStore({ uri: mongodbUri, database: mongodbDatabase });
  const auth = { sessions: new Map() };

  return (request, response, next) => {
    if (!request.url?.startsWith("/api/")) {
      next();
      return;
    }

    handleRequest(request, response, auth).catch((error) => handleApiError(error, response));
  };
}

export function createProductServer() {
  return createServer(createProductApiMiddleware());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createProductServer().listen(port, "127.0.0.1", () => {
    console.log(`Product API running at http://127.0.0.1:${port}`);
  });
}
