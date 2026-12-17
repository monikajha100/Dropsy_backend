const crypto = require("crypto");
const fs = require("fs");
const multer = require("multer");
const path = require("path");

const UPLOAD_DIR = path.resolve(__dirname, "../../../uploads/gst-ledger");
const MAX_FILE_SIZE = 5 * 1024 * 1024;

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    cb(null, `${crypto.randomUUID()}.pdf`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    if (
      file.mimetype !== "application/pdf" ||
      path.extname(file.originalname).toLowerCase() !== ".pdf"
    ) {
      return cb(new Error("Only PDF invoices are allowed."));
    }

    cb(null, true);
  },
});

function handleInvoiceUpload(req, res, next) {
  upload.single("invoice_copy")(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message || "PDF upload failed.",
      });
    }

    next();
  });
}

module.exports = { UPLOAD_DIR, handleInvoiceUpload };
