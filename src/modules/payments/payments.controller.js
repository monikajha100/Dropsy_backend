const paymentsService = require("./payments.service");
const logger = require("../../config/logger");

function sendResult(res, result) {
  return res.status(result.statusCode).json(result.body);
}

async function createRegistrationOrder(req, res) {
  try {
    return sendResult(
      res,
      await paymentsService.createRegistrationOrder(req.body || {})
    );
  } catch (error) {
    logger.error({ err: error }, "Registration order failed");

    return res.status(500).json({
      success: false,
      message: "Unable to create payment order.",
    });
  }
}

async function completeRegistration(req, res) {
  try {
    return sendResult(
      res,
      await paymentsService.completeRegistration(req.body || {})
    );
  } catch (error) {
    logger.error({ err: error }, "Payment verification failed");

    return res.status(500).json({
      success: false,
      message:
        "Payment verification failed. If money was deducted, contact support before retrying.",
    });
  }
}

module.exports = { createRegistrationOrder, completeRegistration };
