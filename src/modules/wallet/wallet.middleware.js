const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const walletRepository = require("./wallet.repository");
const logger = require("../../config/logger");

const JWT_SECRET = process.env.JWT_SECRET;

function authenticateAdmin(req, res, next) {
  try {
    if (!JWT_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Admin JWT secret is not configured.",
      });
    }

    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Admin token required.",
      });
    }

    const decoded = jwt.verify(header.slice(7), JWT_SECRET);

    if (String(decoded.role || "").toLowerCase() !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Admin access required.",
      });
    }

    req.admin = decoded;
    return next();
  } catch (error) {
    logger.error({ err: error }, "Wallet admin authentication failed");

    return res.status(401).json({
      success: false,
      message: "Invalid or expired admin token.",
    });
  }
}

async function authenticateSeller(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);

    if (!match) {
      return res.status(401).json({
        success: false,
        message: "Please log in to access your wallet.",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(match[1])
      .digest("hex");
    const sellerId = await walletRepository.findActiveSeller(tokenHash);

    if (sellerId === null) {
      return res.status(401).json({
        success: false,
        message: "Session expired. Please log in again.",
      });
    }

    req.sellerId = sellerId;
    return next();
  } catch (error) {
    logger.error({ err: error }, "Wallet seller authentication failed");

    return res.status(500).json({
      success: false,
      message: "Unable to verify seller session.",
    });
  }
}

module.exports = { authenticateAdmin, authenticateSeller };
