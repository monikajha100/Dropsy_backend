
const express = require("express");
const router = express.Router();
const pool = require("./pool");
const crypto = require("crypto");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { ensureInvoice } = require("./invoiceService");

const TABLE = "dropshy_seller_products";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_IMAGES = 4;

const UPLOAD_DIR = path.resolve(
  __dirname,
  "../../uploads/products"
);

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ======================================================
// IMAGE UPLOAD
// ======================================================

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },

  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const name =
      Date.now() +
      "-" +
      crypto.randomBytes(6).toString("hex") +
      ext;

    cb(null, name);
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
      "image/jpg",
      "image/png",
      "image/webp",
    ];

    if (!allowed.includes(file.mimetype)) {
      return cb(new Error("Only JPG, PNG and WEBP images are allowed"));
    }

    cb(null, true);
  },
});

function uploadProductImages(req, res, next) {
  upload.array("product_image", MAX_IMAGES)(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message || "Image upload failed",
      });
    }

    next();
  });
}

// ======================================================
// SELLER AUTHENTICATION
// ======================================================

async function authenticateSeller(req, res, next) {
  try {
    const header = req.headers.authorization || "";

    const token = header.startsWith("Bearer ")
      ? header.slice(7).trim()
      : "";

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Seller login required",
      });
    }

    const hashedToken = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const [sessions] = await pool.query(
      `SELECT s.id AS seller_id
       FROM seller_login_sessions ls
       INNER JOIN sellers s ON s.id = ls.seller_id
       WHERE ls.session_token = ?
       AND ls.status = 'active'
       AND ls.expires_at > NOW()
       LIMIT 1`,
      [hashedToken]
    );

    if (!sessions.length) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired seller session",
      });
    }

    req.sellerId = sessions[0].seller_id;
    next();

  } catch (error) {
    console.error("Seller authentication error:", error);

    return res.status(500).json({
      success: false,
      message: "Seller authentication failed",
    });
  }
}

// ======================================================
// HELPERS
// ======================================================

function makeSKU() {
  return (
    "DS-" +
    Date.now() +
    "-" +
    crypto.randomBytes(3).toString("hex").toUpperCase()
  );
}

function validId(id) {
  return /^[1-9]\d*$/.test(String(id || ""));
}

function numberValue(value, fallback = 0) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

function optionalNumber(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseArray(value) {
  if (Array.isArray(value)) return value;

  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function imageUrl(file) {
  return "/uploads/products/" + file.filename;
}

function deleteUploadedFiles(files = []) {
  for (const file of files) {
    if (file && file.path && fs.existsSync(file.path)) {
      try {
        fs.unlinkSync(file.path);
      } catch (error) {
        console.error("Image cleanup error:", error.message);
      }
    }
  }
}

function getProductData(body) {
  const product_name = String(body.product_name || "").trim();

  const category_name = String(
    body.category_name || body.category || ""
  ).trim();

  const category_id = optionalNumber(body.category_id);
  const subcategory_id = optionalNumber(body.subcategory_id);

  const subcategory_name = String(
    body.subcategory_name || ""
  ).trim();

  const selling_price = numberValue(body.selling_price, NaN);
  const wholesale_price = numberValue(body.wholesale_price, 0);
  const mrp = numberValue(body.mrp, selling_price);
  const stock_quantity = numberValue(body.stock_quantity, 0);

  const description = String(body.description || "").trim();

  const colors = parseArray(body.colors);
  const sizes = parseArray(body.sizes);
  const sections = parseArray(body.sections);

  const sku = String(body.sku || "").trim();

  return {
    product_name,
    category_id,
    category_name,
    subcategory_id,
    subcategory_name,
    selling_price,
    wholesale_price,
    mrp,
    stock_quantity,
    description,
    colors,
    sizes,
    sections,
    sku,
  };
}

function validateProduct(data) {
  if (!data.product_name || !data.category_name) {
    return "Product name and category are required";
  }

  if (data.product_name.length > 255) {
    return "Product name cannot exceed 255 characters";
  }

  if (
    !Number.isFinite(data.selling_price) ||
    data.selling_price <= 0
  ) {
    return "Enter a valid selling price";
  }

  if (
    !Number.isFinite(data.wholesale_price) ||
    data.wholesale_price < 0 ||
    data.wholesale_price > data.selling_price
  ) {
    return "Enter a valid wholesale price";
  }

  if (
    !Number.isFinite(data.mrp) ||
    data.mrp < data.selling_price
  ) {
    return "MRP must be at least selling price";
  }

  if (
    !Number.isInteger(data.stock_quantity) ||
    data.stock_quantity < 0
  ) {
    return "Stock must be a non-negative whole number";
  }

  if (
    data.category_id !== null &&
    (!Number.isInteger(data.category_id) || data.category_id <= 0)
  ) {
    return "Invalid category ID";
  }

  if (
    data.subcategory_id !== null &&
    (!Number.isInteger(data.subcategory_id) || data.subcategory_id <= 0)
  ) {
    return "Invalid subcategory ID";
  }

  if (data.sku.length > 100) {
    return "SKU cannot exceed 100 characters";
  }

  return null;
}

function getExistingImages(value) {
  return parseArray(value).filter(
    (item) =>
      typeof item === "string" &&
      item.startsWith("/uploads/products/")
  );
}

// ======================================================
// 1. ADD PRODUCT
// POST /api/seller-products
// ======================================================

router.post(
  "/",
  authenticateSeller,
  uploadProductImages,
  async (req, res) => {
    try {
      const data = getProductData(req.body || {});
      const errorMessage = validateProduct(data);

      if (errorMessage) {
        deleteUploadedFiles(req.files);
        return res.status(400).json({
          success: false,
          message: errorMessage,
        });
      }

      const images = (req.files || []).map(imageUrl);

      if (!images.length) {
        return res.status(400).json({
          success: false,
          message: "Please upload at least one product image",
        });
      }

      const finalSKU = data.sku || makeSKU();

      const [existingSKU] = await pool.query(
        `SELECT id
         FROM ${TABLE}
         WHERE sku = ?
         LIMIT 1`,
        [finalSKU]
      );

      if (existingSKU.length) {
        deleteUploadedFiles(req.files);

        return res.status(409).json({
          success: false,
          message: "This SKU already exists",
        });
      }

      const [result] = await pool.query(
        `INSERT INTO ${TABLE}
        (
          seller_id,
          product_name,
          sku,
          description,
          category_id,
          category_name,
          subcategory_id,
          subcategory_name,
          selling_price,
          wholesale_price,
          mrp,
          stock_quantity,
          colors,
          sizes,
          sections,
          product_image,
          product_images,
          status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [
          req.sellerId,
          data.product_name,
          finalSKU,
          data.description || null,
          data.category_id,
          data.category_name,
          data.subcategory_id,
          data.subcategory_name || null,
          data.selling_price,
          data.wholesale_price,
          data.mrp,
          data.stock_quantity,
          JSON.stringify(data.colors),
          JSON.stringify(data.sizes),
          JSON.stringify(data.sections),
          images[0],
          JSON.stringify(images),
        ]
      );

      const [products] = await pool.query(
        `SELECT *
         FROM ${TABLE}
         WHERE id = ? AND seller_id = ?
         LIMIT 1`,
        [result.insertId, req.sellerId]
      );

      return res.status(201).json({
        success: true,
        message: "Product submitted for admin approval",
        product: products[0],
      });

    } catch (error) {
      deleteUploadedFiles(req.files);

      console.error("Add seller product error:", error);

      return res.status(500).json({
        success: false,
        message: "Could not add product",
      });
    }
  }
);

// ======================================================
// 2. GET MY PRODUCTS
// GET /api/seller-products/my
// ======================================================

router.get("/my", authenticateSeller, async (req, res) => {
  try {
    const [products] = await pool.query(
      `SELECT *
       FROM ${TABLE}
       WHERE seller_id = ?
       ORDER BY id DESC`,
      [req.sellerId]
    );

    return res.json({
      success: true,
      count: products.length,
      products,
    });

  } catch (error) {
    console.error("Get seller products error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch seller products",
    });
  }
});

// ======================================================
// 3. PRODUCT SUMMARY
// GET /api/seller-products/summary
// ======================================================

router.get("/summary", authenticateSeller, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        COUNT(*) AS total_products,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_products,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_products,
        SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive_products,
        SUM(CASE WHEN stock_quantity = 0 THEN 1 ELSE 0 END) AS out_of_stock,
        SUM(CASE WHEN stock_quantity > 0 AND stock_quantity <= 20 THEN 1 ELSE 0 END) AS low_stock
       FROM ${TABLE}
       WHERE seller_id = ?`,
      [req.sellerId]
    );

    return res.json({
      success: true,
      summary: rows[0],
    });

  } catch (error) {
    console.error("Product summary error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch product summary",
    });
  }
});

// ======================================================
// 5. UPDATE PRODUCT
// PUT /api/seller-products/:id
// ======================================================

router.put(
  "/:id",
  authenticateSeller,
  uploadProductImages,
  async (req, res) => {
    try {
      if (!validId(req.params.id)) {
        deleteUploadedFiles(req.files);

        return res.status(400).json({
          success: false,
          message: "Invalid product ID",
        });
      }

      const [owned] = await pool.query(
        `SELECT *
         FROM ${TABLE}
         WHERE id = ? AND seller_id = ?
         LIMIT 1`,
        [req.params.id, req.sellerId]
      );

      if (!owned.length) {
        deleteUploadedFiles(req.files);

        return res.status(404).json({
          success: false,
          message: "Product not found",
        });
      }

      const data = getProductData(req.body || {});
      const errorMessage = validateProduct(data);

      if (errorMessage) {
        deleteUploadedFiles(req.files);

        return res.status(400).json({
          success: false,
          message: errorMessage,
        });
      }

      const existingImages = req.body.existing_images !== undefined
        ? getExistingImages(req.body.existing_images)
        : getExistingImages(owned[0].product_images);

      const newImages = (req.files || []).map(imageUrl);
      const allImages = [...existingImages, ...newImages];

      if (!allImages.length) {
        deleteUploadedFiles(req.files);

        return res.status(400).json({
          success: false,
          message: "At least one product image is required",
        });
      }

      if (allImages.length > MAX_IMAGES) {
        deleteUploadedFiles(req.files);

        return res.status(400).json({
          success: false,
          message: "Maximum 4 product images are allowed",
        });
      }

      const finalSKU = data.sku || owned[0].sku;

      const [duplicate] = await pool.query(
        `SELECT id
         FROM ${TABLE}
         WHERE sku = ? AND id != ?
         LIMIT 1`,
        [finalSKU, req.params.id]
      );

      if (duplicate.length) {
        deleteUploadedFiles(req.files);

        return res.status(409).json({
          success: false,
          message: "This SKU is already in use",
        });
      }

      await pool.query(
        `UPDATE ${TABLE}
         SET product_name = ?,
             sku = ?,
             description = ?,
             category_id = ?,
             category_name = ?,
             subcategory_id = ?,
             subcategory_name = ?,
             selling_price = ?,
             wholesale_price = ?,
             mrp = ?,
             stock_quantity = ?,
             colors = ?,
             sizes = ?,
             sections = ?,
             product_image = ?,
             product_images = ?,
             updated_at = NOW()
         WHERE id = ? AND seller_id = ?`,
        [
          data.product_name,
          finalSKU,
          data.description || null,
          data.category_id,
          data.category_name,
          data.subcategory_id,
          data.subcategory_name || null,
          data.selling_price,
          data.wholesale_price,
          data.mrp,
          data.stock_quantity,
          JSON.stringify(data.colors),
          JSON.stringify(data.sizes),
          JSON.stringify(data.sections),
          allImages[0],
          JSON.stringify(allImages),
          req.params.id,
          req.sellerId,
        ]
      );

      return res.json({
        success: true,
        message: "Product updated successfully",
      });

    } catch (error) {
      deleteUploadedFiles(req.files);

      console.error("Update seller product error:", error);

      return res.status(500).json({
        success: false,
        message: "Could not update product",
      });
    }
  }
);

// ======================================================
// 6. UPDATE STOCK
// PATCH /api/seller-products/:id/stock
// ======================================================

router.patch("/:id/stock", authenticateSeller, async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const stock = Number(req.body.stock_quantity);

    if (!Number.isInteger(stock) || stock < 0) {
      return res.status(400).json({
        success: false,
        message: "Enter valid stock quantity",
      });
    }

    const [result] = await pool.query(
      `UPDATE ${TABLE}
       SET stock_quantity = ?,
           status = CASE
             WHEN ? = 0 THEN 'out_of_stock'
             WHEN status = 'out_of_stock' THEN 'pending'
             ELSE status
           END,
           updated_at = NOW()
       WHERE id = ? AND seller_id = ?`,
      [stock, stock, req.params.id, req.sellerId]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    return res.json({
      success: true,
      message: "Stock updated successfully",
      stock_quantity: stock,
    });

  } catch (error) {
    console.error("Update stock error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not update stock",
    });
  }
});

// ======================================================
// 7. DELETE PRODUCT
// DELETE /api/seller-products/:id
// ======================================================

router.delete("/:id", authenticateSeller, async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const [result] = await pool.query(
      `DELETE FROM ${TABLE}
       WHERE id = ? AND seller_id = ?`,
      [req.params.id, req.sellerId]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    return res.json({
      success: true,
      message: "Product deleted successfully",
    });

  } catch (error) {
    console.error("Delete seller product error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not delete product",
    });
  }
});

// ======================================================
// INVOICE PDF
// GET /api/seller-products/:id/invoice
// ======================================================

router.get("/:id/invoice", authenticateSeller, async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const [rows] = await pool.query(
      `SELECT *
       FROM ${TABLE}
       WHERE id = ? AND seller_id = ?
       LIMIT 1`,
      [req.params.id, req.sellerId]
    );

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const p = rows[0];

    if (String(p.status).toLowerCase() !== "active") {
      return res.status(403).json({
        success: false,
        message: "Invoice product approve hone ke baad available hoga",
      });
    }

    const PDFDocument = require("pdfkit");
    const doc = new PDFDocument({ size: "A4", margin: 50 });

    const invoiceNo = `INV-${p.id}-${Date.now().toString().slice(-6)}`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${invoiceNo}.pdf"`
    );

    doc.pipe(res);

    const rs = (v) =>
      "Rs. " + Number(v || 0).toLocaleString("en-IN");

    doc.fontSize(22).text("DROPSHY", { align: "left" });
    doc.fontSize(10).fillColor("#667085").text("Product Invoice");
    doc.moveDown();

    doc.fillColor("#000").fontSize(11);
    doc.text(`Invoice No: ${invoiceNo}`);
    doc.text(`Date: ${new Date().toLocaleDateString("en-IN")}`);
    doc.text(`Seller ID: ${p.seller_id}`);
    doc.moveDown();

    doc.fontSize(13).text("Product Details", { underline: true });
    doc.moveDown(0.5).fontSize(11);
    doc.text(`Name: ${p.product_name}`);
    doc.text(`SKU: ${p.sku}`);
    doc.text(
      `Category: ${p.category_name}${p.subcategory_name ? " / " + p.subcategory_name : ""}`
    );
    doc.text(`Stock: ${p.stock_quantity}`);
    doc.moveDown();

    doc.fontSize(13).text("Pricing", { underline: true });
    doc.moveDown(0.5).fontSize(11);
    doc.text(`MRP: ${rs(p.mrp)}`);
    doc.text(`Wholesale Price: ${rs(p.wholesale_price)}`);
    doc.text(`Selling Price: ${rs(p.selling_price)}`);

    doc.end();

  } catch (error) {
    console.error("Invoice error:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Invoice generation failed",
      });
    }
  }
});

// ======================================================
// MASTER CATALOG + PRODUCT REQUEST + ASSIGNED PRODUCTS
// ======================================================

// 1. GET MASTER PRODUCT CATALOG
// GET /api/seller-products/catalog

router.get("/catalog", authenticateSeller, async (req, res) => {
  try {
    const search = String(req.query.search || "").trim();
    const category = String(req.query.category || "").trim();

    let sql = `
      SELECT
        p.id,
        p.product_name,
        p.sku_code,
        p.category_id,
        p.category_name,
        p.subcategory_id,
        p.subcategory_name,
        p.brand_name,
        p.product_description,
        p.price,
        p.wholesale_price,
        p.stock_quantity,
        p.product_image,
        p.product_images,
        p.colors,
        p.sizes,
        p.sections,
        p.product_status,
        p.created_at,

        CASE
          WHEN EXISTS (
            SELECT 1
            FROM seller_product_assignments a
            WHERE a.seller_id = ?
              AND a.product_id = p.id
              AND a.status = 'active'
          ) THEN 'assigned'

          WHEN EXISTS (
            SELECT 1
            FROM seller_product_requests r
            WHERE r.seller_id = ?
              AND r.product_id = p.id
              AND r.status = 'pending'
          ) THEN 'requested'

          WHEN EXISTS (
            SELECT 1
            FROM seller_product_requests r
            WHERE r.seller_id = ?
              AND r.product_id = p.id
              AND r.status = 'approved'
          ) THEN 'approved'

          ELSE 'available'
        END AS seller_product_status

      FROM products p
      WHERE p.product_status = 'active'
    `;

    const params = [
      req.sellerId,
      req.sellerId,
      req.sellerId
    ];

    if (search) {
      sql += `
        AND (
          p.product_name LIKE ?
          OR p.sku_code LIKE ?
          OR p.category_name LIKE ?
          OR p.subcategory_name LIKE ?
          OR p.brand_name LIKE ?
        )
      `;

      const keyword = `%${search}%`;

      params.push(
        keyword,
        keyword,
        keyword,
        keyword,
        keyword
      );
    }

    if (category) {
      sql += ` AND p.category_name = ? `;
      params.push(category);
    }

    sql += ` ORDER BY p.id DESC `;

    const [products] = await pool.query(sql, params);

    return res.json({
      success: true,
      count: products.length,
      products
    });

  } catch (error) {
    console.error("Seller master catalog error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch master product catalog"
    });
  }
});

// ======================================================
// 2. REQUEST MASTER PRODUCT
// POST /api/seller-products/requests
// ======================================================

router.post("/requests", authenticateSeller, async (req, res) => {
  try {
    const productId = req.body.product_id;
    const quantity = Number(req.body.requested_quantity || 1);
    const message = String(req.body.seller_message || "").trim();

    if (!validId(productId)) {
      return res.status(400).json({
        success: false,
        message: "Valid product ID is required"
      });
    }

    if (!Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid requested quantity"
      });
    }

    if (message.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Message cannot exceed 2000 characters"
      });
    }

    const [products] = await pool.query(
      `SELECT id, product_name, product_status
       FROM products
       WHERE id = ?
       LIMIT 1`,
      [productId]
    );

    if (!products.length || products[0].product_status !== "active") {
      return res.status(404).json({
        success: false,
        message: "Product is not available in master catalog"
      });
    }

    const [assigned] = await pool.query(
      `SELECT id
       FROM seller_product_assignments
       WHERE seller_id = ?
         AND product_id = ?
         AND status = 'active'
       LIMIT 1`,
      [req.sellerId, productId]
    );

    if (assigned.length) {
      return res.status(409).json({
        success: false,
        message: "This product is already assigned to your account"
      });
    }

    const [pending] = await pool.query(
      `SELECT id
       FROM seller_product_requests
       WHERE seller_id = ?
         AND product_id = ?
         AND status = 'pending'
       LIMIT 1`,
      [req.sellerId, productId]
    );

    if (pending.length) {
      return res.status(409).json({
        success: false,
        message: "You already have a pending request for this product"
      });
    }

    const [result] = await pool.query(
      `INSERT INTO seller_product_requests
       (
         seller_id,
         product_id,
         requested_quantity,
         seller_message,
         status
       )
       VALUES (?, ?, ?, ?, 'pending')`,
      [
        req.sellerId,
        productId,
        quantity,
        message || null
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Product request submitted successfully",
      request_id: result.insertId
    });

  } catch (error) {
    console.error("Seller product request error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not submit product request"
    });
  }
});

// ======================================================
// 3. GET SELLER'S PRODUCT REQUESTS
// GET /api/seller-products/requests
// ======================================================

router.get("/requests", authenticateSeller, async (req, res) => {
  try {
    const [requests] = await pool.query(
      `SELECT
         r.id AS request_id,
         r.product_id,
         r.requested_quantity,
         r.seller_message,
         r.status AS request_status,
         r.admin_remarks,
         r.reviewed_at,
         r.created_at,

         p.product_name,
         p.sku_code,
         p.category_name,
         p.subcategory_name,
         p.product_image,
         p.price,
         p.wholesale_price

       FROM seller_product_requests r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.seller_id = ?
       ORDER BY r.id DESC`,
      [req.sellerId]
    );

    return res.json({
      success: true,
      count: requests.length,
      requests
    });

  } catch (error) {
    console.error("Get seller requests error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch product requests"
    });
  }
});

// ======================================================
// 4. GET ADMIN-ASSIGNED PRODUCTS
// GET /api/seller-products/assigned
// ======================================================

router.get("/assigned", authenticateSeller, async (req, res) => {
  try {
    const [products] = await pool.query(
      `SELECT
         a.id AS assignment_id,
         a.seller_id,
         a.product_id,
         a.product_name,
         a.sku,
         a.category_name,
         a.subcategory_name,
         a.product_image,
         a.wholesale_price,
         a.selling_price,
         a.quantity,
         a.status,
         a.source_request_id,
         a.created_at,
         a.updated_at
       FROM seller_product_assignments a
       WHERE a.seller_id = ?
         AND a.status = 'active'
       ORDER BY a.id DESC`,
      [req.sellerId]
    );

    return res.json({
      success: true,
      count: products.length,
      products,
    });

  } catch (error) {
    console.error("Get assigned products error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch assigned products",
    });
  }
});

// ======================================================
// 5. PURCHASE ASSIGNED PRODUCT USING WALLET
// POST /api/seller-products/purchase-with-wallet
//
// Body:
// {
//   "assignment_id": 10,
//   "quantity": 2
// }
//
// Wallet debit + assignment quantity update + transaction
// entry are handled in one database transaction.
//
// ======================================================
// 5. PURCHASE ASSIGNED PRODUCT USING WALLET
// POST /api/seller-products/purchase-with-wallet
// ======================================================

router.post(
  "/purchase-with-wallet",
  authenticateSeller,
  async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
      const assignmentId = req.body.assignment_id;
      const purchaseQuantity = Number(req.body.quantity || 1);

      if (!validId(assignmentId)) {
        return res.status(400).json({
          success: false,
          message: "Valid assignment ID is required",
        });
      }

      if (
        !Number.isSafeInteger(purchaseQuantity) ||
        purchaseQuantity <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Enter valid purchase quantity",
        });
      }

      connection = await pool.getConnection();

      await connection.beginTransaction();
      transactionStarted = true;

      // 1. Check assigned product
      const [assignments] = await connection.query(
        `SELECT
           id,
           seller_id,
           product_id,
           product_name,
           sku,
           wholesale_price,
           quantity,
           status
         FROM seller_product_assignments
         WHERE id = ?
           AND seller_id = ?
         LIMIT 1
         FOR UPDATE`,
        [assignmentId, req.sellerId]
      );

      if (!assignments.length) {
        const error = new Error("Assigned product not found");
        error.statusCode = 404;
        throw error;
      }

      const product = assignments[0];

      if (product.status !== "active") {
        const error = new Error("Product is not active");
        error.statusCode = 400;
        throw error;
      }

      const availableQuantity = Number(product.quantity);
      const unitPricePaise = Math.round(
        Number(product.wholesale_price) * 100
      );

      if (
        !Number.isSafeInteger(availableQuantity) ||
        availableQuantity < 0 ||
        !Number.isSafeInteger(unitPricePaise) ||
        unitPricePaise <= 0
      ) {
        throw new Error("Invalid product price or quantity");
      }

      if (purchaseQuantity > availableQuantity) {
        const error = new Error(
          "Insufficient assigned product quantity"
        );
        error.statusCode = 400;
        throw error;
      }

      // 2. Calculate total amount
      const totalAmountPaise =
        unitPricePaise * purchaseQuantity;

      if (!Number.isSafeInteger(totalAmountPaise)) {
        throw new Error("Invalid purchase amount");
      }

      const totalAmount =
        (totalAmountPaise / 100).toFixed(2);

      // 3. Lock wallet
      const [wallets] = await connection.query(
        `SELECT id, balance, currency, status
         FROM seller_wallet
         WHERE seller_id = ?
         LIMIT 1
         FOR UPDATE`,
        [req.sellerId]
      );

      if (!wallets.length) {
        const error = new Error("Wallet not found");
        error.statusCode = 404;
        throw error;
      }

      const wallet = wallets[0];

      if (wallet.status !== "active") {
        const error = new Error("Wallet is blocked");
        error.statusCode = 400;
        throw error;
      }

      if (String(wallet.currency).toUpperCase() !== "INR") {
        const error = new Error("Invalid wallet currency");
        error.statusCode = 400;
        throw error;
      }

      const balancePaise = Math.round(
        Number(wallet.balance) * 100
      );

      if (
        !Number.isSafeInteger(balancePaise) ||
        balancePaise < 0
      ) {
        throw new Error("Invalid wallet balance");
      }

      // 4. Check sufficient balance
      if (balancePaise < totalAmountPaise) {
        const error = new Error("Insufficient wallet balance");
        error.statusCode = 400;
        error.required_amount = totalAmount;
        error.wallet_balance =
          (balancePaise / 100).toFixed(2);
        throw error;
      }

      const balanceBefore =
        (balancePaise / 100).toFixed(2);

      const balanceAfter =
        ((balancePaise - totalAmountPaise) / 100).toFixed(2);

      // 5. Deduct wallet amount
      const [walletUpdate] = await connection.query(
        `UPDATE seller_wallet
         SET balance = ?
         WHERE id = ?
           AND seller_id = ?
           AND status = 'active'
           AND balance >= ?`,
        [
          balanceAfter,
          wallet.id,
          req.sellerId,
          totalAmount,
        ]
      );

      if (!walletUpdate.affectedRows) {
        throw new Error("Wallet deduction failed");
      }

      // 6. Reduce assigned quantity
      const [quantityUpdate] = await connection.query(
        `UPDATE seller_product_assignments
         SET quantity = quantity - ?,
             updated_at = NOW()
         WHERE id = ?
           AND seller_id = ?
           AND status = 'active'
           AND quantity >= ?`,
        [
          purchaseQuantity,
          assignmentId,
          req.sellerId,
          purchaseQuantity,
        ]
      );

      if (!quantityUpdate.affectedRows) {
        throw new Error("Product quantity update failed");
      }

      // 7. Save wallet transaction
      const reason =
        `Product purchase: ${product.product_name}` +
        ` | SKU: ${product.sku || "N/A"}` +
        ` | Quantity: ${purchaseQuantity}`;

      const [transactionResult] = await connection.query(
        `INSERT INTO seller_transactions
        (
          seller_id,
          wallet_id,
          transaction_type,
          amount,
          reason,
          reference_type,
          reference_id,
          payment_id,
          balance_before,
          balance_after,
          status,
          created_at
        )
        VALUES (?, ?, 'debit', ?, ?, 'product_purchase',
                ?, NULL, ?, ?, 'success', NOW())`,
        [
          req.sellerId,
          wallet.id,
          totalAmount,
          reason,
          assignmentId,
          balanceBefore,
          balanceAfter,
        ]
      );

      // 8. Commit
      await connection.commit();
      transactionStarted = false;

      return res.status(200).json({
        success: true,
        message: "Product purchased successfully",

        purchase: {
          transaction_id: transactionResult.insertId,
          assignment_id: Number(assignmentId),
          product_id: product.product_id,
          product_name: product.product_name,
          sku: product.sku,
          quantity: purchaseQuantity,
          unit_price: (unitPricePaise / 100).toFixed(2),
          total_amount: totalAmount,
          currency: "INR",
        },

        wallet: {
          wallet_id: wallet.id,
          balance_before: balanceBefore,
          amount_deducted: totalAmount,
          balance_after: balanceAfter,
        },

        remaining_quantity:
          availableQuantity - purchaseQuantity,
      });

    } catch (error) {
      if (connection && transactionStarted) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          console.error(
            "Wallet rollback error:",
            rollbackError
          );
        }
      }

      console.error(
        "Product wallet purchase error:",
        error
      );

      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.message || "Product purchase failed",

        ...(error.required_amount
          ? { required_amount: error.required_amount }
          : {}),

        ...(error.wallet_balance
          ? { wallet_balance: error.wallet_balance }
          : {}),
      });

    } finally {
      if (connection) {
        connection.release();
      }
    }
  }
);

router.get("/:id", authenticateSeller, async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const [products] = await pool.query(
      `SELECT *
       FROM ${TABLE}
       WHERE id = ? AND seller_id = ?
       LIMIT 1`,
      [req.params.id, req.sellerId]
    );

    if (!products.length) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    return res.json({
      success: true,
      product: products[0],
    });

  } catch (error) {
    console.error("Get single product error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch product",
    });
  }
});

module.exports = router;
