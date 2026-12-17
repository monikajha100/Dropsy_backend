const express = require("express");
const kycController = require("./kyc.controller");

const router = express.Router();

router.get("/all", kycController.listAll);
router.get("/seller/:sellerId", kycController.listBySeller);
router.put("/:id/status", kycController.updateStatus);

module.exports = router;
