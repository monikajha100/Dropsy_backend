const fs = require("fs");
const path = require("path");
const logger = require("./logger");

const DEFAULT_PRODUCT_UPLOAD_PATH =
  "/home/u392101910/domains/api-backend.dropshy.in/public_html/product-storage";

function resolveProductUploadPath(
  configuredPath = process.env.PRODUCT_UPLOAD_DIR,
  projectRoot = path.resolve(__dirname, "..", "..")
) {
  const configured =
    typeof configuredPath === "string" ? configuredPath.trim() : "";
  const storagePath = configured || DEFAULT_PRODUCT_UPLOAD_PATH;

  return path.resolve(projectRoot, storagePath);
}

function initializeProductStorage() {
  const productUploadPath = resolveProductUploadPath();

  try {
    fs.mkdirSync(productUploadPath, { recursive: true });
    fs.accessSync(
      productUploadPath,
      fs.constants.R_OK | fs.constants.W_OK
    );
    fs.readdirSync(productUploadPath);
  } catch (error) {
    logger.error({ err: error, productUploadPath }, "Product storage initialization failed");
    throw error;
  }

  process.env.PRODUCT_UPLOAD_DIR = productUploadPath;

  return productUploadPath;
}

module.exports = {
  DEFAULT_PRODUCT_UPLOAD_PATH,
  resolveProductUploadPath,
  initializeProductStorage,
};
