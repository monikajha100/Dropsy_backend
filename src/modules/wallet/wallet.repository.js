const pool = require("../../config/database");
const logger = require("../../config/logger");

function addDateConditions(from, to, column, params) {
  const conditions = [];

  if (from) {
    conditions.push(`${column} >= ?`);
    params.push(`${from} 00:00:00`);
  }

  if (to) {
    conditions.push(`${column} < DATE_ADD(?, INTERVAL 1 DAY)`);
    params.push(`${to} 00:00:00`);
  }

  return conditions;
}

async function findActiveSeller(tokenHash) {
  const [sessions] = await pool.query(
    `SELECT seller_id
     FROM seller_login_sessions
     WHERE session_token = ?
       AND expires_at > NOW()
       AND status = 'active'
     LIMIT 1`,
    [tokenHash]
  );

  return sessions.length ? sessions[0].seller_id : null;
}

async function getBalance(sellerId) {
  const [rows] = await pool.query(
    `SELECT id, balance, currency, status
     FROM seller_wallet
     WHERE seller_id = ?
     LIMIT 1`,
    [sellerId]
  );

  return rows[0] || null;
}

async function getSellerPassbook(sellerId, filters) {
  const [walletRows] = await pool.query(
    `SELECT id, balance, currency, status
     FROM seller_wallet
     WHERE seller_id = ?
     LIMIT 1`,
    [sellerId]
  );

  const conditions = ["seller_id = ?"];
  const params = [sellerId];
  conditions.push(
    ...addDateConditions(filters.from, filters.to, "created_at", params)
  );

  if (filters.type) {
    conditions.push("LOWER(transaction_type) = ?");
    params.push(filters.type);
  }

  if (filters.category) {
    conditions.push("LOWER(reference_type) = ?");
    params.push(filters.category);
  }

  if (filters.search && String(filters.search).trim()) {
    const term = `%${String(filters.search).trim()}%`;
    conditions.push(
      `(CAST(reference_id AS CHAR) LIKE ?
        OR reason LIKE ?
        OR CAST(payment_id AS CHAR) LIKE ?
        OR CAST(id AS CHAR) LIKE ?)`
    );
    params.push(term, term, term, term);
  }

  const [transactions] = await pool.query(
    `SELECT
       id, seller_id, wallet_id, transaction_type, amount, reason,
       reference_type, reference_id, payment_id, balance_before,
       balance_after, status, created_at
     FROM seller_transactions
     WHERE ${conditions.join(" AND ")}
     ORDER BY created_at DESC, id DESC
     LIMIT 500`,
    params
  );

  const [totals] = await pool.query(
    `SELECT
       COALESCE(SUM(
         CASE
           WHEN LOWER(transaction_type) = 'credit'
            AND LOWER(status) IN ('success','successful','completed','paid')
           THEN amount ELSE 0
         END
       ), 0) AS total_credit,
       COALESCE(SUM(
         CASE
           WHEN LOWER(transaction_type) = 'debit'
            AND LOWER(status) IN ('success','successful','completed','paid')
           THEN amount ELSE 0
         END
       ), 0) AS total_debit
     FROM seller_transactions
     WHERE seller_id = ?`,
    [sellerId]
  );

  return {
    wallet: walletRows[0] || null,
    transactions,
    totals: totals[0],
  };
}

async function getRechargeWalletStatus(sellerId) {
  const [rows] = await pool.query(
    `SELECT status
     FROM seller_wallet
     WHERE seller_id = ?
     LIMIT 1`,
    [sellerId]
  );

  return rows[0]?.status || null;
}

async function getOrCreateWallet(connection, sellerId) {
  const [rows] = await connection.query(
    `SELECT id, seller_id, balance, currency, status
     FROM seller_wallet
     WHERE seller_id = ?
     LIMIT 1
     FOR UPDATE`,
    [sellerId]
  );

  if (rows.length) {
    return rows[0];
  }

  const [created] = await connection.query(
    `INSERT INTO seller_wallet
      (seller_id, balance, currency, status)
     VALUES (?, 0.00, 'INR', 'active')`,
    [sellerId]
  );

  return {
    id: created.insertId,
    seller_id: sellerId,
    balance: 0,
    currency: "INR",
    status: "active",
  };
}

async function creditRecharge(sellerId, paymentId, orderId, amount) {
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [sellerRows] = await connection.query(
      `SELECT id
       FROM sellers
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [sellerId]
    );

    if (!sellerRows.length) {
      await connection.rollback();
      return { type: "seller_not_found" };
    }

    const [existingTransactions] = await connection.query(
      `SELECT id
       FROM seller_transactions
       WHERE payment_id = ?
       LIMIT 1`,
      [paymentId]
    );

    if (existingTransactions.length) {
      const [currentWallet] = await connection.query(
        `SELECT balance
         FROM seller_wallet
         WHERE seller_id = ?
         LIMIT 1`,
        [sellerId]
      );

      await connection.commit();
      return {
        type: "already_credited",
        balance: currentWallet[0]?.balance || 0,
      };
    }

    const wallet = await getOrCreateWallet(connection, sellerId);

    if (wallet.status === "blocked") {
      await connection.rollback();
      return { type: "wallet_blocked" };
    }

    const before = Number(Number(wallet.balance || 0).toFixed(2));
    const after = Number((before + amount).toFixed(2));

    await connection.query(
      `UPDATE seller_wallet
       SET balance = ?
       WHERE id = ?`,
      [after, wallet.id]
    );

    await connection.query(
      `INSERT INTO seller_transactions
        (
          seller_id, wallet_id, transaction_type, amount, reason,
          reference_type, reference_id, payment_id,
          balance_before, balance_after, status
        )
       VALUES (?, ?, 'credit', ?, ?, 'wallet_recharge', NULL, ?, ?, ?, 'success')`,
      [
        sellerId,
        wallet.id,
        amount,
        `Wallet recharge. Razorpay order: ${orderId}`,
        paymentId,
        before,
        after,
      ]
    );

    await connection.commit();

    return {
      type: "credited",
      before,
      after,
    };
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logger.error({ err: rollbackError }, "Recharge rollback failed");
      }
    }

    throw error;
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function listSellers() {
  const [sellers] = await pool.query(
    `SELECT
       s.id AS seller_id,
       s.fullName AS seller_name,
       s.email,
       s.enrollmentNumber,
       COALESCE(w.balance, 0) AS balance,
       COALESCE(w.currency, 'INR') AS currency,
       COALESCE(w.status, 'inactive') AS wallet_status
     FROM sellers s
     LEFT JOIN seller_wallet w
       ON w.seller_id = s.id
     ORDER BY s.id DESC`
  );

  return sellers;
}

async function getAdminPassbook(filters) {
  const conditions = ["1 = 1"];
  const params = [];
  conditions.push(
    ...addDateConditions(filters.from, filters.to, "t.created_at", params)
  );

  if (filters.sellerId !== null) {
    conditions.push("t.seller_id = ?");
    params.push(filters.sellerId);
  }

  if (filters.type) {
    conditions.push("LOWER(t.transaction_type) = ?");
    params.push(filters.type);
  }

  if (filters.category) {
    conditions.push("LOWER(t.reference_type) = ?");
    params.push(filters.category);
  }

  if (filters.search && String(filters.search).trim()) {
    const term = `%${String(filters.search).trim()}%`;
    conditions.push(
      `(s.fullName LIKE ?
        OR s.email LIKE ?
        OR s.enrollmentNumber LIKE ?
        OR t.reason LIKE ?
        OR CAST(t.reference_id AS CHAR) LIKE ?
        OR CAST(t.payment_id AS CHAR) LIKE ?
        OR CAST(t.id AS CHAR) LIKE ?)`
    );
    params.push(term, term, term, term, term, term, term);
  }

  const [transactions] = await pool.query(
    `SELECT
       t.id, t.seller_id, s.fullName AS seller_name,
       s.email AS seller_email, s.enrollmentNumber, t.wallet_id,
       t.transaction_type, t.amount, t.reason, t.reference_type,
       t.reference_id, t.payment_id, t.balance_before,
       t.balance_after, t.status, t.created_at
     FROM seller_transactions t
     LEFT JOIN sellers s ON s.id = t.seller_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT 1000`,
    params
  );

  const [walletSummary] = await pool.query(
    `SELECT
       COUNT(*) AS total_sellers,
       COALESCE(SUM(balance), 0) AS balance
     FROM seller_wallet`
  );

  const [transactionSummary] = await pool.query(
    `SELECT
       COALESCE(SUM(
         CASE
           WHEN LOWER(transaction_type) = 'credit'
            AND LOWER(status) IN ('success','successful','completed','paid')
           THEN amount ELSE 0
         END
       ), 0) AS total_credit,
       COALESCE(SUM(
         CASE
           WHEN LOWER(transaction_type) = 'debit'
            AND LOWER(status) IN ('success','successful','completed','paid')
           THEN amount ELSE 0
         END
       ), 0) AS total_debit
     FROM seller_transactions`
  );

  return {
    transactions,
    walletSummary: walletSummary[0],
    transactionSummary: transactionSummary[0],
  };
}

async function adjustWallet(sellerId, type, amount, reason) {
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [sellerRows] = await connection.query(
      `SELECT id, fullName
       FROM sellers
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [sellerId]
    );

    if (!sellerRows.length) {
      await connection.rollback();
      return { type: "seller_not_found" };
    }

    const wallet = await getOrCreateWallet(connection, sellerId);

    if (wallet.status === "blocked") {
      await connection.rollback();
      return { type: "wallet_blocked" };
    }

    const before = Number(Number(wallet.balance || 0).toFixed(2));
    const after =
      type === "credit"
        ? Number((before + amount).toFixed(2))
        : Number((before - amount).toFixed(2));

    if (type === "debit" && after < 0) {
      await connection.rollback();
      return { type: "insufficient_balance", before };
    }

    await connection.query(
      `UPDATE seller_wallet
       SET balance = ?
       WHERE id = ?`,
      [after, wallet.id]
    );

    const [insertResult] = await connection.query(
      `INSERT INTO seller_transactions
        (
          seller_id, wallet_id, transaction_type, amount, reason,
          reference_type, reference_id, payment_id,
          balance_before, balance_after, status
        )
       VALUES (?, ?, ?, ?, ?, 'admin_manual', NULL, NULL, ?, ?, 'success')`,
      [sellerId, wallet.id, type, amount, reason, before, after]
    );

    await connection.commit();

    return {
      type: "adjusted",
      transaction: {
        id: insertResult.insertId,
        seller_id: sellerId,
        seller_name: sellerRows[0].fullName,
        transaction_type: type,
        amount,
        balance_before: before,
        balance_after: after,
        reason,
        reference_type: "admin_manual",
        status: "success",
      },
    };
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logger.error({ err: rollbackError }, "Wallet rollback failed");
      }
    }

    throw error;
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = {
  findActiveSeller,
  getBalance,
  getSellerPassbook,
  getRechargeWalletStatus,
  creditRecharge,
  listSellers,
  getAdminPassbook,
  adjustWallet,
};
