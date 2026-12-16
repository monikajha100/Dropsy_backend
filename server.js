
require("dotenv").config({
  path: require("path").join(__dirname, ".env"),
});

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const app = express();

// ======================================================
// ENVIRONMENT
// ======================================================

console.log(
  "SHIPGLOBAL USER LOADED:",
  !!process.env.SHIPGLOBAL_USERNAME
);

console.log(
  "SHIPGLOBAL PASSWORD LOADED:",
  !!process.env.SHIPGLOBAL_PASSWORD
);

// ======================================================
// PERMANENT PRODUCT IMAGE STORAGE
// ADMIN + SELLER
// ======================================================

const uploadPath = path.resolve(__dirname, "uploads");

const productUploadPath = path.resolve(
  "/home/u392101910/domains/api-backend.dropshy.in/public_html/product-storage"
);

try {
  fs.mkdirSync(productUploadPath, {
    recursive: true,
  });

  fs.accessSync(
    productUploadPath,
    fs.constants.R_OK | fs.constants.W_OK
  );

  console.log("========== PERMANENT IMAGE STORAGE ==========");
  console.log("[PRODUCT IMAGE DIRECTORY]", productUploadPath);
  console.log("[PRODUCT DIRECTORY EXISTS]", true);
  console.log("[PRODUCT DIRECTORY WRITABLE]", true);

  const imageFiles = fs.readdirSync(productUploadPath);

  console.log("[TOTAL PRODUCT IMAGE FILES]", imageFiles.length);
  console.log("[SAMPLE IMAGE FILES]", imageFiles.slice(0, 10));
} catch (error) {
  console.error("[PRODUCT STORAGE ERROR]", error.message);
  throw error;
}

// IMPORTANT:
// This must execute before loading product.js and sellerproduct.js.

process.env.PRODUCT_UPLOAD_DIR = productUploadPath;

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

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
    "HEAD",
  ],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "Accept",
    "X-Requested-With",
    "Origin",
    "Cache-Control",
    "Pragma",
  ],

  exposedHeaders: [
    "Content-Length",
    "Content-Type",
    "Content-Disposition",
  ],

  credentials: true,
  optionsSuccessStatus: 204,
  preflightContinue: false,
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
// PERMANENT PRODUCT IMAGE PUBLIC ACCESS
// ADMIN + SELLER
// ======================================================

// Database URL:
// /uploads/products/filename.jpg
//
// Actual physical storage:
// public_html/product-storage/filename.jpg

app.use(
  "/uploads/products",
  express.static(productUploadPath, {
    fallthrough: true,
    index: false,
    maxAge: "7d",
    dotfiles: "deny",
  })
);

// Preserve other existing uploads.

app.use(
  "/uploads",
  express.static(uploadPath, {
    fallthrough: true,
    index: false,
    maxAge: "7d",
    dotfiles: "deny",
  })
);

console.log("[PERMANENT PRODUCT IMAGE FETCH READY]");
console.log("[PRODUCT IMAGE DIRECTORY]", productUploadPath);
console.log("[PRODUCT IMAGE URL] /uploads/products/:filename");

// ======================================================
// PRODUCT IMAGE DEBUG
// ======================================================

app.get("/api/debug/product-image/:filename", (req, res) => {
  try {
    const filename = path.basename(req.params.filename);

    const imagePath = path.join(
      productUploadPath,
      filename
    );

    const exists = fs.existsSync(imagePath);

    console.log("========== PRODUCT IMAGE DEBUG ==========");
    console.log("[FILENAME]", filename);
    console.log("[IMAGE PATH]", imagePath);
    console.log("[FILE EXISTS]", exists);

    if (!exists) {
      return res.status(404).json({
        success: false,
        message: "Product image not found in permanent storage",
        filename,
        imagePath,
        productUploadPath,
        directoryExists: fs.existsSync(productUploadPath),
      });
    }

    const stats = fs.statSync(imagePath);

    return res.status(200).json({
      success: true,
      message: "Product image found in permanent storage",
      filename,
      imagePath,
      fileSize: stats.size,
      isFile: stats.isFile(),
      imageUrl: `/uploads/products/${encodeURIComponent(filename)}`,
    });
  } catch (error) {
    console.error("[PRODUCT IMAGE DEBUG ERROR]", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ======================================================
// PRODUCT STORAGE HEALTH CHECK
// ======================================================

app.get("/api/debug/product-storage", (req, res) => {
  try {
    const files = fs.readdirSync(productUploadPath);

    return res.json({
      success: true,
      databaseStorageConfigured: true,
      productUploadPath,
      directoryExists: fs.existsSync(productUploadPath),
      directoryWritable: true,
      totalFiles: files.length,
      sampleFiles: files.slice(0, 20),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
      productUploadPath,
    });
  }
});

// ======================================================
// BANNER
// ======================================================

app.use(
  "/api/banners",
  require("./src/routes/banner")
);

// ======================================================
// CALL SUPPORT
// ======================================================

app.use(
  "/api/call-support",
  require("./src/routes/callersupport")
);

// ======================================================
// BLOG
// ======================================================

app.use(
  "/api",
  require("./src/routes/blog")
);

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

console.log(
  "[SELLER PRODUCT REQUEST ROUTES]",
  productRequestRoute
);

console.log(
  "[ADMIN CALL SUPPORT ROUTES]",
  adminRoutes.filter((route) =>
    String(route.path).includes("call-support")
  )
);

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

app.use(
  "/api/kyc",
  require("./src/routes/kyc")
);

// ======================================================
// DASHBOARD
// ======================================================

app.use(
  "/api/dashboard",
  require("./src/routes/dashboard")
);

// ======================================================
// ORDERS
// ======================================================

app.use(
  "/api/order",
  require("./src/routes/order")
);

// ======================================================
// WALLET
// ======================================================

app.use(
  "/api/wallet",
  require("./src/routes/wallet")
);

// ======================================================
// PAYMENT
// ======================================================

app.use(
  "/api/payment",
  require("./src/routes/payment")
);

// ======================================================
// PRODUCT
// ======================================================

// PRODUCT_UPLOAD_DIR is already configured above.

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
app.use("/api/products", productRouter);

console.log("[PRODUCT API] /api/product and /api/products loaded");
console.log("[PRODUCT IMAGE DIRECTORY]", productUploadPath);

// ======================================================
// GST LEDGER
// ======================================================

app.use(
  "/api/gst-ledger",
  require("./src/routes/gstLedger")
);

// ======================================================
// CATEGORIES
// ======================================================

const categoriesRouter = require("./src/routes/categories");

app.use("/api/categories", categoriesRouter);
app.use("/api/category", categoriesRouter);

console.log(
  "[CATEGORIES API] /api/categories and /api/category loaded"
);

// ======================================================
// ADMIN ORDER
// ======================================================

const adminOrderRoutes = require("./src/routes/adminorder");

app.use("/apiadminorder", adminOrderRoutes);

console.log("[ADMIN ORDER API] /apiadminorder loaded");

// ======================================================
// SHIPGLOBAL
// ======================================================

app.use(
  "/api/shipglobal",
  require("./src/routes/shipglobal")
);

console.log("[SHIPGLOBAL API] /api/shipglobal loaded");

// ======================================================
// SUPPORT TICKETS
// ======================================================

app.use(
  "/api/tickets",
  require("./src/routes/tickets")
);

// ======================================================
// SELLER WAREHOUSES
// ======================================================

app.use(
  "/api/seller-warehouses",
  require("./src/routes/sellerWarehouses")
);

// ======================================================
// COURIER ROUTES
// ======================================================

const courierRoutes = require("./src/routes/courier");

app.use("/api/courier", courierRoutes);
app.use("/api/couriers", courierRoutes);

console.log(
  "[COURIER API] /api/courier and /api/couriers loaded"
);

// ======================================================
// SELLER PRODUCTS
// ======================================================

// sellerproduct.js must also use process.env.PRODUCT_UPLOAD_DIR.

app.use(
  "/api/seller-products",
  require("./src/routes/sellerproduct")
);

console.log("[SELLER PRODUCT API] /api/seller-products loaded");

// ======================================================
// VENDORS
// ======================================================

app.use(
  "/api/vendors",
  require("./src/routes/vendors")
);

// ======================================================
// HEALTH CHECK
// ======================================================

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Dropshy Backend is running",
    port: process.env.PORT || 5000,
    productImageStorage: productUploadPath,
  });
});

// ======================================================
// ERROR HANDLER
// ======================================================

app.use((err, req, res, next) => {
  console.error(
    "[SERVER ERROR]",
    err.stack || err.message
  );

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
  console.error(
    `[404] ${req.method} ${req.originalUrl}`
  );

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
  console.log("SELLER API: /api/sellers");
  console.log("KYC API: /api/kyc");
  console.log("WALLET API: /api/wallet");
  console.log("PAYMENT API: /api/payment");

  console.log("PRODUCT API: /api/product and /api/products");
  console.log("SELLER PRODUCTS API: /api/seller-products");

  console.log("GST LEDGER API: /api/gst-ledger");

  console.log("UPLOADS API: /uploads");
  console.log("PRODUCT IMAGE API: /uploads/products/:filename");

  console.log(
    "PRODUCT IMAGE DEBUG: /api/debug/product-image/:filename"
  );

  console.log(
    "PRODUCT STORAGE DEBUG: /api/debug/product-storage"
  );

  console.log("PERMANENT IMAGE DIRECTORY:", productUploadPath);

  console.log("COURIER API: /api/courier and /api/couriers");
  console.log("--------------------------------------");
});
