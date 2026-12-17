const walletService = require("./wallet.service");
const logger = require("../../config/logger");

function sendResult(res, result) {
  return res.status(result.statusCode).json(result.body);
}

async function balance(req, res) {
  try {
    return sendResult(res, await walletService.getBalance(req.sellerId));
  } catch (error) {
    logger.error({ err: error }, "Wallet balance request failed");

    return res.status(500).json({
      success: false,
      message: "Unable to load wallet balance.",
    });
  }
}

async function sellerPassbook(req, res) {
  try {
    return sendResult(
      res,
      await walletService.getSellerPassbook(req.sellerId, req.query)
    );
  } catch (error) {
    logger.error({ err: error }, "Seller passbook request failed");

    return res.status(500).json({
      success: false,
      message: "Unable to load passbook.",
    });
  }
}

async function createRechargeOrder(req, res) {
  try {
    return sendResult(
      res,
      await walletService.createRechargeOrder(
        req.sellerId,
        req.body?.amount
      )
    );
  } catch (error) {
    const info = walletService.getRazorpayErrorInfo(error);

    logger.error(
      { sellerId: req.sellerId, razorpay: info, err: error },
      "Wallet recharge failed"
    );

    const realReason =
      info.description ||
      error?.sqlMessage ||
      error?.message ||
      (error?.code ? `Error code: ${error.code}` : "") ||
      "Unknown error";

    return res.status(500).json({
      success: false,
      message: `[DEBUG] ${realReason}`,
      debug: {
        razorpay: info,
        code: error?.code || null,
        sqlMessage: error?.sqlMessage || null,
        keyMode: walletService.getKeyMode(),
      },
    });
  }
}

async function verifyRecharge(req, res) {
  try {
    return sendResult(
      res,
      await walletService.verifyRecharge(req.sellerId, req.body)
    );
  } catch (error) {
    logger.error(
      {
        razorpay: walletService.getRazorpayErrorInfo(error),
        err: error,
      },
      "Wallet recharge verification failed"
    );

    return res.status(500).json({
      success: false,
      message:
        "Wallet recharge verification failed. If money was deducted, contact support before paying again.",
    });
  }
}

async function adminSellers(req, res) {
  try {
    return sendResult(res, await walletService.listSellers());
  } catch (error) {
    logger.error({ err: error }, "Fetching admin wallet sellers failed");

    return res.status(500).json({
      success: false,
      message: "Unable to load seller wallets.",
    });
  }
}

async function adminPassbook(req, res) {
  try {
    return sendResult(
      res,
      await walletService.getAdminPassbook(req.query)
    );
  } catch (error) {
    logger.error({ err: error }, "Admin passbook request failed");

    return res.status(500).json({
      success: false,
      message: "Unable to load admin passbook.",
    });
  }
}

async function adjust(req, res) {
  try {
    return sendResult(
      res,
      await walletService.adjust(
        req.body?.seller_id,
        req.body?.amount,
        req.body?.transaction_type,
        req.body?.reason
      )
    );
  } catch (error) {
    logger.error({ err: error }, "Admin wallet adjustment failed");

    return res.status(500).json({
      success: false,
      message: "Unable to update seller wallet.",
    });
  }
}

module.exports = {
  balance,
  sellerPassbook,
  createRechargeOrder,
  verifyRecharge,
  adminSellers,
  adminPassbook,
  adjust,
};
