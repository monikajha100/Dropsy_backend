
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const app = express();

// ======================================================
// CORS CONFIGURATION
// ======================================================

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "https://dropshy.in",
  "https://www.dropshy.in",
  "https://product.dropshy.in",
];

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    console.error("[CORS BLOCKED]", origin);
    return callback(null, false);
  },

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "Accept",
    "X-Requested-With",
    "Origin",
  ],

  credentials: true,
  optionsSuccessStatus: 204,
  maxAge: 86400,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));

// ======================================================
// BODY PARSER
// ======================================================

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// ======================================================
// REQUEST LOGGER
// ======================================================

app.use((req, res, next) => {
  console.log(`[REQUEST] ${req.method} ${req.originalUrl}`);

  console.log("[CORS DEBUG]", {
    origin: req.headers.origin || "No Origin",
    method: req.method,
    path: req.originalUrl,
  });

  next();
});

// ======================================================
// STATIC UPLOADS
// ======================================================

const UPLOADS_DIR = path.resolve(
  process.env.UPLOADS_DIR || path.join(__dirname, "uploads")
);

const PRODUCTS_UPLOAD_DIR = path.join(
  UPLOADS_DIR,
  "products"
);

console.log("[UPLOAD CONFIG]", {
  uploadsDirectory: UPLOADS_DIR,
  productsDirectory: PRODUCTS_UPLOAD_DIR,
  uploadsExists: fs.existsSync(UPLOADS_DIR),
  productsExists: fs.existsSync(PRODUCTS_UPLOAD_DIR),
});

app.use(
  "/uploads",
  express.static(UPLOADS_DIR, {
    index: false,
    fallthrough: true,
    maxAge: "1d",
  })
);

// ======================================================
// BANNER
// ======================================================

app.use("/api/banners", require("./src/routes/banner"));

// ======================================================
// CALL SUPPORT
// ======================================================

app.use("/api/call-support", require("./src/routes/callersupport"));

// ======================================================
// BLOG
// ======================================================

app.use("/api", require("./src/routes/blog"));

// ======================================================
// USERS
// ======================================================

const usersRouter = require("./src/routes/users");

app.use("/api", usersRouter);

console.log(
  "[USERS ROUTES LOADED]",
  usersRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }))
);

// ======================================================
// ADMIN
// ======================================================

const adminRouter = require("./src/routes/admin");

const adminRoutes = adminRouter.stack
  .filter((layer) => layer.route)
  .map((layer) => ({
    path: layer.route.path,
    methods: Object.keys(layer.route.methods),
  }));

console.log("[ADMIN ROUTES LOADED]", adminRoutes);

const masterProductRoute = adminRoutes.filter(
  (route) =>
    route.path === "/master-products" &&
    route.methods.includes("get")
);

console.log(
  "[MASTER PRODUCTS GET ROUTE]",
  masterProductRoute.length > 0 ? "FOUND" : "NOT FOUND"
);

const assignmentGetRoute = adminRoutes.filter(
  (route) =>
    route.path === "/product-assignments" &&
    route.methods.includes("get")
);

console.log(
  "[PRODUCT ASSIGNMENT GET ROUTE]",
  assignmentGetRoute.length > 0 ? "FOUND" : "NOT FOUND"
);

const assignmentPostRoute = adminRoutes.filter(
  (route) =>
    route.path === "/product-assignments" &&
    route.methods.includes("post")
);

console.log(
  "[PRODUCT ASSIGNMENT POST ROUTE]",
  assignmentPostRoute.length > 0 ? "FOUND" : "NOT FOUND"
);

const productRequestRoute = adminRoutes.filter(
  (route) => String(route.path).includes("product-requests")
);

console.log("[SELLER PRODUCT REQUEST ROUTES]", productRequestRoute);

console.log(
  "[ADMIN CALL SUPPORT ROUTES]",
  adminRoutes.filter((route) =>
    String(route.path).includes("call-support")
  )
);

app.use("/admin", adminRouter);
app.use("/api/admin", adminRouter);

// ======================================================
// SELLER
// ======================================================

app.use("/api/sellers", require("./src/routes/sellors"));

// ======================================================
// KYC
// ======================================================

app.use("/api/kyc", require("./src/routes/kyc"));

// ======================================================
// DASHBOARD
// ======================================================

app.use("/api/dashboard", require("./src/routes/dashboard"));

// ======================================================
// ORDERS
// ======================================================

app.use("/api/order", require("./src/routes/order"));

// ======================================================
// WALLET
// ======================================================

app.use("/api/wallet", require("./src/routes/wallet"));

// ======================================================
// PAYMENT
// ======================================================

app.use("/api/payment", require("./src/routes/payment"));

// ======================================================
// PRODUCT
// ======================================================

const productRouter = require("./src/routes/product");

console.log(
  "[PRODUCT ROUTES LOADED]",
  productRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }))
);

app.use("/api/product", productRouter);

// ======================================================
// GST LEDGER
// ======================================================

app.use("/api/gst-ledger", require("./src/routes/gstLedger"));

// ======================================================
// CATEGORIES
// ======================================================

const categoriesRouter = require("./src/routes/categories");

app.use("/api/categories", categoriesRouter);
app.use("/api/category", categoriesRouter);

console.log("[CATEGORIES API] /api/categories and /api/category loaded");

// ======================================================
// ADMIN ORDER
// ======================================================

const adminOrderRoutes = require("./src/routes/adminorder");

app.use("/apiadminorder", adminOrderRoutes);

console.log("[ADMIN ORDER API] /apiadminorder loaded");

// ======================================================
// SHIPGLOBAL
// ======================================================

app.use("/api/shipglobal", require("./src/routes/shipglobal"));

console.log("[SHIPGLOBAL API] /api/shipglobal loaded");

// ======================================================
// SUPPORT TICKETS
// ======================================================

app.use("/api/tickets", require("./src/routes/tickets"));

// ======================================================
// SELLER WAREHOUSES
// ======================================================

app.use(
  "/api/seller-warehouses",
  require("./src/routes/sellerWarehouses")
);

// ======================================================
// SELLER PRODUCTS
// ======================================================

app.use(
  "/api/seller-products",
  require("./src/routes/sellerproduct")
);

// ======================================================
// VENDORS
// ======================================================

app.use("/api/vendors", require("./src/routes/vendors"));

// ======================================================
// HEALTH CHECK
// ======================================================

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Dropshy Backend is running",
    port: process.env.PORT || 5000,
  });
});

// ======================================================
// ERROR HANDLER
// ======================================================

app.use((err, req, res, next) => {
  console.error("[SERVER ERROR]", err.stack || err.message);

  if (res.headersSent) {
    return next(err);
  }

  res.status(500).json({
    success: false,
    message: "Internal server error",
    error:
      process.env.NODE_ENV === "development"
        ? err.message
        : undefined,
  });
});

// ======================================================
// 404 HANDLER
// ======================================================

app.use((req, res) => {
  console.error(`[404] ${req.method} ${req.originalUrl}`);

  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ======================================================
// START SERVER
// ======================================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("--------------------------------------");
  console.log("DROPSHY BACKEND STARTED SUCCESSFULLY");
  console.log(`PORT: ${PORT}`);
  console.log(`UPLOADS: ${UPLOADS_DIR}`);
  console.log("ADMIN API: /admin and /api/admin");
  console.log("SELLER API: /api/sellers");
  console.log("WALLET API: /api/wallet");
  console.log("PAYMENT API: /api/payment");
  console.log("GST LEDGER API: /api/gst-ledger");
  console.log("SELLER PRODUCTS API: /api/seller-products");
  console.log("--------------------------------------");
});
