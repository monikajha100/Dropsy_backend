const express = require("express");
const ordersController = require("./orders.controller");
const { sellerAuth } = require("./orders.middleware");

const router = express.Router();

router.get("/stats", sellerAuth, ordersController.getStats);
router.get("/", sellerAuth, ordersController.list);
router.post("/", sellerAuth, ordersController.create);
router.patch("/:id/status", sellerAuth, ordersController.updateStatus);

module.exports = router;
