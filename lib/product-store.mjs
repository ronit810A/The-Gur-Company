import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { MongoClient } from "mongodb";

const dataPath = fileURLToPath(new URL("../data/products.json", import.meta.url));
let mongoClientPromise;
let jsonMutationQueue = Promise.resolve();
const collectionCaches = {
  products: { promise: null },
  users: { promise: null },
  authSessions: { promise: null },
  orders: { promise: null },
  paymentSettings: { promise: null },
};
const storeConfig = {
  uri: process.env.MONGODB_URI?.trim() || "",
  database: process.env.MONGODB_DATABASE?.trim() || "gurcompany",
};
const memoryPaymentSettings = { codEnabled: true, stripeEnabled: false, publishableKey: "", secretKey: "" };
const memoryOrders = new Map();

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function configureProductStore({ uri, database } = {}) {
  if (uri !== undefined) storeConfig.uri = uri.trim();
  if (database !== undefined) storeConfig.database = database.trim() || "gurcompany";
}

function isMongoConfigured() {
  if (storeConfig.uri) {
    return true;
  }
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new Error("MONGODB_URI must be configured for production.");
  }
  return false;
}

function getMongoClient() {
  if (!mongoClientPromise) {
    const client = new MongoClient(storeConfig.uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    });
    mongoClientPromise = client.connect().catch((error) => {
      mongoClientPromise = null;
      throw error;
    });
  }
  return mongoClientPromise;
}

async function getCollection(name) {
  if (!storeConfig.uri) {
    throw new Error("MONGODB_URI must be configured to use persistent account storage.");
  }
  const cache = collectionCaches[name];
  if (!cache.promise) {
    cache.promise = getMongoClient()
      .then(async (client) => {
        const collection = client
          .db(storeConfig.database)
          .collection(name);
        if (name === "products") {
          await collection.createIndex({ id: 1 }, { unique: true });
        } else if (name === "users") {
          await collection.createIndex({ emailNormalized: 1 }, { unique: true });
          await collection.createIndex({ id: 1 }, { unique: true });
        } else if (name === "orders") {
          await collection.createIndex({ id: 1 }, { unique: true });
          await collection.createIndex({ createdAt: -1 });
        } else {
          if (name === "authSessions") {
            await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
          }
        }
        return collection;
      })
      .catch((error) => {
        cache.promise = null;
        throw error;
      });
  }
  return cache.promise;
}

async function readJsonProducts() {
  const contents = await readFile(dataPath, "utf8");
  const products = JSON.parse(contents);
  if (!Array.isArray(products)) {
    throw new Error("The product data file must contain an array.");
  }
  return products;
}

function mutateJsonProducts(mutation) {
  const result = jsonMutationQueue.catch(() => {}).then(async () => {
    const products = await readJsonProducts();
    const outcome = mutation(products);
    if (outcome.save) {
      const temporaryPath = path.join(path.dirname(dataPath), `products-${randomUUID()}.tmp`);
      await writeFile(temporaryPath, `${JSON.stringify(outcome.products, null, 2)}\n`, "utf8");
      await rename(temporaryPath, dataPath);
    }
    return outcome.value;
  });
  jsonMutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

export async function listProducts({ imageReferences = false } = {}) {
  if (!storeConfig.uri) {
    return readJsonProducts();
  }
  if (!isMongoConfigured()) {
    return readJsonProducts();
  }
  try {
    const collection = await getCollection("products");
    const products = imageReferences
      ? await collection.aggregate([
        { $sort: { _id: 1 } },
        {
          $set: {
            image: {
              $cond: [
                {
                  $regexMatch: {
                    input: { $ifNull: ["$image", ""] },
                    regex: "^data:image/",
                  },
                },
                {
                  $concat: [
                    "/api/products/",
                    "$id",
                    "/image?v=",
                    { $ifNull: ["$imageVersion", "legacy"] },
                  ],
                },
                { $ifNull: ["$image", ""] },
              ],
            },
          },
        },
        { $project: { _id: 0, imageVersion: 0 } },
      ]).toArray()
      : await collection.find({}, { projection: { _id: 0 } }).sort({ _id: 1 }).toArray();
    if (products.length > 0) return products;
    console.warn("MongoDB products collection is empty; serving the bundled seed catalogue.");
    return readJsonProducts();
  } catch (error) {
    if (
      error.name === "MongoServerSelectionError" ||
      error.name === "MongoNetworkError" ||
      error.code === "ECONNREFUSED" ||
      error.code === "ETIMEDOUT"
    ) {
      console.error("MongoDB is unavailable; serving products from data/products.json:", error.message);
      return readJsonProducts();
    }
    throw error;
  }
}

export async function findProductById(productId) {
  if (!storeConfig.uri) {
    return (await readJsonProducts()).find((product) => product.id === productId) || null;
  }
  try {
    const collection = await getCollection("products");
    return await collection.findOne({ id: productId }, { projection: { _id: 0 } });
  } catch (error) {
    if (
      error.name === "MongoServerSelectionError" ||
      error.name === "MongoNetworkError" ||
      error.code === "ECONNREFUSED" ||
      error.code === "ETIMEDOUT"
    ) {
      console.error("MongoDB is unavailable; serving products from data/products.json:", error.message);
      return (await readJsonProducts()).find((product) => product.id === productId) || null;
    }
    throw error;
  }
}

export function selectStorefrontProducts(products, fallbackProducts) {
  const activeProducts = products.filter((product) => product.status === "active");
  return activeProducts.length > 0
    ? activeProducts
    : fallbackProducts.filter((product) => product.status === "active");
}

export async function listStorefrontProducts(options) {
  const products = await listProducts(options);
  const activeProducts = selectStorefrontProducts(products, []);
  if (activeProducts.length > 0) return activeProducts;
  console.warn("No active MongoDB products; serving the bundled active catalogue.");
  return selectStorefrontProducts(products, await readJsonProducts());
}

export async function createProduct(product) {
  if (!isMongoConfigured()) {
    return mutateJsonProducts((products) => ({
      products: [...products, product],
      save: true,
      value: product,
    }));
  }
  const collection = await getCollection("products");
  await collection.insertOne(product);
  return product;
}

export async function updateProduct(productId, changes) {
  if (!isMongoConfigured()) {
    return mutateJsonProducts((products) => {
      const index = products.findIndex((product) => product.id === productId);
      if (index === -1) return { products, save: false, value: null };
      const product = { ...products[index], ...changes };
      const updatedProducts = products.slice();
      updatedProducts[index] = product;
      return { products: updatedProducts, save: true, value: product };
    });
  }
  const collection = await getCollection("products");
  const result = await collection.updateOne({ id: productId }, { $set: changes });
  if (result.matchedCount === 0) {
    return null;
  }
  return collection.findOne({ id: productId }, { projection: { _id: 0 } });
}

export async function deleteProduct(productId) {
  if (!isMongoConfigured()) {
    return mutateJsonProducts((products) => {
      const remaining = products.filter((product) => product.id !== productId);
      return {
        products: remaining,
        save: remaining.length !== products.length,
        value: remaining.length !== products.length,
      };
    });
  }
  const collection = await getCollection("products");
  const result = await collection.deleteOne({ id: productId });
  return result.deletedCount > 0;
}

export async function findAuthSession(token, memorySessions) {
  if (!isMongoConfigured()) {
    const session = memorySessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      memorySessions.delete(token);
      return null;
    }
    return session;
  }
  const collection = await getCollection("authSessions");
  const session = await collection.findOne({
    _id: hashSessionToken(token),
    expiresAt: { $gt: new Date() },
  });
  return session
    ? {
      userId: session.userId,
      name: session.name,
      email: session.email,
      role: session.role,
      expiresAt: session.expiresAt.getTime(),
    }
    : null;
}

export async function saveAuthSession(token, session, memorySessions) {
  if (!isMongoConfigured()) {
    memorySessions.set(token, session);
    return;
  }
  const collection = await getCollection("authSessions");
  await collection.insertOne({
    _id: hashSessionToken(token),
    userId: session.userId,
    name: session.name,
    email: session.email,
    role: session.role,
    expiresAt: new Date(session.expiresAt),
  });
}

export async function removeAuthSession(token, memorySessions) {
  if (!token) return;
  if (!isMongoConfigured()) {
    memorySessions.delete(token);
    return;
  }
  const collection = await getCollection("authSessions");
  await collection.deleteOne({ _id: hashSessionToken(token) });
}

export async function findUserByEmail(emailNormalized) {
  const collection = await getCollection("users");
  return collection.findOne({ emailNormalized });
}

export async function findUserById(id) {
  const collection = await getCollection("users");
  return collection.findOne({ id });
}

export async function createUserAccount(account) {
  const collection = await getCollection("users");
  await collection.insertOne(account);
  return account;
}

export async function updateCustomerProfile(id, changes) {
  const collection = await getCollection("users");
  const result = await collection.updateOne(
    { id, role: "customer" },
    { $set: { ...changes, updatedAt: new Date() } }
  );
  if (result.matchedCount === 0) return null;
  return collection.findOne({ id, role: "customer" });
}

export async function seedAdminAccount(account, resetExisting = false) {
  const collection = await getCollection("users");
  const existing = await collection.findOne({ emailNormalized: account.emailNormalized });
  if (existing && existing.role !== "admin") {
    throw new Error("That email already belongs to a customer account.");
  }
  if (existing && !resetExisting) {
    return "exists";
  }
  if (existing) {
    await collection.updateOne(
      { id: existing.id, role: "admin" },
      {
        $set: {
          name: account.name,
          email: account.email,
          passwordSalt: account.passwordSalt,
          passwordHash: account.passwordHash,
          updatedAt: new Date(),
        },
      }
    );
    return "updated";
  }
  await collection.insertOne(account);
  return "created";
}

export async function seedMissingProducts(products) {
  if (!storeConfig.uri) {
    throw new Error("Set MONGODB_URI before seeding the product database.");
  }
  if (!Array.isArray(products) || products.some((product) => !product?.id)) {
    throw new Error("The seed file must contain products with IDs.");
  }
  if (products.length === 0) return 0;
  const collection = await getCollection("products");
  const result = await collection.bulkWrite(
    products.map((product) => ({
      updateOne: {
        filter: { id: product.id },
        update: { $setOnInsert: product },
        upsert: true,
      },
    })),
    { ordered: true }
  );
  return result.upsertedCount;
}

export async function getPaymentSettings() {
  if (!isMongoConfigured()) {
    return { ...memoryPaymentSettings };
  }
  const collection = await getCollection("paymentSettings");
  const settings = await collection.findOne({ id: "store-payments" });
  if (!settings) return { ...memoryPaymentSettings };
  return {
    codEnabled: settings.codEnabled !== false,
    stripeEnabled: Boolean(settings.stripeEnabled),
    publishableKey: settings.publishableKey || "",
    secretKey: settings.secretKey || "",
  };
}

export async function updatePaymentSettings(changes) {
  if (!isMongoConfigured()) {
    Object.assign(memoryPaymentSettings, changes);
    return { ...memoryPaymentSettings };
  }
  const collection = await getCollection("paymentSettings");
  await collection.updateOne(
    { id: "store-payments" },
    { $set: { id: "store-payments", ...changes, updatedAt: new Date() } },
    { upsert: true }
  );
  return getPaymentSettings();
}

export async function createOrder(order) {
  if (!isMongoConfigured()) {
    if (!memoryOrders.has(order.id)) memoryOrders.set(order.id, order);
    return memoryOrders.get(order.id);
  }
  const collection = await getCollection("orders");
  await collection.updateOne(
    { id: order.id },
    { $setOnInsert: order },
    { upsert: true }
  );
  return collection.findOne({ id: order.id }, { projection: { _id: 0 } });
}

export async function listOrders() {
  if (!isMongoConfigured()) {
    return Array.from(memoryOrders.values()).sort(
      (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
    );
  }
  const collection = await getCollection("orders");
  return collection.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
}

export async function updateOrderStatus(orderId, status) {
  const now = new Date();
  if (!isMongoConfigured()) {
    const order = memoryOrders.get(orderId);
    if (!order) return null;
    const tracking = Array.isArray(order.tracking) ? order.tracking : [];
    const updated = {
      ...order,
      status,
      updatedAt: now,
      tracking: [...tracking, { status, at: now }],
    };
    memoryOrders.set(orderId, updated);
    return updated;
  }
  const collection = await getCollection("orders");
  const result = await collection.updateOne(
    { id: orderId },
    {
      $set: { status, updatedAt: now },
      $push: { tracking: { status, at: now } },
    }
  );
  if (result.matchedCount === 0) return null;
  return collection.findOne({ id: orderId }, { projection: { _id: 0 } });
}

export async function listCustomerOrders(userId, email) {
  if (!isMongoConfigured()) {
    return Array.from(memoryOrders.values())
      .filter((order) =>
        order.userId === userId ||
        (email && order.customer?.email?.toLowerCase() === email.toLowerCase())
      )
      .sort(
        (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
      );
  }
  const collection = await getCollection("orders");
  const normalizedEmail = email?.trim().toLowerCase();
  const filters = [{ userId }];
  if (normalizedEmail) filters.push({ "customer.email": { $regex: `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
  return collection.find(
    { $or: filters },
    { projection: { _id: 0 } }
  ).sort({ createdAt: -1 }).toArray();
}

export async function cancelCustomerOrder(orderId, userId, email) {
  const cancellableStatuses = ["placed", "confirmed", "packed"];
  const normalizedEmail = email?.trim().toLowerCase();
  const belongsToCustomer = (order) =>
    order.userId === userId ||
    (normalizedEmail && order.customer?.email?.toLowerCase() === normalizedEmail);

  if (!isMongoConfigured()) {
    const order = memoryOrders.get(orderId);
    if (!order || !belongsToCustomer(order)) return null;
    if (!cancellableStatuses.includes(order.status)) return { conflict: true };
    const now = new Date();
    const updated = {
      ...order,
      status: "cancelled",
      updatedAt: now,
      tracking: [...(order.tracking || []), { status: "cancelled", at: now }],
    };
    memoryOrders.set(orderId, updated);
    return { order: updated };
  }

  const collection = await getCollection("orders");
  const ownerFilter = {
    id: orderId,
    $or: [{ userId }, ...(normalizedEmail ? [{ "customer.email": { $regex: `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }] : [])],
  };
  const existingOrder = await collection.findOne(ownerFilter);
  if (!existingOrder) return null;
  if (!cancellableStatuses.includes(existingOrder.status)) return { conflict: true };

  const now = new Date();
  const result = await collection.updateOne(
    { ...ownerFilter, status: { $in: cancellableStatuses } },
    {
      $set: { status: "cancelled", updatedAt: now },
      $push: { tracking: { status: "cancelled", at: now } },
    }
  );
  if (result.matchedCount === 0) return { conflict: true };
  return {
    order: await collection.findOne({ id: orderId }, { projection: { _id: 0 } }),
  };
}

export async function closeProductStore() {
  const clientPromise = mongoClientPromise;
  mongoClientPromise = null;
  for (const cache of Object.values(collectionCaches)) {
    cache.promise = null;
  }
  if (clientPromise) {
    const client = await clientPromise;
    await client.close();
  }
}
