
const express = require("express");
const router = express.Router();
const crypto = require("crypto");
const pool = require("./pool");

const LABELS_URL = "https://labels.shipglobal.in/api/v1";

// ======================================================
// SELLER AUTHENTICATION
// ======================================================
async function sellerAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(401).json({
        success: false,
        message: "Seller login required",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const [sessions] = await pool.query(
      `SELECT seller_id
       FROM seller_login_sessions
       WHERE session_token = ?
         AND status = 'active'
         AND expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    if (!sessions.length) {
      return res.status(401).json({
        success: false,
        message: "Session expired. Please login again.",
      });
    }

    req.sellerId = Number(sessions[0].seller_id);
    next();
  } catch (error) {
    console.error("[SHIPGLOBAL SELLER AUTH]", error);
    return res.status(500).json({
      success: false,
      message: "Seller authentication failed",
    });
  }
}

// All routes require Dropshy Seller login.
router.use(sellerAuth);

// ======================================================
// HELPERS
// ======================================================
async function readResponse(response) {
  const text = await response.text();

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function getPortalToken(req) {
  return String(req.headers["x-shipglobal-token"] || "").trim();
}

function validObject(value) {
  return value &&
    typeof value === "object" &&
    !Array.isArray(value);
}

async function getSellerOrder(sellerId, orderId) {
  const [rows] = await pool.query(
    `SELECT id, seller_id, order_no
     FROM orders
     WHERE id = ? AND seller_id = ?
     LIMIT 1`,
    [orderId, sellerId]
  );

  return rows[0] || null;
}

async function getSellerShipment(sellerId, orderId) {
  const [rows] = await pool.query(
    `SELECT *
     FROM shipglobal_shipments
     WHERE seller_id = ? AND order_id = ?
     LIMIT 1`,
    [sellerId, orderId]
  );

  return rows[0] || null;
}

// ======================================================
// LABEL PORTAL LOGIN
// POST /api/shipglobal/labels/login
// ======================================================
router.post("/labels/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "ShipGlobal email and password are required",
      });
    }

    const response = await fetch(
      `${LABELS_URL}/customers.php`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: String(email).trim(),
          password: String(password),
        }),
      }
    );

    const data = await readResponse(response);

    return res.status(response.status).json(data);
  } catch (error) {
    console.error("[SHIPGLOBAL LOGIN]", error);

    return res.status(500).json({
      success: false,
      message: "Unable to login to ShipGlobal Label Portal",
    });
  }
});

// ======================================================
// ADD SHIPMENT ORDER
// POST /api/shipglobal/labels/addOrder
//
// Header:
// Authorization: Bearer DROPSHY_SELLER_TOKEN
// x-shipglobal-token: SHIPGLOBAL_PORTAL_TOKEN
//
// Body:
// {
//   "order_id": 123,
//   "invoice_no": "...",
//   "invoice_date": "...",
//   "order_reference": "...",
//   "service": "...",
//   "package_weight": "...",
//   "package_length": "...",
//   "package_breadth": "...",
//   "package_height": "...",
//   "currency_code": "...",
//   "vendor_order_items": []
// }
// ======================================================
router.post("/labels/addOrder", async (req, res) => {
  try {
    const sellerId = req.sellerId;
    const payload = { ...req.body };
    const orderId = Number(payload.order_id);
    const portalToken = getPortalToken(req);

    delete payload.order_id;

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Valid order_id is required",
      });
    }

    if (!portalToken) {
      return res.status(401).json({
        success: false,
        message: "ShipGlobal Label Portal token is required in x-shipglobal-token header",
      });
    }

    const requiredFields = [
      "invoice_no",
      "invoice_date",
      "order_reference",
      "service",
      "package_weight",
      "package_length",
      "package_breadth",
      "package_height",
      "currency_code",
    ];

    const missing = requiredFields.filter(
      (field) =>
        payload[field] === undefined ||
        payload[field] === null ||
        String(payload[field]).trim() === ""
    );

    if (
      missing.length ||
      !Array.isArray(payload.vendor_order_items) ||
      payload.vendor_order_items.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Required ShipGlobal order details are missing",
        missing_fields: missing,
      });
    }

    const order = await getSellerOrder(sellerId, orderId);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found for this seller",
      });
    }

    const response = await fetch(
      `${LABELS_URL}/addOrder.php`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${portalToken}`,
        },
        body: JSON.stringify(payload),
      }
    );

    const data = await readResponse(response);

    await pool.query(
      `INSERT INTO shipglobal_shipments
       (
         seller_id,
         order_id,
         provider,
         order_reference,
         invoice_no,
         service,
         shipment_status,
         request_payload,
         response_payload
       )
       VALUES (?, ?, 'shipglobal_labels', ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         order_reference = VALUES(order_reference),
         invoice_no = VALUES(invoice_no),
         service = VALUES(service),
         shipment_status = VALUES(shipment_status),
         request_payload = VALUES(request_payload),
         response_payload = VALUES(response_payload),
         updated_at = CURRENT_TIMESTAMP`,
      [
        sellerId,
        orderId,
        String(payload.order_reference),
        String(payload.invoice_no),
        String(payload.service),
        response.ok ? "submitted" : "failed",
        JSON.stringify(payload),
        JSON.stringify(data),
      ]
    );

    return res.status(response.status).json({
      success: response.ok,
      message: response.ok
        ? "ShipGlobal order request completed"
        : "ShipGlobal rejected the order request",
      data,
    });
  } catch (error) {
    console.error("[SHIPGLOBAL ADD ORDER]", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create ShipGlobal shipment",
    });
  }
});

// ======================================================
// PROCESS DESTINATION
// POST /api/shipglobal/labels/processDestination
// ======================================================
router.post("/labels/processDestination", async (req, res) => {
  try {
    const sellerId = req.sellerId;
    const {
      service,
      order_reference_numbers,
      manifest_code,
    } = req.body || {};

    const portalToken = getPortalToken(req);

    if (!portalToken) {
      return res.status(401).json({
        success: false,
        message: "ShipGlobal Label Portal token is required",
      });
    }

    if (
      !service ||
      !manifest_code ||
      !Array.isArray(order_reference_numbers) ||
      order_reference_numbers.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "service, order_reference_numbers and manifest_code are required",
      });
    }

    const references = order_reference_numbers.map((item) =>
      String(item).trim()
    );

    if (references.some((item) => !item)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order reference",
      });
    }

    const placeholders = references.map(() => "?").join(",");

    const [shipments] = await pool.query(
      `SELECT id, order_id, order_reference
       FROM shipglobal_shipments
       WHERE seller_id = ?
         AND order_reference IN (${placeholders})`,
      [sellerId, ...references]
    );

    if (shipments.length !== references.length) {
      return res.status(403).json({
        success: false,
        message: "One or more shipment references do not belong to this seller",
      });
    }

    const response = await fetch(
      `${LABELS_URL}/processDestination.php`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${portalToken}`,
        },
        body: JSON.stringify({
          service,
          order_reference_numbers: references,
          manifest_code,
        }),
      }
    );

    const data = await readResponse(response);

    if (response.ok) {
      await pool.query(
        `UPDATE shipglobal_shipments
         SET manifest_code = ?,
             shipment_status = 'processed',
             response_payload = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE seller_id = ?
           AND order_reference IN (${placeholders})`,
        [
          String(manifest_code),
          JSON.stringify(data),
          sellerId,
          ...references,
        ]
      );
    }

    return res.status(response.status).json({
      success: response.ok,
      data,
    });
  } catch (error) {
    console.error("[SHIPGLOBAL PROCESS DESTINATION]", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process ShipGlobal destination",
    });
  }
});

// ======================================================
// DOWNLOAD LABEL
// POST /api/shipglobal/labels/downloadLabel
// ======================================================
router.post("/labels/downloadLabel", async (req, res) => {
  try {
    const sellerId = req.sellerId;
    const { order_reference, invoice_no } = req.body || {};
    const portalToken = getPortalToken(req);

    if (!portalToken) {
      return res.status(401).json({
        success: false,
        message: "ShipGlobal Label Portal token is required",
      });
    }

    if (!order_reference || !invoice_no) {
      return res.status(400).json({
        success: false,
        message: "order_reference and invoice_no are required",
      });
    }

    const [rows] = await pool.query(
      `SELECT id
       FROM shipglobal_shipments
       WHERE seller_id = ?
         AND order_reference = ?
         AND invoice_no = ?
       LIMIT 1`,
      [
        sellerId,
        String(order_reference),
        String(invoice_no),
      ]
    );

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        message: "Shipment not found for this seller",
      });
    }

    const response = await fetch(
      `${LABELS_URL}/addOrder.php?download=true`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "*/*",
          Authorization: `Bearer ${portalToken}`,
        },
        body: JSON.stringify({
          order_reference,
          invoice_no,
        }),
      }
    );

    const contentType =
      response.headers.get("content-type") ||
      "application/octet-stream";

    const buffer = Buffer.from(await response.arrayBuffer());

    res.status(response.status);
    res.setHeader("Content-Type", contentType);

    if (response.ok && !contentType.includes("json")) {
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="shipglobal-label"'
      );
    }

    return res.send(buffer);
  } catch (error) {
    console.error("[SHIPGLOBAL DOWNLOAD LABEL]", error);

    return res.status(500).json({
      success: false,
      message: "Unable to download ShipGlobal label",
    });
  }
});

// ======================================================
// GET SELLER SHIPMENTS
// GET /api/shipglobal/shipments
// ======================================================
router.get("/shipments", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         id,
         order_id,
         provider,
         order_reference,
         invoice_no,
         service,
         manifest_code,
         shipment_status,
         tracking_number,
         label_url,
         created_at,
         updated_at
       FROM shipglobal_shipments
       WHERE seller_id = ?
       ORDER BY id DESC`,
      [req.sellerId]
    );

    return res.json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (error) {
    console.error("[SHIPGLOBAL SHIPMENTS]", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load seller shipments",
    });
  }
});

// ======================================================
// GET SHIPMENT BY ORDER ID
// GET /api/shipglobal/shipments/:orderId
// ======================================================
router.get("/shipments/:orderId", async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    const shipment = await getSellerShipment(
      req.sellerId,
      orderId
    );

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: "Shipment not found",
      });
    }

    return res.json({
      success: true,
      data: shipment,
    });
  } catch (error) {
    console.error("[SHIPGLOBAL SHIPMENT DETAIL]", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load shipment details",
    });
  }
});

module.exports = router;
