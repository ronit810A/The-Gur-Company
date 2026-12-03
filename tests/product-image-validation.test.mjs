import assert from "node:assert/strict";
import test from "node:test";
import { productWithImageUrl, validateProductImage } from "../server.mjs";

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("product image validation accepts supported image uploads and existing URLs", () => {
  const image = `data:image/png;base64,${pngSignature.toString("base64")}`;

  assert.equal(validateProductImage(image), "");
  assert.equal(validateProductImage("https://example.com/product.jpg"), "");
  assert.equal(validateProductImage("/images/product.jpg"), "");
  assert.equal(validateProductImage(""), "");
});

test("product image validation rejects unsupported, mismatched, and oversized uploads", () => {
  const unsupported = `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`;
  const mismatched = `data:image/png;base64,${Buffer.from("not a PNG").toString("base64")}`;
  const oversizedBytes = Buffer.alloc(2.5 * 1024 * 1024 + 1);
  pngSignature.copy(oversizedBytes);
  const maximumSize = `data:image/png;base64,${oversizedBytes.subarray(0, -1).toString("base64")}`;
  const oversized = `data:image/png;base64,${oversizedBytes.toString("base64")}`;

  assert.match(validateProductImage(unsupported), /JPG, PNG, or WebP/);
  assert.match(validateProductImage(mismatched), /does not match/);
  assert.equal(validateProductImage(maximumSize), "");
  assert.match(validateProductImage(oversized), /2.5 MB or smaller/);
});

test("product API image references do not include image data in product JSON", () => {
  const image = `data:image/png;base64,${pngSignature.toString("base64")}`;
  const product = { id: "product-1", image, imageVersion: "a1b2c3d4e5f6" };
  const publicProduct = productWithImageUrl(product);

  assert.equal(publicProduct.image, "/api/products/product-1/image?v=a1b2c3d4e5f6");
  assert.equal(publicProduct.imageVersion, undefined);
  assert.equal(publicProduct.image.includes("data:"), false);
  assert.equal(productWithImageUrl({ id: "product-3", image }).image,
    "/api/products/product-3/image?v=legacy");
  assert.equal(productWithImageUrl({ id: "product-2", image: "https://example.com/image.jpg" }).image,
    "https://example.com/image.jpg");
});
