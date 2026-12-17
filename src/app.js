const express = require("express");
const cors = require("cors");
const path = require("path");
const registerRoutes = require("./routes");
const { initializeProductStorage } = require("./config/productStorage");
const logger = require("./config/logger");
const requestLogger = require("./middleware/requestLogger");

const app = express();
const uploadPath = path.resolve(__dirname, "..", "uploads");
const productUploadPath = initializeProductStorage();

app.use(requestLogger);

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

    logger.warn({ origin }, "CORS origin blocked");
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
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(
  "/uploads/products",
  express.static(productUploadPath, {
    fallthrough: true,
    index: false,
    maxAge: "7d",
    dotfiles: "deny",
  })
);

app.use(
  "/uploads",
  express.static(uploadPath, {
    fallthrough: true,
    index: false,
    maxAge: "7d",
    dotfiles: "deny",
  })
);

registerRoutes(app, { productUploadPath });

app.use((err, req, res, next) => {
  logger.error(
    {
      err,
      requestId: req.id,
      method: req.method,
      path: req.path,
    },
    "Unhandled request error"
  );

  if (res.headersSent) {
    return next(err);
  }

  return res.status(500).json({
    success: false,
    message: "Internal server error",
    error:
      process.env.NODE_ENV === "development"
        ? err.message
        : undefined,
  });
});

app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

module.exports = app;
