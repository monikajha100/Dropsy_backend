const crypto = require("crypto");
const ordersRepository = require("./orders.repository");
const logger = require("../../config/logger");

async function sellerAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(401).json({
        success: false,
        message: "Seller login required",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");
    const sellerId = await ordersRepository.findActiveSeller(tokenHash);

    if (sellerId === null) {
      return res.status(401).json({
        success: false,
        message: "Session expired. Please login again.",
      });
    }

    req.sellerId = Number(sellerId);
    return next();
  } catch (error) {
    logger.error({ err: error }, "Seller authentication failed");

    return res.status(500).json({
      success: false,
      message: "Seller authentication failed",
    });
  }
}

module.exports = { sellerAuth };
