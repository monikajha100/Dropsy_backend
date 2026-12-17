const express = require("express");
const vendorsController = require("./vendors.controller");
const { verifyAdmin } = require("./vendors.middleware");

const router = express.Router();

router.post("/", verifyAdmin, vendorsController.create);
router.get("/", verifyAdmin, vendorsController.list);
router.get("/:id", verifyAdmin, vendorsController.getById);
router.put("/:id", verifyAdmin, vendorsController.update);
router.patch("/:id/status", verifyAdmin, vendorsController.updateStatus);

module.exports = router;
