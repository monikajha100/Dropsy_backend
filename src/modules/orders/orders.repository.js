const pool = require("../../config/database");
const logger = require("../../config/logger");

async function findActiveSeller(tokenHash) {
  const [sessions] = await pool.query(
    `SELECT seller_id
     FROM seller_login_sessions
     WHERE session_token = ?
       AND status = 'active'
       AND expires_at > NOW()
     LIMIT 1`,
    [tokenHash]
  );

  return sessions.length ? sessions[0].seller_id : null;
}

async function getStats(sellerId) {
  const [rows] = await pool.query(
    `SELECT
      COUNT(*) AS total_orders,
      COALESCE(SUM(status = 'new'), 0) AS new_orders,
      COALESCE(SUM(status = 'courier_assigned'), 0) AS courier_assigned,
      COALESCE(SUM(status = 'pickup_scheduled'), 0) AS pickup_scheduled,
      COALESCE(SUM(status = 'in_transit'), 0) AS in_transit,
      COALESCE(SUM(status = 'out_for_delivery'), 0) AS out_for_delivery,
      COALESCE(SUM(status = 'delivered'), 0) AS delivered,
      COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
      COALESCE(SUM(status = 'ndr'), 0) AS ndr,
      COALESCE(
        SUM(status IN ('rto_in_transit', 'rto_delivered')),
        0
      ) AS rto
     FROM orders
     WHERE seller_id = ?
       AND is_archived = 0`,
    [sellerId]
  );

  return rows[0];
}

async function list(sellerId, status, search) {
  const conditions = ["seller_id = ?", "is_archived = 0"];
  const values = [sellerId];

  if (status) {
    conditions.push("status = ?");
    values.push(status);
  }

  if (search) {
    const searchPattern = `%${String(search).trim()}%`;
    conditions.push(
      `(order_no LIKE ?
        OR reference_id LIKE ?
        OR customer_name LIKE ?
        OR customer_phone LIKE ?)`
    );
    values.push(
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern
    );
  }

  const [orders] = await pool.query(
    `SELECT *
     FROM orders
     WHERE ${conditions.join(" AND ")}
     ORDER BY id DESC`,
    values
  );

  return orders;
}

async function createWithPlatformFee({
  sellerId,
  orderNo,
  order,
  volumetricWeight,
  chargeableWeight,
  platformFee,
}) {
  let connection;
  let transactionStarted = false;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [existingOrders] = await connection.query(
      `SELECT *
       FROM orders
       WHERE seller_id = ?
         AND order_no = ?
       LIMIT 1`,
      [sellerId, orderNo]
    );

    if (existingOrders.length) {
      await connection.rollback();
      transactionStarted = false;
      return { type: "duplicate", order: existingOrders[0] };
    }

    const [wallets] = await connection.query(
      `SELECT
         id,
         seller_id,
         balance,
         currency,
         status
       FROM seller_wallet
       WHERE seller_id = ?
       ORDER BY id DESC
       LIMIT 1
       FOR UPDATE`,
      [sellerId]
    );

    if (!wallets.length) {
      await connection.rollback();
      transactionStarted = false;
      return { type: "wallet_not_found" };
    }

    const wallet = wallets[0];

    if (
      wallet.status &&
      String(wallet.status).toLowerCase() !== "active"
    ) {
      await connection.rollback();
      transactionStarted = false;
      return { type: "wallet_inactive" };
    }

    const balanceBefore = Number(wallet.balance || 0);

    if (
      !Number.isFinite(balanceBefore) ||
      balanceBefore < platformFee
    ) {
      await connection.rollback();
      transactionStarted = false;
      return { type: "insufficient_balance", balanceBefore };
    }

    const balanceAfter = Number(
      (balanceBefore - platformFee).toFixed(2)
    );
    const [result] = await connection.query(
      `INSERT INTO orders (
        seller_id, warehouse_id, order_no, reference_id, order_date,
        order_type, zone, status, payment_mode, cod_amount,
        invoice_amount, customer_name, customer_phone, customer_email,
        customer_address, customer_city, customer_state, customer_pincode,
        customer_country, dead_weight, length, width, height,
        volumetric_weight, chargeable_weight
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )`,
      [
        sellerId,
        order.warehouse_id,
        orderNo,
        order.reference_id,
        order.order_date,
        order.order_type,
        order.zone,
        order.status,
        order.payment_mode,
        order.cod_amount,
        order.invoice_amount,
        order.customer_name,
        order.customer_phone,
        order.customer_email,
        order.customer_address,
        order.customer_city,
        order.customer_state,
        order.customer_pincode,
        order.customer_country,
        order.dead_weight,
        order.length,
        order.width,
        order.height,
        volumetricWeight,
        chargeableWeight,
      ]
    );

    const orderId = result.insertId;
    const [walletUpdate] = await connection.query(
      `UPDATE seller_wallet
       SET balance = ?
       WHERE id = ?
         AND seller_id = ?`,
      [balanceAfter, wallet.id, sellerId]
    );

    if (walletUpdate.affectedRows !== 1) {
      throw new Error("Wallet balance update failed");
    }

    await connection.query(
      `INSERT INTO seller_transactions (
        seller_id, wallet_id, transaction_type, amount, reason,
        reference_type, reference_id, payment_id, balance_before,
        balance_after, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        sellerId,
        wallet.id,
        "debit",
        platformFee,
        "Dropshy platform fee (₹10 per shipping order)",
        "platform_charge",
        orderId,
        null,
        balanceBefore,
        balanceAfter,
        "success",
      ]
    );

    const [rows] = await connection.query(
      `SELECT *
       FROM orders
       WHERE id = ?
         AND seller_id = ?
       LIMIT 1`,
      [orderId, sellerId]
    );

    if (!rows.length) {
      throw new Error("Created order could not be fetched");
    }

    await connection.commit();
    transactionStarted = false;

    return {
      type: "created",
      order: rows[0],
      balanceBefore,
      balanceAfter,
    };
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logger.error({ err: rollbackError }, "Order rollback failed");
      }
    }

    throw error;
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function updateStatus(sellerId, orderId, status) {
  const [result] = await pool.query(
    `UPDATE orders
     SET status = ?
     WHERE id = ?
       AND seller_id = ?
       AND is_archived = 0`,
    [status, orderId, sellerId]
  );

  if (result.affectedRows === 0) {
    const [rows] = await pool.query(
      `SELECT id, status
       FROM orders
       WHERE id = ?
         AND seller_id = ?
         AND is_archived = 0
       LIMIT 1`,
      [orderId, sellerId]
    );

    if (!rows.length) {
      return { type: "not_found" };
    }

    return { type: "unchanged", order: rows[0] };
  }

  const [orders] = await pool.query(
    `SELECT *
     FROM orders
     WHERE id = ?
       AND seller_id = ?
     LIMIT 1`,
    [orderId, sellerId]
  );

  return { type: "updated", order: orders[0] };
}

module.exports = {
  findActiveSeller,
  getStats,
  list,
  createWithPlatformFee,
  updateStatus,
};
