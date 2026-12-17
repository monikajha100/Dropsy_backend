const crypto = require("crypto");
const fs = require("fs");
const multer = require("multer");
const path = require("path");
const logger = require("../../config/logger");

const MAX_IMAGES = 4;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const uploadDir = path.resolve(
  process.env.PRODUCT_UPLOAD_DIR ||
    path.join(__dirname, "../../../uploads/products")
);

fs.mkdirSync(uploadDir, { recursive: true });

try {
  const files = fs.readdirSync(uploadDir);
  logger.info(
    { count: files.length, sample: files.slice(0, 10) },
    "Product upload directory inspected"
  );
} catch (error) {
  logger.error({ err: error }, "Reading product upload directory failed");
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = /^\.(jpg|jpeg|png|webp|gif)$/i.test(ext) ? ext : ".jpg";
    const filename =
      Date.now() +
      "-" +
      crypto.randomBytes(6).toString("hex") +
      safeExt;

    cb(null, filename);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_IMAGES,
  },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowed.includes(file.mimetype)) {
      return cb(
        new Error("Only JPG, JPEG, PNG, WEBP and GIF images are allowed.")
      );
    }

    cb(null, true);
  },
});

module.exports = {
  upload,
  uploadDir,
  MAX_IMAGES,
  MulterError: multer.MulterError,
};
