const jwt = require("jsonwebtoken");
const logger = require("../../config/logger");

const JWT_SECRET =
  process.env.JWT_SECRET || "DROPSHY_ADMIN_SECRET_2026";

function adminAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        status: false,
        message: "Admin authentication required.",
      });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    const role = String(
      decoded.role ||
      decoded.userRole ||
      decoded.accountType ||
      ""
    ).toLowerCase();

    if (role !== "admin") {
      return res.status(403).json({
        status: false,
        message: "Only Admin can manage users.",
      });
    }

    req.admin = decoded;
    next();
  } catch (error) {
    logger.error({ err: error }, "Admin authentication failed");

    return res.status(401).json({
      status: false,
      message: "Invalid or expired admin token.",
    });
  }
}

module.exports = { adminAuth };
