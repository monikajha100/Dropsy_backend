const dashboardService = require("./dashboard.service");
const { parseSellerId } = require("./dashboard.validation");
const logger = require("../../config/logger");

async function getOverview(req, res) {
  const sellerId = parseSellerId(req.query.sellerId);

  if (sellerId === null) {
    return res.status(400).json({
      success: false,
      message: "Valid sellerId is required.",
    });
  }

  try {
    const data = await dashboardService.getOverview(sellerId);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Seller not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Dashboard data fetched successfully.",
      data,
    });
  } catch (error) {
    logger.error({ err: error }, "Dashboard overview failed");

    return res.status(500).json({
      success: false,
      message: "Unable to fetch dashboard data.",
      error: error.message,
    });
  }
}

module.exports = { getOverview };
