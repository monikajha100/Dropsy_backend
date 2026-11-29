
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");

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
    return callback(new Error("Not allowed by CORS"));
  },

  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "Accept",
    "X-Requested-With",
    "Origin",
  ],

  credentials: true,
  optionsSuccessStatus: 204,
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
  next();
});

// ======================================================
// STATIC UPLOADS
// ======================================================

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// ======================================================
// ROUTES
// ======================================================

// ---------------- BANNER ----------------

app.use("/api/banners", require("./src/routes/banner"));

// ---------------- CALL SUPPORT ----------------

app.use("/api/call-support", require("./src/routes/callersupport"));

// ---------------- BLOG ----------------

app.use("/api", require("./src/routes/blog"));

// ---------------- USERS ----------------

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

// ---------------- ADMIN ----------------

const adminRouter = require("./src/routes/admin");

console.log(
  "[ADMIN CALL SUPPORT ROUTES]",
  adminRouter.stack
    .filter(
      (layer) =>
        layer.route &&
        String(layer.route.path).includes("call-support")
    )
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }))
);

app.use("/admin", adminRouter);
app.use("/api/admin", adminRouter);

// ---------------- SELLER ----------------

app.use("/api/sellers", require("./src/routes/sellors"));

// ---------------- KYC ----------------

app.use("/api/kyc", require("./src/routes/kyc"));

// ---------------- DASHBOARD ----------------

app.use("/api/dashboard", require("./src/routes/dashboard"));

// ---------------- ORDERS ----------------

app.use("/api/order", require("./src/routes/order"));

// ---------------- WALLET ----------------

app.use("/api/wallet", require("./src/routes/wallet"));

// ---------------- PAYMENT ----------------

app.use("/api/payment", require("./src/routes/payment"));

// ---------------- PRODUCT ----------------

// ---------------- PRODUCT ----------------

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
// ---------------- GST LEDGER ----------------

app.use("/api/gst-ledger", require("./src/routes/gstLedger"));

// ---------------- CATEGORIES ----------------

app.use("/api/categories", require("./src/routes/categories"));

// ---------------- SUPPORT TICKETS ----------------

app.use("/api/tickets", require("./src/routes/tickets"));

// ---------------- SELLER WAREHOUSES ----------------

app.use(
  "/api/seller-warehouses",
  require("./src/routes/sellerWarehouses")
);

// ---------------- SELLER PRODUCTS ----------------

app.use(
  "/api/seller-products",
  require("./src/routes/sellerproduct")
);

// ---------------- VENDORS ----------------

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
  console.log("USERS API: /api/users");
  console.log("ADMIN API: /admin and /api/admin");
  console.log("SELLER API: /api/sellers");
  console.log("KYC API: /api/kyc");
  console.log("WALLET API: /api/wallet");
  console.log("PAYMENT API: /api/payment");
  console.log("GST LEDGER API: /api/gst-ledger");
  console.log("SELLER PRODUCTS API: /api/seller-products");
  console.log("--------------------------------------");
});
