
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
  "https://dropshy.in",
  "https://www.dropshy.in",
  "https://product.dropshy.in",
];

const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests without Origin (Postman/server-to-server)
    if (!origin) {
      return callback(null, true);
    }

    // Allow localhost development
    const isLocalhost =
      /^http:\/\/localhost:\d+$/.test(origin) ||
      /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);

    // Allow production domains
    const isAllowedDomain = allowedOrigins.includes(origin);

    if (isLocalhost || isAllowedDomain) {
      return callback(null, true);
    }

    console.error("[CORS BLOCKED]", origin);
    return callback(new Error("Origin not allowed by CORS"));
  },

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  credentials: true,
  optionsSuccessStatus: 204,
};

// CORS middleware must be before all routes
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
  console.log("[REQUEST ORIGIN]", req.headers.origin || "No Origin");
  next();
});

// ======================================================
// STATIC UPLOADS - PRODUCT IMAGES
// ======================================================

const uploadPath = path.resolve(__dirname, "uploads");

const productUploadPath = path.join(
  uploadPath,
  "products"
);

// Create upload folders if missing
if (!fs.existsSync(uploadPath)) {
  fs.mkdirSync(uploadPath, { recursive: true });
}

if (!fs.existsSync(productUploadPath)) {
  fs.mkdirSync(productUploadPath, { recursive: true });
}

console.log("======================================");
console.log("[UPLOAD CONFIGURATION]");
console.log("UPLOAD DIRECTORY:", uploadPath);
console.log("UPLOAD DIRECTORY EXISTS:", fs.existsSync(uploadPath));
console.log("PRODUCT DIRECTORY:", productUploadPath);
console.log("PRODUCT DIRECTORY EXISTS:", fs.existsSync(productUploadPath));
console.log("======================================");

// Public image URL:
// https://api-backend.dropshy.in/uploads/products/filename.jpg

app.use(
  "/uploads",
  express.static(uploadPath, {
    fallthrough: true,
    index: false,
    dotfiles: "deny",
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

// Check master products GET route
const masterProductRoute = adminRoutes.filter(
  (route) =>
    route.path === "/master-products" &&
    route.methods.includes("get")
);

console.log(
  "[MASTER PRODUCTS GET ROUTE]",
  masterProductRoute.length > 0 ? "FOUND" : "NOT FOUND"
);

// Check product assignments GET route
const assignmentGetRoute = adminRoutes.filter(
  (route) =>
    route.path === "/product-assignments" &&
    route.methods.includes("get")
);

console.log(
  "[PRODUCT ASSIGNMENT GET ROUTE]",
  assignmentGetRoute.length > 0 ? "FOUND" : "NOT FOUND"
);

// Check product assignments POST route
const assignmentPostRoute = adminRoutes.filter(
  (route) =>
    route.path === "/product-assignments" &&
    route.methods.includes("post")
);

console.log(
  "[PRODUCT ASSIGNMENT POST ROUTE]",
  assignmentPostRoute.length > 0 ? "FOUND" : "NOT FOUND"
);

// Check seller product requests
const productRequestRoute = adminRoutes.filter(
  (route) => String(route.path).includes("product-requests")
);

console.log("[SELLER PRODUCT REQUEST ROUTES]", productRequestRoute);

// Check admin call support routes
console.log(
  "[ADMIN CALL SUPPORT ROUTES]",
  adminRoutes.filter((route) =>
    String(route.path).includes("call-support")
  )
);

// Mount admin router
app.use("/admin", adminRouter);
app.use("/api/admin", adminRouter);

// ======================================================
// SELLERS
// ======================================================

const sellersRouter = require("./src/routes/sellors");

console.log(
  "[SELLER ROUTES LOADED]",
  sellersRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }))
);

app.use("/api/sellers", sellersRouter);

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

// ======================================================
// ADMIN ORDER
// ======================================================

const adminOrderRoutes = require("./src/routes/adminorder");

app.use("/apiadminorder", adminOrderRoutes);

// ======================================================
// SHIPGLOBAL COURIER
// ======================================================

app.use("/api/shipglobal", require("./src/routes/shipglobal"));

console.log("[SHIPGLOBAL API] /api/shipglobal loaded");
console.log("[ADMIN ORDER API] /apiadminorder loaded");

// Singular category API - frontend compatibility
app.use("/api/category", categoriesRouter);

console.log("[CATEGORIES API] /api/categories and /api/category loaded");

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
// COURIERS
// ======================================================

app.use("/api/couriers", require("./routes/courierRoutes"));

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

  // CORS errors should return a clear response
  if (err.message === "Origin not allowed by CORS") {
    return res.status(403).json({
      success: false,
      message: "CORS blocked this origin",
    });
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
  console.log("ADMIN API: /admin and /api/admin");
  console.log("MASTER PRODUCTS API: /api/admin/master-products");
  console.log("PRODUCT ASSIGNMENT API: /api/admin/product-assignments");
  console.log("SELLER API: /api/sellers");
  console.log("KYC API: /api/kyc");
  console.log("WALLET API: /api/wallet");
  console.log("PAYMENT API: /api/payment");
  console.log("GST LEDGER API: /api/gst-ledger");
  console.log("SELLER PRODUCTS API: /api/seller-products");
  console.log("PRODUCT IMAGE URL: /uploads/products/");
  console.log("CORS: localhost + configured production domains");
  console.log("--------------------------------------");
});
