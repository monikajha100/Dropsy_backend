
const express = require("express");
const router = express.Router();
const crypto = require("crypto");
const pool = require("../config/database");
const logger = require("../config/logger");

// ======================================================
// SHIPGLOBAL CONFIGURATION
// ======================================================


const API_URL = (
  process.env.SHIPGLOBAL_API_URL ||
  process.env.SHIPGLOBAL_BASE_URL ||
  "https://app.shipglobal.in/apiv1"
).replace(/\/+$/, "");

const API_USERNAME =
  process.env.SHIPGLOBAL_API_USERNAME ||
  process.env.SHIPGLOBAL_USERNAME ||
  "";

const API_PASSWORD =
  process.env.SHIPGLOBAL_API_PASSWORD ||
  process.env.SHIPGLOBAL_PASSWORD ||
  "";


// ======================================================
// HELPERS
// ======================================================

function text(value) {
  return value === undefined || value === null
    ? ""
    : String(value).trim();
}

function getCountryCode(country) {
  const value = text(country).toUpperCase();

  const countries = {
    INDIA: "IN",
    "UNITED STATES": "US",
    "UNITED STATES OF AMERICA": "US",
    USA: "US",
    UK: "GB",
    "UNITED KINGDOM": "GB",
    CANADA: "CA",
    AUSTRALIA: "AU",
    UAE: "AE",
    "UNITED ARAB EMIRATES": "AE",
    SINGAPORE: "SG",
    GERMANY: "DE",
    FRANCE: "FR",
    "NEW ZEALAND": "NZ",
    JAPAN: "JP",
  };

  return countries[value] || value;
}

function formatDate(value) {
  if (!value) return new Date().toISOString().slice(0, 10);

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }

  return date.toISOString().slice(0, 10);
}

function splitName(name) {
  const parts = text(name).split(/\s+/).filter(Boolean);

  return {
    firstName: parts[0] || "",
    lastName: parts.slice(1).join(" ") || "",
  };
}

function getShipmentType(country) {
  return country === "IN" ? "National" : "International";
}

function getProviderSuccess(response, data) {
  if (!response.ok || !data || typeof data !== "object") {
    return false;
  }

  if (data.success === false || data.status === "failed") {
    return false;
  }

  const status = text(data.status).toLowerCase();

  const tracking =
    data.waybill_number ||
    data.tracking_number ||
    data.data?.waybill_number ||
    data.data?.tracking_number;

  return (
    data.success === true ||
    ["success", "created", "booked", "accepted"].includes(status) ||
    Boolean(tracking)
  );
}

function getProviderValue(data, keys) {
  for (const key of keys) {
    if (data?.[key] !== undefined && data[key] !== null) {
      return data[key];
    }

    if (
      data?.data?.[key] !== undefined &&
      data.data[key] !== null
    ) {
      return data.data[key];
    }
  }

  return null;
}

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
        message: "Valid seller login token required",
      });
    }

    const hash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const [rows] = await pool.query(
      `SELECT seller_id
       FROM seller_login_sessions
       WHERE session_token = ?
         AND status = 'active'
         AND expires_at > NOW()
       LIMIT 1`,
      [hash]
    );

    if (!rows.length) {
      return res.status(401).json({
        success: false,
        message: "Seller login required",
      });
    }

    req.sellerId = rows[0].seller_id;
    next();
  } catch (error) {
    logger.error({ err: error }, "Courier seller authentication failed");

    return res.status(500).json({
      success: false,
      message: "Seller authentication failed",
    });
  }
}

router.use(sellerAuth);

// ======================================================
// WAREHOUSE FETCH
// ======================================================

async function getSellerWarehouse(sellerId, warehouseId) {
  let rows = [];

  if (warehouseId) {
    [rows] = await pool.query(
      `SELECT *
       FROM seller_warehouses
       WHERE id = ?
         AND seller_id = ?
         AND status = 'active'
       LIMIT 1`,
      [warehouseId, sellerId]
    );
  }

  // Fallback for old orders without warehouse_id
  if (!rows.length) {
    [rows] = await pool.query(
      `SELECT *
       FROM seller_warehouses
       WHERE seller_id = ?
         AND status = 'active'
       ORDER BY is_default DESC, id DESC
       LIMIT 1`,
      [sellerId]
    );
  }

  return rows[0] || null;
}

// ======================================================
// SHIPGLOBAL RATES
// GET /api/couriers/rates
// ======================================================

router.get("/rates", async (req, res) => {
  try {
    const { weight, country, postcode } = req.query;

    if (
      !weight ||
      !country ||
      !postcode ||
      !Number.isFinite(Number(weight)) ||
      Number(weight) <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid weight, country and postcode required",
      });
    }

    const countryCode = getCountryCode(country);

    if (!/^[A-Z]{2}$/.test(countryCode)) {
      return res.status(400).json({
        success: false,
        message: "Valid 2-letter country ISO code required",
      });
    }

    // Rates authentication is kept separate from booking.
    if (!API_USERNAME || !API_PASSWORD) {
      return res.status(500).json({
        success: false,
        message: "ShipGlobal rate API credentials are not configured",
      });
    }

    const payload = {
      package_weight: String(weight),
      country_iso_code_2: countryCode,
      postcode: text(postcode),
    };

    const response = await fetch(
      `${API_URL}/rates/calculate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization:
            "Basic " +
            Buffer.from(
              `${API_USERNAME}:${API_PASSWORD}`
            ).toString("base64"),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      }
    );

    const rawResponse = await response.text();

let data = {};

try {
  data = JSON.parse(rawResponse);
} catch {
  data = { rawResponse };
}

logger.info(
  {
    httpStatus: response.status,
    serviceCount: Array.isArray(data.services) ? data.services.length : 0
  },
  "ShipGlobal rate response received"
);

    if (!response.ok || data.success === false) {
      logger.error(
        { httpStatus: response.status },
        "ShipGlobal rate API request failed"
      );

      return res.status(502).json({
        success: false,
        message:
          data.message ||
          `ShipGlobal rate API error (${response.status})`,
      });
    }

    const services = Array.isArray(data.services)
      ? data.services
      : [];

    const billedWeight =
      data.billed_weight_unit === "GM"
        ? Number(data.billed_weight || 0) / 1000
        : Number(data.billed_weight || weight);

    const couriers = services.map((service, index) => ({
      id: String(service.title || index),
      name: service.title || "ShipGlobal Courier",
      service: getShipmentType(countryCode),
      eta: service.transit_time || "Not available",
      weight: billedWeight,
      charge: Number(service.subtotal_fee || 0),
      currency: data.currency || "INR",
    }));

    return res.json({
      success: true,
      shipmentType: getShipmentType(countryCode),
      country: countryCode,
      couriers,
      total: couriers.length,
      providerResponse: data,
    });
  } catch (error) {
    logger.error({ err: error }, "Fetching ShipGlobal rates failed");

    return res.status(500).json({
      success: false,
      message: "ShipGlobal rates could not be fetched",
    });
  }
});

// ======================================================
// CONNECTION STATUS
// GET /api/couriers/status
// ======================================================

router.get("/status", async (req, res) => {
  return res.json({
    success: true,
    message: "Courier route working",
    sellerId: req.sellerId,
    shipglobalConfigured: Boolean(API_URL),
    rateCredentialsConfigured: Boolean(
      API_USERNAME && API_PASSWORD
    ),
    bookingEndpoint: `${API_URL}/order/add`,
  });
});

// ======================================================
// SHIPGLOBAL BOOKING
// POST /api/couriers/assign
// ======================================================

router.post("/assign", async (req, res) => {
  let orderId;

  try {
    orderId = Number(req.body.orderId);

    const shipment = req.body.shipment || {};

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Valid orderId required",
      });
    }

    // --------------------------------------------------
    // 1. FETCH SELLER'S ORDER
    // --------------------------------------------------

    const [orders] = await pool.query(
      `SELECT *
       FROM orders
       WHERE id = ?
         AND seller_id = ?
       LIMIT 1`,
      [orderId, req.sellerId]
    );

    if (!orders.length) {
      return res.status(404).json({
        success: false,
        message: "Order not found for this seller",
      });
    }

    const order = orders[0];

    // --------------------------------------------------
    // 2. FETCH PICKUP WAREHOUSE
    // --------------------------------------------------

    const warehouse = await getSellerWarehouse(
      req.sellerId,
      order.warehouse_id
    );

    if (!warehouse) {
      return res.status(400).json({
        success: false,
        message: "Active seller pickup warehouse not found",
      });
    }

    // --------------------------------------------------
    // 3. PREVENT DUPLICATE BOOKING
    // --------------------------------------------------

    const [existing] = await pool.query(
      `SELECT id, tracking_number, label_url, shipment_status
       FROM shipglobal_shipments
       WHERE seller_id = ?
         AND order_id = ?
         AND provider = 'ShipGlobal'
         AND shipment_status = 'booked'
       LIMIT 1`,
      [req.sellerId, orderId]
    );

    if (existing.length) {
      return res.status(409).json({
        success: false,
        message: "This order is already booked with ShipGlobal",
        shipment: existing[0],
      });
    }

    // --------------------------------------------------
    // 4. CUSTOMER DELIVERY DETAILS
    // --------------------------------------------------

    const name = splitName(order.customer_name);

    const countryCode = getCountryCode(
      shipment.customer_shipping_country_code ||
      order.customer_country
    );

    if (!/^[A-Z]{2}$/.test(countryCode)) {
      return res.status(400).json({
        success: false,
        message:
          "Customer country ISO code missing. International order mein correct country select karein.",
      });
    }

    const customerAddress =
      text(order.customer_address);

    const customerCity =
      text(order.customer_city);

    const customerPincode =
      text(order.customer_pincode);

    const customerPhone =
      text(order.customer_phone);

    if (
      !customerAddress ||
      !customerCity ||
      !customerPincode ||
      !customerPhone
    ) {
      return res.status(400).json({
        success: false,
        message: "Customer delivery address details incomplete",
      });
    }

    // --------------------------------------------------
    // 5. PRODUCT ITEMS
    // --------------------------------------------------

    const [dbItems] = await pool.query(
      `SELECT
          product_name,
          sku,
          quantity,
          price,
          total_amount
       FROM order_items
       WHERE order_id = ?
       ORDER BY id ASC`,
      [orderId]
    );

    let vendorItems = [];

    if (dbItems.length) {
      vendorItems = dbItems.map((item) => ({
        vendor_order_item_name: text(item.product_name),
        vendor_order_item_sku: text(item.sku),
        vendor_order_item_quantity: String(item.quantity || 1),
        vendor_order_item_unit_price: String(
          Number(item.price || 0)
        ),
        vendor_order_item_hsn: text(
          shipment.hsn_code || ""
        ),
        vendor_order_item_tax_rate: String(
          shipment.tax_rate ?? 0
        ),
      }));
    } else if (
      Array.isArray(shipment.vendor_order_items) &&
      shipment.vendor_order_items.length
    ) {
      // Temporary fallback for orders whose order_items are empty.
      vendorItems = shipment.vendor_order_items;
    }

    if (!vendorItems.length) {
      return res.status(400).json({
        success: false,
        message:
          "Order products not found. Add product items before booking courier.",
      });
    }

    // --------------------------------------------------
    // 6. VALIDATE PACKAGE
    // --------------------------------------------------

    const weight = Number(
      shipment.package_weight || order.chargeable_weight || order.dead_weight
    );

    const length = Number(
      shipment.package_length || order.length
    );

    const breadth = Number(
      shipment.package_breadth || order.width
    );

    const height = Number(
      shipment.package_height || order.height
    );

    if (
      !Number.isFinite(weight) || weight <= 0 ||
      !Number.isFinite(length) || length <= 0 ||
      !Number.isFinite(breadth) || breadth <= 0 ||
      !Number.isFinite(height) || height <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid package weight and dimensions required",
      });
    }

    // --------------------------------------------------
    // 7. SERVICE AND INVOICE
    // --------------------------------------------------

    const service = text(shipment.service);

    if (!service) {
      return res.status(400).json({
        success: false,
        message: "Selected ShipGlobal service required",
      });
    }

    const invoiceNo =
      text(shipment.invoice_no) ||
      text(order.order_no);

    const invoiceDate =
      formatDate(shipment.invoice_date || order.order_date);

    const currencyCode =
      text(shipment.currency_code).toUpperCase() ||
      (countryCode === "IN" ? "INR" : "");

    if (!currencyCode) {
      return res.status(400).json({
        success: false,
        message:
          "International shipment ke liye invoice currency code required hai",
      });
    }

    // --------------------------------------------------
    // 8. BUILD SHIPGLOBAL REQUEST
    // --------------------------------------------------

    const requestPayload = {
      invoice_no: invoiceNo,
      invoice_date: invoiceDate,

      order_reference:
        text(shipment.order_reference) ||
        `DROPSHY-${orderId}`,

      service,

      package_weight: String(weight),
      package_length: String(length),
      package_breadth: String(breadth),
      package_height: String(height),

      currency_code: currencyCode,

      csb5_status: Number(shipment.csb5_status ?? 1),

      address_nickname: "",

      customer_shipping_firstname: name.firstName,
      customer_shipping_lastname: name.lastName,
      customer_shipping_mobile: customerPhone,
      customer_shipping_email: text(order.customer_email),

      customer_shipping_company: "",

      customer_shipping_address: customerAddress,
      customer_shipping_address_2: "",
      customer_shipping_address_3: "",

      customer_shipping_city: customerCity,
      customer_shipping_postcode: customerPincode,
      customer_shipping_country_code: countryCode,
      customer_shipping_state: text(order.customer_state),

      ioss_number: text(shipment.ioss_number || ""),

      "csbv5-limit-comfirmation": Number(
        shipment["csbv5-limit-comfirmation"] ?? 1
      ),

      customer_nickname: "",

      vendor_order_channel:
        text(shipment.vendor_order_channel) || "Dropshy",

      vendor_order_channel_other:
        text(shipment.vendor_order_channel_other) || "Dropshy",

      vendor_order_items: vendorItems,

      // Pickup warehouse details
      pickup_address_nickname: text(warehouse.warehouse_name),
      pickup_contact_person: text(warehouse.contact_person),
      pickup_phone: text(warehouse.phone),
      pickup_email: text(warehouse.email),

      pickup_address: [
        warehouse.address_line1,
        warehouse.address_line2,
        warehouse.landmark,
      ].filter(Boolean).join(", "),

      pickup_city: text(warehouse.city),
      pickup_state: text(warehouse.state),
      pickup_postcode: text(warehouse.pincode),
      pickup_country_code: "IN",
    };

    // --------------------------------------------------
    // 9. SEND BOOKING REQUEST
    // --------------------------------------------------

    const response = await fetch(`${API_URL}/order/add`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(requestPayload),
      signal: AbortSignal.timeout(45000),
    });

    const rawResponse = await response.text();

let data = {};

try {
  data = JSON.parse(rawResponse);
} catch {
  data = { rawResponse };
}

logger.info(
  { httpStatus: response.status },
  "ShipGlobal booking response received"
);

    const providerSuccess = getProviderSuccess(response, data);

    const trackingNumber = getProviderValue(data, [
      "waybill_number",
      "tracking_number",
      "awb_number",
    ]);

    const labelUrl = getProviderValue(data, [
      "label_url",
      "label",
    ]);

    const manifestCode = getProviderValue(data, [
      "manifest_code",
    ]);

    const orderReference = requestPayload.order_reference;

    const shipmentStatus = providerSuccess ? "booked" : "failed";

    // --------------------------------------------------
    // 10. SAVE RESPONSE IN DATABASE
    // --------------------------------------------------

    await pool.query(
      `INSERT INTO shipglobal_shipments
      (
        seller_id,
        order_id,
        provider,
        order_reference,
        invoice_no,
        service,
        manifest_code,
        shipment_status,
        tracking_number,
        label_url,
        request_payload,
        response_payload,
        created_at,
        updated_at
      )
      VALUES (?, ?, 'ShipGlobal', ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        req.sellerId,
        orderId,
        orderReference,
        invoiceNo,
        service,
        manifestCode,
        shipmentStatus,
        trackingNumber,
        labelUrl,
        JSON.stringify(requestPayload),
        JSON.stringify(data),
      ]
    );

    if (!providerSuccess) {
      logger.error(
        { httpStatus: response.status },
        "ShipGlobal booking was rejected"
      );

      return res.status(502).json({
        success: false,
        message:
          data.message ||
          `ShipGlobal booking failed (${response.status})`,
        providerResponse: data,
      });
    }

    // --------------------------------------------------
    // 11. UPDATE DROPSHY ORDER STATUS
    // --------------------------------------------------

    await pool.query(
      `UPDATE orders
       SET status = 'courier_assigned'
       WHERE id = ?
         AND seller_id = ?`,
      [orderId, req.sellerId]
    );

    return res.status(201).json({
      success: true,
      message: "ShipGlobal shipment booked successfully",
      shipment: {
        orderId,
        orderReference,
        status: shipmentStatus,
        trackingNumber,
        labelUrl,
        manifestCode,
        warehouseId: warehouse.id,
      },
      providerResponse: data,
    });
  } catch (error) {
    logger.error({ err: error }, "ShipGlobal booking process failed");

    return res.status(500).json({
      success: false,
      message: "ShipGlobal shipment booking process failed",
      error: error.message,
    });
  }
});

module.exports = router;
