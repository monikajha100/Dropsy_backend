const ordersService = require("./orders.service");
const logger = require("../../config/logger");

function sendResult(res, result) {
  return res.status(result.statusCode).json(result.body);
}

async function getStats(req, res) {
  try {
    const stats = await ordersService.getStats(req.sellerId);

    return res.json({
      success: true,
      stats,
    });
  } catch (error) {
    logger.error({ err: error }, "Order statistics request failed");

    return res.status(500).json({
      success: false,
      message: "Unable to fetch order statistics",
    });
  }
}

async function list(req, res) {
  try {
    return sendResult(
      res,
      await ordersService.list(req.sellerId, req.query)
    );
  } catch (error) {
    logger.error({ err: error }, "Fetching orders failed");

    return res.status(500).json({
      success: false,
      message: "Unable to fetch orders",
    });
  }
}

async function create(req, res) {
  try {
    return sendResult(
      res,
      await ordersService.create(req.sellerId, req.body || {})
    );
  } catch (error) {
    logger.error({ err: error }, "Order creation failed");

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Duplicate order number. Please try again.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create order",
      error: error.message,
    });
  }
}

async function updateStatus(req, res) {
  try {
    return sendResult(
      res,
      await ordersService.updateStatus(
        req.sellerId,
        req.params.id,
        req.body?.status
      )
    );
  } catch (error) {
    logger.error({ err: error }, "Order status update failed");

    return res.status(500).json({
      success: false,
      message: "Unable to update order status",
    });
  }
}

module.exports = { getStats, list, create, updateStatus };
