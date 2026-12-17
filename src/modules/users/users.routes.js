const express = require("express");
const usersController = require("./users.controller");
const { adminAuth } = require("./users.middleware");

const router = express.Router();

router.post("/users/register", usersController.register);
router.post("/users/login", usersController.login);
router.get("/users/all", adminAuth, usersController.list);
router.post("/users/create", adminAuth, usersController.create);
router.put("/users/:id", adminAuth, usersController.update);
router.patch("/users/:id/status", adminAuth, usersController.updateStatus);
router.delete("/users/:id", adminAuth, usersController.remove);

module.exports = router;
