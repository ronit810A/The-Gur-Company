import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  closeProductStore,
  seedMissingProducts,
} from "../lib/product-store.mjs";

const seedPath = fileURLToPath(new URL("../data/products.json", import.meta.url));

try {
  const products = JSON.parse(await readFile(seedPath, "utf8"));
  const insertedCount = await seedMissingProducts(products);
  console.log(`Seed complete: added ${insertedCount} new products to MongoDB.`);
} catch (error) {
  console.error("Could not seed MongoDB products:", error.message);
  process.exitCode = 1;
} finally {
  await closeProductStore();
}
