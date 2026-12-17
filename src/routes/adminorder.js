
const express = require("express");
const router = express.Router();
const pool = require("../config/database");
const logger = require("../config/logger");

// =============================================
// ADMIN ORDER - CREATE
// POST /api/admin/orders
// =============================================

router.post("/", async (req, res) => {
  try {
    const {
      order_date,
      reference_id,
      invoice_number,
      order_type,
      zone,
      status,
      payment_mode,
      cod_amount,
      invoice_amount,
      product_name,
      sku,
      quantity,
      unit_price,
      channel,
      tags,
      notes,
      customer_name,
      customer_phone,
      customer_alt_phone,
      customer_email,
      customer_gstin,
      customer_address,
      customer_city,
      customer_state,
      customer_pincode,
      customer_country,
      billing_same_as_shipping,
      billing_address,
      warehouse_id,
      pickup_address,
      dead_weight,
      length,
      width,
      height,
    } = req.body;

    // Required fields
    if (
      !order_date ||
      !customer_name?.trim() ||
      !customer_phone?.trim() ||
      !product_name?.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Order date, buyer name, phone and product name are required.",
      });
    }

    // Date validation
    if (!/^\d{4}-\d{2}-\d{2}$/.test(order_date)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order date.",
      });
    }

    // Zone validation
    if (!["domestic", "international"].includes(zone)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order zone.",
      });
    }

    // Payment validation
    if (!["prepaid", "cod"].includes(payment_mode)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment mode.",
      });
    }

    // Status validation
    if (!["new", "courier_assigned"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order status.",
      });
    }

    const qty = Number(quantity);
    const unitPrice = Number(unit_price || 0);
    const invoiceAmount = Number(invoice_amount || 0);
    const codAmount = Number(cod_amount || 0);

    const numericValues = [
      unitPrice,
      invoiceAmount,
      codAmount,
      Number(dead_weight || 0),
      Number(length || 0),
      Number(width || 0),
      Number(height || 0),
    ];

    if (
      !Number.isInteger(qty) ||
      qty < 1 ||
      numericValues.some((v) => !Number.isFinite(v) || v < 0)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quantity, amount, weight or dimensions.",
      });
    }

    if (!/^\d{10}$/.test(customer_phone.trim())) {
      return res.status(400).json({
        success: false,
        message: "Valid 10-digit customer phone is required.",
      });
    }

    if (
      customer_alt_phone &&
      !/^\d{10}$/.test(customer_alt_phone.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid alternate phone.",
      });
    }

    const sql = `
      INSERT INTO admin_orders (
        order_date,
        reference_id,
        invoice_number,
        order_type,
        zone,
        status,
        payment_mode,
        cod_amount,
        invoice_amount,
        product_name,
        sku,
        quantity,
        unit_price,
        channel,
        tags,
        notes,
        customer_name,
        customer_phone,
        customer_alt_phone,
        customer_email,
        customer_gstin,
        customer_address,
        customer_city,
        customer_state,
        customer_pincode,
        customer_country,
        billing_same_as_shipping,
        billing_address,
        warehouse_id,
        pickup_address,
        dead_weight,
        length,
        width,
        height
      )
      VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `;

    const values = [
      order_date,
      reference_id || null,
      invoice_number || null,
      order_type || "forward",
      zone,
      status,
      payment_mode,
      payment_mode === "cod" ? codAmount : 0,
      invoiceAmount,
      product_name.trim(),
      sku || null,
      qty,
      unitPrice,
      channel || "Custom",
      tags || null,
      notes || null,
      customer_name.trim(),
      customer_phone.trim(),
      customer_alt_phone || null,
      customer_email || null,
      customer_gstin || null,
      customer_address || null,
      customer_city || null,
      customer_state || null,
      customer_pincode || null,
      customer_country || "India",
      billing_same_as_shipping ? 1 : 0,
      billing_same_as_shipping ? null : (billing_address || null),
      warehouse_id ? Number(warehouse_id) : null,
      pickup_address || null,
      Number(dead_weight || 0),
      Number(length || 0),
      Number(width || 0),
      Number(height || 0),
    ];

    const [result] = await pool.query(sql, values);

    return res.status(201).json({
      success: true,
      message: "Admin order created successfully.",
      order_id: result.insertId,
    });

  } catch (error) {
    logger.error({ err: error }, "Creating admin order failed");

    return res.status(500).json({
      success: false,
      message: "Unable to create admin order.",
    });
  }
});


// =============================================
// ADMIN ORDER - GET ALL
// GET /api/admin/orders
// =============================================

router.get("/", async (req, res) => {
  try {
    const {
      search = "",
      status = "",
      zone = "",
      page = 1,
      limit = 50,
    } = req.query;

    const currentPage = Math.max(1, Number(page) || 1);
    const perPage = Math.min(100, Math.max(1, Number(limit) || 50));
    const offset = (currentPage - 1) * perPage;

    let where = [];
    let params = [];

    if (search.trim()) {
      where.push(`(
        customer_name LIKE ?
        OR customer_phone LIKE ?
        OR product_name LIKE ?
        OR reference_id LIKE ?
        OR invoice_number LIKE ?
        OR sku LIKE ?
      )`);

      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term, term);
    }

    if (status) {
      where.push("status = ?");
      params.push(status);
    }

    if (zone) {
      if (!["domestic", "international"].includes(zone)) {
        return res.status(400).json({
          success: false,
          message: "Invalid zone filter.",
        });
      }

      where.push("zone = ?");
      params.push(zone);
    }

    const whereSQL = where.length
      ? `WHERE ${where.join(" AND ")}`
      : "";

    const [countResult] = await pool.query(
      `SELECT COUNT(*) AS total FROM admin_orders ${whereSQL}`,
      params
    );

    const [orders] = await pool.query(
      `
        SELECT *
        FROM admin_orders
        ${whereSQL}
        ORDER BY id DESC
        LIMIT ? OFFSET ?
      `,
      [...params, perPage, offset]
    );

    return res.status(200).json({
      success: true,
      message: "Admin orders fetched successfully.",
      total: countResult[0].total,
      page: currentPage,
      limit: perPage,
      orders,
    });

  } catch (error) {
    logger.error({ err: error }, "Fetching admin orders failed");

    return res.status(500).json({
      success: false,
      message: "Unable to fetch admin orders.",
    });
  }
});

// =============================================
// ADMIN WAREHOUSE - GET ALL
// GET /api/admin/orders/warehouses
// =============================================

router.get("/warehouses", async (req, res) => {
  try {
    const [warehouses] = await pool.query(`
      SELECT
        id,
        warehouse_name,
        contact_person,
        phone,
        email,
        address,
        address2,
        pincode,
        city,
        state,
        country,
        status
      FROM admin_warehouses
      WHERE status = 'active'
      ORDER BY id DESC
    `);

    return res.status(200).json({
      success: true,
      message: "Warehouses fetched successfully.",
      warehouses,
    });
  } catch (error) {
    logger.error({ err: error }, "Fetching admin warehouses failed");

    return res.status(500).json({
      success: false,
      message: "Unable to fetch warehouses.",
    });
  }
});


// =============================================
// ADMIN WAREHOUSE - ADD
// POST /api/admin/orders/warehouses
// =============================================

router.post("/warehouses", async (req, res) => {
  try {
    const {
      warehouse_name,
      contact_person,
      phone,
      email,
      address,
      address2,
      pincode,
      city,
      state,
      country,
    } = req.body;

    if (
      !warehouse_name?.trim() ||
      !phone?.trim() ||
      !address?.trim() ||
      !city?.trim() ||
      !state?.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Warehouse name, phone, address, city and state are required.",
      });
    }

    if (!/^\d{10}$/.test(phone.trim())) {
      return res.status(400).json({
        success: false,
        message: "Valid 10-digit warehouse phone is required.",
      });
    }

    const [result] = await pool.query(
      `
        INSERT INTO admin_warehouses (
          warehouse_name,
          contact_person,
          phone,
          email,
          address,
          address2,
          pincode,
          city,
          state,
          country,
          status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
      `,
      [
        warehouse_name.trim(),
        contact_person?.trim() || null,
        phone.trim(),
        email?.trim() || null,
        address.trim(),
        address2?.trim() || null,
        pincode?.trim() || null,
        city.trim(),
        state.trim(),
        country?.trim() || "India",
      ]
    );

    const [rows] = await pool.query(
      `SELECT * FROM admin_warehouses WHERE id = ? LIMIT 1`,
      [result.insertId]
    );

    return res.status(201).json({
      success: true,
      message: "Warehouse added successfully.",
      warehouse: rows[0],
    });
  } catch (error) {
    logger.error({ err: error }, "Adding admin warehouse failed");

    return res.status(500).json({
      success: false,
      message: "Unable to add warehouse.",
    });
  }
});

module.exports = router;
