const kycRepository = require("./kyc.repository");

function addDocumentUrls(rows, baseUrl, includeKycStatus) {
  return rows.map((row) => {
    const storagePath = String(row.storage_path || "").replace(/^\/+/, "");

    return {
      ...row,
      status: row.document_status,
      ...(includeKycStatus ? { kyc_status: row.document_status } : {}),
      document_url: storagePath ? `${baseUrl}/${storagePath}` : "",
    };
  });
}

async function listAll(baseUrl) {
  const rows = await kycRepository.listAll();
  return addDocumentUrls(rows, baseUrl, true);
}

async function listBySeller(sellerId, baseUrl) {
  const rows = await kycRepository.listBySeller(sellerId);
  return addDocumentUrls(rows, baseUrl, false);
}

async function updateStatus(id, status, rejectionReason) {
  return kycRepository.updateStatus(
    id,
    status,
    status === "rejected" ? rejectionReason : null
  );
}

module.exports = { listAll, listBySeller, updateStatus };
