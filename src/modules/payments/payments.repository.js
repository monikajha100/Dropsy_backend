const pool = require("../../config/database");
const logger = require("../../config/logger");

async function sellerAlreadyRegistered(data) {
  const [rows] = await pool.query(
    `SELECT id
     FROM sellers
     WHERE mobile = ? OR LOWER(email) = ?
     LIMIT 1`,
    [data.mobile, data.email]
  );

  return rows.length > 0;
}

async function ensureEnrollmentSequence() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS seller_enrollment_sequence (
      id INT NOT NULL PRIMARY KEY,
      last_serial INT NOT NULL
    )
  `);

  await pool.query(`
    INSERT IGNORE INTO seller_enrollment_sequence (id, last_serial)
    VALUES (1, 100)
  `);
}

async function registerSeller(data, enrollmentDate) {
  let connection;

  try {
    await ensureEnrollmentSequence();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [existing] = await connection.query(
      `SELECT id, enrollmentNumber
       FROM sellers
       WHERE mobile = ? OR LOWER(email) = ?
       LIMIT 1
       FOR UPDATE`,
      [data.mobile, data.email]
    );

    if (existing.length) {
      await connection.rollback();
      return { type: "already_registered" };
    }

    const [sequenceRows] = await connection.query(
      `SELECT last_serial
       FROM seller_enrollment_sequence
       WHERE id = 1
       FOR UPDATE`
    );

    if (!sequenceRows.length) {
      throw new Error("Enrollment sequence could not be loaded.");
    }

    const serial = Number(sequenceRows[0].last_serial) + 1;
    const enrollmentNumber = `DS${enrollmentDate}_${serial}`;

    await connection.query(
      `UPDATE seller_enrollment_sequence
       SET last_serial = ?
       WHERE id = 1`,
      [serial]
    );

    const [insertResult] = await connection.query(
      `INSERT INTO sellers (
        enrollmentNumber,
        fullName,
        mobile,
        altMobile,
        email,
        gstNumber,
        whatsapp,
        address,
        city,
        state,
        pincode,
        payment_status,
        enrollment_generated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 1)`,
      [
        enrollmentNumber,
        data.fullName,
        data.mobile,
        data.altMobile || null,
        data.email,
        data.gstNumber || null,
        data.whatsapp || null,
        data.address,
        data.city,
        data.state,
        data.pincode || null,
      ]
    );

    await connection.commit();

    return {
      type: "registered",
      seller: {
        id: insertResult.insertId,
        enrollmentNumber,
        fullName: data.fullName,
        email: data.email,
        gstNumber: data.gstNumber || null,
        payment_status: "paid",
      },
    };
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logger.error({ err: rollbackError }, "Registration rollback failed");
      }
    }

    throw error;
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = { sellerAlreadyRegistered, registerSeller };
