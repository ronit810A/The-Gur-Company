# The Gur Company

## Run locally

Install dependencies with `npm install`, then start the app:

```sh
Copy-Item .env.example .env
npm run dev
```

For persistent accounts, set `MONGODB_URI` in `.env` before starting the app. To create the first admin, also set `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` (at least 12 characters) and run `npm run db:seed-admin`. The password is stored as a salted scrypt hash, not as plain text. Then run `npm run dev`, visit `/admin/login`, and sign in with those admin credentials.

## MongoDB Atlas and Vercel

The product API and customer/admin accounts use MongoDB Atlas when `MONGODB_URI` is set. Set `MONGODB_URI` to the Atlas connection string and optionally set `MONGODB_DATABASE` (defaults to `gurcompany`). Do not commit the connection string or share it publicly. For local product development without `MONGODB_URI`, products fall back to `data/products.json`; account signup/login requires MongoDB.

To copy the current JSON catalogue into an Atlas database, configure the MongoDB variables in `.env` and run:

```sh
npm run db:seed
```

The seed command inserts products whose IDs are not already in MongoDB; it does not overwrite existing database products. Run it again after changing the seed JSON only if you want to add any new product IDs.

Create the admin account in the same Atlas database using the local `.env` credentials:

```sh
npm run db:seed-admin
```

This command creates the admin only when the email is unused. To deliberately replace an existing admin's credentials, run `npm run db:seed-admin -- --reset`.

Customer signup, login, and profile updates are stored in MongoDB. Passwords are salted and hashed with Node.js `scrypt`; the original passwords are never saved. Admin and customer sessions are stored in MongoDB and expire automatically.

In Vercel Project Settings, add `MONGODB_URI` and `MONGODB_DATABASE` as Environment Variables, configure Atlas Network Access for the Vercel deployment's outbound network, then redeploy. The admin credentials do not need to be deployed as environment variables after the admin account has been seeded into the shared database. Without `MONGODB_URI`, production requests return a configuration error instead of attempting to write to Vercel's read-only deployment filesystem.

Earlier demo customer sessions did not save passwords and cannot be migrated. Customers need to create an account again. Cart and wishlist items are still kept in each browser's local storage.

To enable contact form email delivery, set `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, and `VITE_EMAILJS_PUBLIC_KEY` in `.env` and in your deployment environment before building. In the EmailJS template, set the recipient to `ronit810a@gmail.com`, set Reply-To to `{{reply_to}}`, and use `{{from_name}}` and `{{message}}` in the subject/body. Restrict the EmailJS allowed origins to your site domains. The public key is intended for browser use; never put an EmailJS private key or account password in a `VITE_` variable.

The Vite dev server also hosts the Node product API, so there is no separate API process or proxy port to start. The dashboard and product write endpoints require an admin account. Active products appear automatically on their powder, block or syrup storefront page; draft products remain hidden from the storefront.

## Checks

```sh
npm run lint
npm run build
```
