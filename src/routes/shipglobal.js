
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

router.use(sellerAuth);

// ======================================================
// HELPERS
// ======================================================

async function readResponse(response) {
  const responseText = await response.text();

  try {
    return JSON.parse(responseText);
  } catch {
    return {
      message: responseText,
    };
  }
}

function getPortalToken(req) {
  return String(
    req.headers["x-shipglobal-token"] || ""
  ).trim();
}

function isProviderSuccess(httpResponse, data) {
  if (!httpResponse.ok) {
    return false;
  }

  if (data && typeof data === "object") {
    if (data.success === false || data.success === 0) {
      return false;
    }

    if (data.status === false || data.status === 0) {
      return false;
    }

    const status = String(data.status || "").toLowerCase();

    if (
      ["error", "failed", "failure", "rejected"].includes(status)
    ) {
      return false;
    }
  }

  return true;
}

// ======================================================
// FIND NESTED RESPONSE VALUES
// ======================================================

function findResponseValue(data, possibleKeys) {
  if (!data || typeof data !== "object") {
    return null;
  }

  for (const possibleKey of possibleKeys) {
    const foundKey = Object.keys(data).find(
      (key) => key.toLowerCase() === possibleKey.toLowerCase()
    );

    if (
      foundKey &&
      data[foundKey] !== null &&
      data[foundKey] !== ""
    ) {
      const value = data[foundKey];

      if (typeof value !== "object") {
        return String(value);
      }
    }
  }

  for (const value of Object.values(data)) {
    if (value && typeof value === "object") {
      const found = findResponseValue(value, possibleKeys);

      if (found) {
        return found;
      }
    }
  }

  return null;
}

function extractShipmentDetails(data) {
  return {
    trackingNumber: findResponseValue(data, [
      "tracking_number",
      "trackingNumber",
      "waybill_number",
      "waybill",
      "awb",
      "awb_number",
      "awb_no",
      "tracking_no",
    ]),

    labelUrl: findResponseValue(data, [
      "label_url",
      "labelUrl",
      "label_link",
      "label",
      "pdf_url",
      "download_url",
      "download_link",
    ]),

    manifestCode: findResponseValue(data, [
      "manifest_code",
      "manifestCode",
    ]),
  };
}

// ======================================================
// GET SELLER ORDER
// ======================================================

async function getSellerOrder(sellerId, orderId) {
  const [rows] = await pool.query(
    `SELECT id, seller_id, order_no, status
     FROM orders
     WHERE id = ? AND seller_id = ?
     LIMIT 1`,
    [orderId, sellerId]
  );

  return rows[0] || null;
}

// ======================================================
// SAVE / UPDATE SHIPMENT
// ======================================================

async function saveShipment({
  sellerId,
  orderId,
  orderReference,
  invoiceNo,
  service,
  shipmentStatus,
  trackingNumber,
  labelUrl,
  manifestCode,
  requestPayload,
  responsePayload,
}) {
  const [existingRows] = await pool.query(
    `SELECT id
     FROM shipglobal_shipments
     WHERE seller_id = ?
       AND order_id = ?
     ORDER BY id DESC
     LIMIT 1`,
    [sellerId, orderId]
  );

  const requestJSON = JSON.stringify(requestPayload);
  const responseJSON = JSON.stringify(responsePayload);

  if (existingRows.length) {
    const shipmentId = existingRows[0].id;

    await pool.query(
      `UPDATE shipglobal_shipments
       SET provider = 'shipglobal_labels',
           order_reference = ?,
           invoice_no = ?,
           service = ?,
           shipment_status = ?,
           tracking_number = COALESCE(?, tracking_number),
           label_url = COALESCE(?, label_url),
           manifest_code = COALESCE(?, manifest_code),
           request_payload = ?,
           response_payload = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?
         AND seller_id = ?`,
      [
        orderReference,
        invoiceNo,
        service,
        shipmentStatus,
        trackingNumber,
        labelUrl,
        manifestCode,
        requestJSON,
        responseJSON,
        shipmentId,
        sellerId,
      ]
    );

    return shipmentId;
  }

  const [result] = await pool.query(
    `INSERT INTO shipglobal_shipments
    (
      seller_id,
      order_id,
      provider,
      order_reference,
      invoice_no,
      service,
      shipment_status,
      tracking_number,
      label_url,
      manifest_code,
      request_payload,
      response_payload
    )
    VALUES (?, ?, 'shipglobal_labels', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sellerId,
      orderId,
      orderReference,
      invoiceNo,
      service,
      shipmentStatus,
      trackingNumber,
      labelUrl,
      manifestCode,
      requestJSON,
      responseJSON,
    ]
  );

  return result.insertId;
}

// ======================================================
// GET SELLER SHIPMENT
// IMPORTANT: FIRST SEARCH BY orders.id
// ======================================================

async function getSellerShipment(sellerId, id) {
  // Orders.jsx sends orders.id.
  // So search order_id first.

  const [orderRows] = await pool.query(
    `SELECT *
     FROM shipglobal_shipments
     WHERE order_id = ?
       AND seller_id = ?
     ORDER BY id DESC
     LIMIT 1`,
    [id, sellerId]
  );

  if (orderRows.length) {
    return orderRows[0];
  }

  // Fallback: search by shipment table primary ID.

  const [shipmentRows] = await pool.query(
    `SELECT *
     FROM shipglobal_shipments
     WHERE id = ?
       AND seller_id = ?
     LIMIT 1`,
    [id, sellerId]
  );

  return shipmentRows[0] || null;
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

    const response = await fetch(`${LABELS_URL}/customers.php`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: String(email).trim(),
        password: String(password),
      }),
    });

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

    const response = await fetch(`${LABELS_URL}/addOrder.php`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${portalToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await readResponse(response);
    const successful = isProviderSuccess(response, data);
    const details = extractShipmentDetails(data);

    const shipmentId = await saveShipment({
      sellerId,
      orderId,
      orderReference: String(payload.order_reference),
      invoiceNo: String(payload.invoice_no),
      service: String(payload.service),
      shipmentStatus: successful ? "submitted" : "failed",
      trackingNumber: details.trackingNumber,
      labelUrl: details.labelUrl,
      manifestCode: details.manifestCode,
      requestPayload: payload,
      responsePayload: data,
    });

    console.log("[SHIPGLOBAL ADD ORDER RESULT]", {
      sellerId,
      orderId,
      shipmentId,
      successful,
      trackingNumber: details.trackingNumber,
    });

    return res.status(response.status).json({
      success: successful,
      message: successful
        ? "ShipGlobal order submitted and saved successfully"
        : "ShipGlobal rejected the order request",
      shipment_id: shipmentId,
      order_id: orderId,
      data,
    });
  } catch (error) {
    console.error("[SHIPGLOBAL ADD ORDER]", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create ShipGlobal shipment",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : undefined,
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
      `SELECT id
       FROM shipglobal_shipments
       WHERE seller_id = ?
         AND order_reference IN (${placeholders})`,
      [sellerId, ...references]
    );

    const foundReferences = new Set(
      shipments.map((item) => Number(item.id))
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
    const successful = isProviderSuccess(response, data);

    if (successful) {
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
      success: successful,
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
// GET SHIPMENT DETAIL
// GET /api/shipglobal/shipments/:id
// ======================================================

router.get("/shipments/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid shipment ID",
      });
    }

    const shipment = await getSellerShipment(
      req.sellerId,
      id
    );

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: "Shipment not found for this seller",
        searched_id: id,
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
