# Dropshy Backend

Express and MySQL backend for the Dropshy application. It exposes HTTP/JSON
routes for sellers, products, orders, payments, shipping, support, and admin
features.

## Requirements

- Node.js and npm
- MySQL for database-backed features

## Quick start

1. Install dependencies:

   ```sh
   npm ci
   ```

2. Create a `.env` file in the repository root. Start with the values below
   and replace the placeholders with your local credentials:

   ```dotenv
   PORT=5000
   NODE_ENV=development
   LOG_LEVEL=info

   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=your_mysql_user
   DB_PASSWORD=your_mysql_password
   DB_NAME=dropshy

   JWT_SECRET=replace_with_a_long_random_secret
   PRODUCT_UPLOAD_DIR=./uploads/products
   ```

3. Create the MySQL database and required tables. This repository does not
   currently include SQL schema or migration files.

4. Start the server:

   ```sh
   npm run dev
   ```

   For a regular start, use `npm start`. The server listens on port `5000` by
   default and can be changed with `PORT`.

5. Run the tests:

   ```sh
   npm test
   ```

The root URL (`/`) returns a JSON response confirming that the HTTP server is
running. A successful server start does not guarantee MySQL is connected.
Check the logs for the database connection status.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port. Defaults to `5000`. |
| `NODE_ENV` | Controls whether some error responses include diagnostic details. |
| `LOG_LEVEL` | Pino log level. Defaults to `info`. |
| `DB_HOST` | MySQL host. |
| `DB_PORT` | MySQL port. |
| `DB_USER` | MySQL user. |
| `DB_PASSWORD` | MySQL password. |
| `DB_NAME` | MySQL database name. |
| `JWT_SECRET` | Secret used by JWT-based auth. Set a unique, strong value. |
| `PRODUCT_UPLOAD_DIR` | Writable product image directory. Relative paths resolve from the project root. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay payment credentials. |
| `SHIPGLOBAL_API_URL` | ShipGlobal API base URL. |
| `SHIPGLOBAL_API_USERNAME`, `SHIPGLOBAL_API_PASSWORD` | ShipGlobal rate API credentials. |
| `IG_TOKEN` | Instagram integration token. |
| `COMPANY_NAME`, `COMPANY_ADDRESS`, `COMPANY_PHONE`, `COMPANY_EMAIL`, `COMPANY_WEBSITE`, `COMPANY_GSTIN` | Optional company details used on invoices. |

Set database credentials and `JWT_SECRET` explicitly. Do not rely on fallback
credentials or secrets in source code for a deployed environment. Keep real
credentials in `.env`; it is excluded from Git.

`PRODUCT_UPLOAD_DIR` should point to a directory the server can read and write.
For local development, `./uploads/products` is a suitable project-relative
location. Product images are served under `/uploads/products/`. The app also
serves files placed in the repository's root `uploads/` directory under
`/uploads/`.

## API route prefixes

These are Express router mount prefixes, not a complete endpoint specification.
Individual routers define their full paths and authentication requirements.

| Area | Prefixes |
| --- | --- |
| Users and blogs | `/api` |
| Admin | `/admin`, `/api/admin` |
| Sellers and KYC | `/api/sellers`, `/api/kyc` |
| Dashboard | `/api/dashboard` |
| Catalog and categories | `/api/product`, `/api/products`, `/api/categories`, `/api/category`, `/api/seller-products`, `/api/vendors` |
| Orders and warehouses | `/api/order`, `/apiadminorder`, `/api/seller-warehouses` |
| Payments and wallet | `/api/payment`, `/api/wallet`, `/api/gst-ledger` |
| Shipping | `/api/shipglobal`, `/api/courier`, `/api/couriers` |
| Support and content | `/api/tickets`, `/api/call-support`, `/api/banners` |

The app also registers product-storage diagnostics at
`/api/debug/product-storage` and `/api/debug/product-image/:filename`.

## Project layout

```text
server.js                 Loads .env and starts the HTTP listener
src/app.js                Express app, middleware, static files, error handling
src/routes/index.js       Route registration
src/config/               Database pool, logger, product storage
src/middleware/           Request logging and file-upload middleware
src/modules/              Feature modules and their route/controller/service layers
test/                     Node.js built-in test suite
```

## Logging and database status

- Pino writes structured logs to standard output. Set `LOG_LEVEL` to change the
  log threshold.
- HTTP request logging is enabled by the app.
- The database pool runs a startup connection check and logs success or failure.
  The server can still start when that check fails, so verify the database log
  before using database-backed routes.

## Notes

- CORS origins are configured in `src/app.js`.
- The root `uploads/` directory is ignored by Git. Do not put source files in
  that directory.
- Authentication is applied per route. A mounted prefix does not imply that
  every route beneath it has the same auth requirement.
