const pool = require("../../config/database");

async function findByEmail(email) {
  const [rows] = await pool.query(
    "SELECT id FROM users WHERE email = ?",
    [email]
  );

  return rows[0] || null;
}

async function findForLogin(email) {
  const [rows] = await pool.query(
    `SELECT id, name, email, phone, password,
            role, status, department, designation,
            reporting_manager, branch, employment_type,
            joining_date, permissions
     FROM users
     WHERE email = ?`,
    [email]
  );

  return rows[0] || null;
}

async function createCustomer(data) {
  const [result] = await pool.query(
    `INSERT INTO users
     (name, email, phone, password, role, status)
     VALUES (?, ?, ?, ?, 'Customer', 'active')`,
    [
      data.name,
      data.email,
      data.phone,
      data.password,
    ]
  );

  return result.insertId;
}

async function listAll() {
  const [rows] = await pool.query(`
    SELECT
      id, name, email, phone, role, status,
      department, designation, reporting_manager,
      branch, employment_type, joining_date,
      permissions, created_at, updated_at
    FROM users
    ORDER BY id DESC
  `);

  return rows;
}

async function createUser(data) {
  const [result] = await pool.query(
    `INSERT INTO users (
      name, email, phone, password, role, status,
      department, designation, reporting_manager,
      branch, employment_type, joining_date, permissions
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.name,
      data.email,
      data.phone,
      data.password,
      data.role,
      data.department,
      data.designation,
      data.reportingManager,
      data.branch,
      data.employmentType,
      data.joiningDate,
      data.permissions,
    ]
  );

  return result.insertId;
}

async function findDuplicateEmail(email, id) {
  const [rows] = await pool.query(
    "SELECT id FROM users WHERE email = ? AND id != ?",
    [email, id]
  );

  return rows[0] || null;
}

async function updateUser(id, data) {
  const values = [
    data.name,
    data.email,
    data.phone,
    data.role,
    data.department,
    data.designation,
    data.reportingManager,
    data.branch,
    data.employmentType,
    data.joiningDate,
    data.permissions,
  ];

  let sql = `
    UPDATE users SET
      name = ?, email = ?, phone = ?, role = ?,
      department = ?, designation = ?,
      reporting_manager = ?, branch = ?,
      employment_type = ?, joining_date = ?,
      permissions = ?
  `;

  if (data.password) {
    values.push(data.password);
    sql += ", password = ?";
  }

  sql += " WHERE id = ?";
  values.push(id);

  const [result] = await pool.query(sql, values);
  return result;
}

async function updateStatus(id, status) {
  const [result] = await pool.query(
    "UPDATE users SET status = ? WHERE id = ?",
    [status, id]
  );

  return result;
}

async function deleteUser(id) {
  const [result] = await pool.query(
    "DELETE FROM users WHERE id = ?",
    [id]
  );

  return result;
}

module.exports = {
  findByEmail,
  findForLogin,
  createCustomer,
  listAll,
  createUser,
  findDuplicateEmail,
  updateUser,
  updateStatus,
  deleteUser,
};
