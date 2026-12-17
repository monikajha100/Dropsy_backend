const pool = require("../../config/database");

async function create(data) {
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [result] = await connection.execute(
      `INSERT INTO vendors (
        vendor_code,
        vendor_name,
        contact_person,
        mobile,
        alternate_mobile,
        email,
        gst_number,
        whatsapp,
        address,
        city,
        state,
        pincode,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        "TEMP",
        data.vendor_name,
        data.contact_person,
        data.mobile,
        data.alternate_mobile,
        data.email,
        data.gst_number,
        data.whatsapp,
        data.address,
        data.city,
        data.state,
        data.pincode,
      ]
    );

    const vendorCode = `VEN${String(result.insertId).padStart(5, "0")}`;

    await connection.execute(
      "UPDATE vendors SET vendor_code = ? WHERE id = ?",
      [vendorCode, result.insertId]
    );

    const [vendorRows] = await connection.execute(
      "SELECT * FROM vendors WHERE id = ? LIMIT 1",
      [result.insertId]
    );

    await connection.commit();
    return vendorRows[0];
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (_) {}
    }

    throw error;
  } finally {
    if (connection) connection.release();
  }
}

async function list({ search, status }) {
  let sql = "SELECT * FROM vendors WHERE 1=1";
  const params = [];

  if (search && String(search).trim()) {
    const value = `%${String(search).trim()}%`;

    sql += ` AND (
      vendor_code LIKE ?
      OR vendor_name LIKE ?
      OR contact_person LIKE ?
      OR mobile LIKE ?
      OR email LIKE ?
    )`;

    params.push(value, value, value, value, value);
  }

  if (status && ["active", "inactive"].includes(status)) {
    sql += " AND status = ?";
    params.push(status);
  }

  sql += " ORDER BY id DESC";

  const [rows] = await pool.query(sql, params);
  return rows;
}

async function findById(id) {
  const [rows] = await pool.execute(
    "SELECT * FROM vendors WHERE id = ? LIMIT 1",
    [id]
  );

  return rows[0] || null;
}

async function existsById(id) {
  const [rows] = await pool.execute(
    "SELECT id FROM vendors WHERE id = ? LIMIT 1",
    [id]
  );

  return rows.length > 0;
}

async function update(id, data) {
  await pool.execute(
    `UPDATE vendors SET
      vendor_name = ?,
      contact_person = ?,
      mobile = ?,
      alternate_mobile = ?,
      email = ?,
      gst_number = ?,
      whatsapp = ?,
      address = ?,
      city = ?,
      state = ?,
      pincode = ?
     WHERE id = ?`,
    [
      data.vendor_name,
      data.contact_person,
      data.mobile,
      data.alternate_mobile,
      data.email,
      data.gst_number,
      data.whatsapp,
      data.address,
      data.city,
      data.state,
      data.pincode,
      id,
    ]
  );

  return findById(id);
}

async function updateStatus(id, status) {
  await pool.execute(
    "UPDATE vendors SET status = ? WHERE id = ?",
    [status, id]
  );
}

module.exports = {
  create,
  list,
  findById,
  existsById,
  update,
  updateStatus,
};
