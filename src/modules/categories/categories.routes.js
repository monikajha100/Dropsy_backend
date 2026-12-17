const express = require("express");
const categoriesController = require("./categories.controller");

const router = express.Router();

router.get("/", categoriesController.list);
router.post("/", categoriesController.create);
router.post("/subcategory", categoriesController.createSubcategory);
router.delete("/:id", categoriesController.remove);
router.delete("/subcategory/:id", categoriesController.removeSubcategory);

module.exports = router;
