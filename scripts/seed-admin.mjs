import { randomUUID } from "node:crypto";
import {
  closeProductStore,
  seedAdminAccount,
} from "../lib/product-store.mjs";
import { hashPassword } from "../lib/passwords.mjs";

const email = process.env.SUPER_ADMIN_EMAIL?.trim();
const password = process.env.SUPER_ADMIN_PASSWORD || "";

try {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 1024) {
    throw new Error("Set a valid SUPER_ADMIN_EMAIL and a SUPER_ADMIN_PASSWORD of 12 to 1024 characters in .env.");
  }

  const { salt, hash } = await hashPassword(password);
  const result = await seedAdminAccount({
    id: randomUUID(),
    name: "Store Admin",
    email,
    emailNormalized: email.toLowerCase(),
    phone: "",
    role: "admin",
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date(),
    updatedAt: new Date(),
  }, process.argv.includes("--reset"));

  if (result === "created") {
    console.log("Admin account created in MongoDB.");
  } else if (result === "updated") {
    console.log("Admin password and email updated in MongoDB.");
  } else {
    console.log("Admin account already exists; no changes made. Use --reset to replace its credentials.");
  }
} catch (error) {
  console.error("Could not set up the MongoDB admin account:", error.message);
  process.exitCode = 1;
} finally {
  await closeProductStore();
}
