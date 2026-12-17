const fs = require("fs");
const path = require("path");
const logger = require("../config/logger");

function registerRoutes(app, { productUploadPath }) {
  app.get("/api/debug/product-image/:filename", (req, res) => {
    try {
      const filename = path.basename(req.params.filename);
      const imagePath = path.join(productUploadPath, filename);
      const exists = fs.existsSync(imagePath);

      logger.info(
        { filename, imagePath, exists },
        "Product image debug check"
      );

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
      logger.error(
        { err: error, requestedFilename: req.params.filename },
        "Product image debug failed"
      );

      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  });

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

  app.use("/api/banners", require("./banner"));
  app.use("/api/call-support", require("./callersupport"));
  app.use("/api", require("./blog"));
  app.use("/api", require("../modules/users/users.routes"));

  const adminRouter = require("./admin");
  app.use("/admin", adminRouter);
  app.use("/api/admin", adminRouter);

  app.use("/api/sellers", require("./sellors"));
  app.use("/api/kyc", require("../modules/kyc/kyc.routes"));
  app.use("/api/dashboard", require("../modules/dashboard/dashboard.routes"));
  app.use("/api/order", require("../modules/orders/orders.routes"));
  app.use("/api/wallet", require("../modules/wallet/wallet.routes"));
  app.use("/api/payment", require("../modules/payments/payments.routes"));
  app.use("/api/payment", require("./payment"));

  const productRouter = require("./product");
  app.use("/api/product", productRouter);
  app.use("/api/products", productRouter);
  logger.info(
    { routes: ["/api/product", "/api/products"], productUploadPath },
    "Product routes registered"
  );

  app.use("/api/gst-ledger", require("./gstLedger"));

  const categoriesRouter = require("../modules/categories/categories.routes");
  app.use("/api/categories", categoriesRouter);
  app.use("/api/category", categoriesRouter);

  app.use("/apiadminorder", require("./adminorder"));
  app.use("/api/shipglobal", require("./shipglobal"));
  app.use("/api/tickets", require("./tickets"));
  app.use("/api/seller-warehouses", require("./sellerWarehouses"));

  const courierRoutes = require("./courier");
  app.use("/api/courier", courierRoutes);
  app.use("/api/couriers", courierRoutes);

  app.use("/api/seller-products", require("./sellerproduct"));
  app.use("/api/vendors", require("../modules/vendors/vendors.routes"));

  app.get("/", (req, res) => {
    res.status(200).json({
      success: true,
      message: "Dropshy Backend is running",
      port: process.env.PORT || 5000,
      productImageStorage: productUploadPath,
    });
  });
}

module.exports = registerRoutes;
