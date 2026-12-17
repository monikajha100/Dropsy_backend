const express = require("express");
const walletController = require("./wallet.controller");
const {
  authenticateAdmin,
  authenticateSeller,
} = require("./wallet.middleware");

const router = express.Router();

router.get("/balance", authenticateSeller, walletController.balance);
router.get("/passbook", authenticateSeller, walletController.sellerPassbook);
router.post(
  "/recharge/create-order",
  authenticateSeller,
  walletController.createRechargeOrder
);
router.post(
  "/recharge/verify",
  authenticateSeller,
  walletController.verifyRecharge
);
router.get(
  "/admin/sellers",
  authenticateAdmin,
  walletController.adminSellers
);
router.get(
  "/admin/passbook",
  authenticateAdmin,
  walletController.adminPassbook
);
router.post(
  "/admin/adjust",
  authenticateAdmin,
  walletController.adjust
);

module.exports = router;
