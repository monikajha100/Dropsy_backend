const kycService = require("./kyc.service");
const logger = require("../../config/logger");
const {
  isAllowedStatus,
  parsePositiveId,
  getRejectionReason,
} = require("./kyc.validation");

async function listAll(req, res) {
  try {
    const data = await kycService.listAll(
      `${req.protocol}://${req.get("host")}`
    );

    return res.status(200).json({
      success: true,
      count: data.length,
      data,
      kycs: data,
    });
  } catch (error) {
    logger.error({ err: error }, "Fetching all KYC documents failed");

    return res.status(500).json({
      success: false,
      message: "Unable to fetch KYC documents.",
      error: error.message,
    });
  }
}

async function listBySeller(req, res) {
  try {
    const sellerId = parsePositiveId(req.params.sellerId);

    if (sellerId === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid seller ID.",
      });
    }

    const data = await kycService.listBySeller(
      sellerId,
      `${req.protocol}://${req.get("host")}`
    );

    return res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    logger.error({ err: error }, "Fetching seller KYC documents failed");

    return res.status(500).json({
      success: false,
      message: "Unable to fetch seller KYC.",
      error: error.message,
    });
  }
}

async function updateStatus(req, res) {
  try {
    const id = parsePositiveId(req.params.id);
    const { status, rejection_reason: rejectionReason } = req.body || {};

    if (id === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid KYC document ID.",
      });
    }

    if (!isAllowedStatus(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid KYC status.",
      });
    }

    const reason = getRejectionReason(rejectionReason);

    if (status === "rejected" && !reason) {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required.",
      });
    }

    const updated = await kycService.updateStatus(id, status, reason);

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "KYC document not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "KYC status updated successfully.",
    });
  } catch (error) {
    logger.error({ err: error }, "KYC status update failed");

    return res.status(500).json({
      success: false,
      message: "Unable to update KYC status.",
      error: error.message,
    });
  }
}

module.exports = { listAll, listBySeller, updateStatus };
