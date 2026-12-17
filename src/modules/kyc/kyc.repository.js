const pool = require("../../config/database");

async function listAll() {
  const [rows] = await pool.query(`
    SELECT
      k.id,
      k.seller_id,
      k.document_type,
      k.document_number_masked,
      k.storage_path,
      k.original_filename,
      k.mime_type,
      k.document_status,
      k.rejection_reason,
      k.reviewed_at,
      k.created_at,
      s.fullName,
      s.email,
      s.mobile,
      s.enrollmentNumber
    FROM seller_kyc_documents k
    LEFT JOIN sellers s
      ON s.id = k.seller_id
    ORDER BY k.created_at DESC
  `);

  return rows;
}

async function listBySeller(sellerId) {
  const [rows] = await pool.query(
    `SELECT
       id,
       seller_id,
       document_type,
       document_number_masked,
       storage_path,
       original_filename,
       mime_type,
       document_status,
       rejection_reason,
       reviewed_at,
       created_at
     FROM seller_kyc_documents
     WHERE seller_id = ?
     ORDER BY created_at DESC`,
    [sellerId]
  );

  return rows;
}

async function updateStatus(id, status, rejectionReason) {
  const [result] = await pool.query(
    `UPDATE seller_kyc_documents
     SET
       document_status = ?,
       rejection_reason = ?,
       reviewed_at = NOW()
     WHERE id = ?`,
    [status, rejectionReason, id]
  );

  return result.affectedRows > 0;
}

module.exports = { listAll, listBySeller, updateStatus };
