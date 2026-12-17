const express = require("express");
const paymentsController = require("./payments.controller");

const router = express.Router();

router.post("/pay", paymentsController.createRegistrationOrder);
router.post("/payment-success", paymentsController.completeRegistration);

module.exports = router;
