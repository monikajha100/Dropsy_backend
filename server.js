require("dotenv").config({
  path: require("path").join(__dirname, ".env"),
});

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const app = express();

// ======================================================
// CORS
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
// BODY PARSER + LOGGER
// ======================================================

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  console.log(`[REQUEST] ${req.method} ${req.originalUrl}`);
  next();
});

// ======================================================
// STATIC UPLOADS
// ======================================================

const uploadPath = path.join(__dirname, "uploads");
fs.mkdirSync(path.join(uploadPath, "products"), { recursive: true });

const uploadFolders = [
  ...new Set([
    uploadPath,
    path.join(__dirname, "src", "uploads"),
    path.join(process.cwd(), "uploads"),
  ]),
];

uploadFolders.forEach((folder) => {
  console.log("[UPLOADS]", folder, fs.existsSync(folder));
  app.use("/uploads", express.static(folder));
});

// ======================================================
// ROUTES
// ======================================================

app.use("/api/banners", require("./src/routes/banner"));
app.use("/api/call-support", require("./src/routes/callersupport"));
app.use("/api", require("./src/routes/blog"));
app.use("/api", require("./src/routes/users"));

const adminRouter = require("./src/routes/admin");
app.use("/admin", adminRouter);
app.use("/api/admin", adminRouter);

app.use("/api/sellers", require("./src/routes/sellors"));
app.use("/api/kyc", require("./src/routes/kyc"));
app.use("/api/dashboard", require("./src/routes/dashboard"));
app.use("/api/order", require("./src/routes/order"));
app.use("/api/wallet", require("./src/routes/wallet"));
app.use("/api/payment", require("./src/routes/payment"));

const productRouter = require("./src/routes/product");
app.use("/api/product", productRouter);
app.use("/api/products", productRouter);

app.use("/api/gst-ledger", require("./src/routes/gstLedger"));

const categoriesRouter = require("./src/routes/categories");
app.use("/api/categories", categoriesRouter);
app.use("/api/category", categoriesRouter);

app.use("/apiadminorder", require("./src/routes/adminorder"));
app.use("/api/shipglobal", require("./src/routes/shipglobal"));
app.use("/api/tickets", require("./src/routes/tickets"));
app.use("/api/seller-warehouses", require("./src/routes/sellerWarehouses"));

const courierRoutes = require("./src/routes/courier");
app.use("/api/courier", courierRoutes);
app.use("/api/couriers", courierRoutes);

app.use("/api/seller-products", require("./src/routes/sellerproduct"));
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
// 404 + ERROR HANDLER
// ======================================================

app.use((req, res) => {
  console.error(`[404] ${req.method} ${req.originalUrl}`);
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

app.use((err, req, res, next) => {
  console.error("[SERVER ERROR]", err.stack || err.message);
  if (res.headersSent) return next(err);
  res.status(500).json({
    success: false,
    message: "Internal server error",
    error:
      process.env.NODE_ENV === "development" ? err.message : undefined,
  });
});

// ======================================================
// START
// ======================================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`DROPSHY BACKEND STARTED ON PORT ${PORT}`);
});