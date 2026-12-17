const crypto = require("crypto");
const fs = require("fs");
const multer = require("multer");
const path = require("path");

const UPLOAD_DIR = path.resolve(__dirname, "../../../uploads");
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "application/pdf": ".pdf",
};

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const extension = EXTENSIONS[file.mimetype];
    cb(null, `${crypto.randomUUID()}${extension}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (req, file, cb) =>
    EXTENSIONS[file.mimetype]
      ? cb(null, true)
      : cb(new Error("Only JPG, PNG and PDF files are allowed.")),
});

module.exports = { upload, UPLOAD_DIR };
