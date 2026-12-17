const categoriesService = require("./categories.service");
const {
  getCategoryName,
  getSubcategoryName,
  parsePositiveId,
  isValidName,
} = require("./categories.validation");
const logger = require("../../config/logger");

async function list(req, res) {
  try {
    const categories = await categoriesService.list();

    return res.json({
      success: true,
      categories,
    });
  } catch (error) {
    logger.error({ err: error }, "Get categories failed");

    return res.status(500).json({
      success: false,
      message: "Categories fetch nahi hui.",
      error: error.message,
    });
  }
}

async function create(req, res) {
  try {
    const categoryName = getCategoryName(req.body.category_name);

    if (!isValidName(categoryName)) {
      return res.status(400).json({
        success: false,
        message: "Category name minimum 2 characters ka hona chahiye.",
      });
    }

    const result = await categoriesService.create(categoryName);

    if (result.type === "exists") {
      return res.status(409).json({
        success: false,
        message: "Ye category pehle se available hai.",
      });
    }

    if (result.type === "restored") {
      return res.status(200).json({
        success: true,
        message: "Category successfully restored.",
        category: result.category,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Category successfully add ho gayi.",
      category: result.category,
    });
  } catch (error) {
    logger.error({ err: error }, "Add category failed");

    return res.status(500).json({
      success: false,
      message: "Category add nahi hui.",
      error: error.message,
    });
  }
}

async function createSubcategory(req, res) {
  try {
    const categoryId = parsePositiveId(req.body.category_id);
    const subcategoryName = getSubcategoryName(req.body.subcategory_name);

    if (categoryId === null) {
      return res.status(400).json({
        success: false,
        message: "Valid category select karein.",
      });
    }

    if (!isValidName(subcategoryName)) {
      return res.status(400).json({
        success: false,
        message: "Subcategory name minimum 2 characters ka hona chahiye.",
      });
    }

    const result = await categoriesService.createSubcategory(
      categoryId,
      subcategoryName
    );

    if (result.type === "category_not_found") {
      return res.status(404).json({
        success: false,
        message: "Category nahi mili.",
      });
    }

    if (result.type === "exists") {
      return res.status(409).json({
        success: false,
        message: "Ye subcategory pehle se available hai.",
      });
    }

    if (result.type === "restored") {
      return res.status(200).json({
        success: true,
        message: "Subcategory successfully restored.",
        subcategory: result.subcategory,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Subcategory successfully add ho gayi.",
      subcategory: result.subcategory,
    });
  } catch (error) {
    logger.error({ err: error }, "Add subcategory failed");

    return res.status(500).json({
      success: false,
      message: "Subcategory add nahi hui.",
      error: error.message,
    });
  }
}

async function remove(req, res) {
  let categoryId;

  try {
    categoryId = parsePositiveId(req.params.id);

    if (categoryId === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID.",
      });
    }

    const deleted = await categoriesService.remove(categoryId);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Category not found.",
      });
    }

    return res.json({
      success: true,
      message: "Category and its subcategories permanently deleted.",
      deleted_category_id: categoryId,
    });
  } catch (error) {
    logger.error({ err: error }, "Permanent category delete failed");

    return res.status(500).json({
      success: false,
      message:
        "Category delete nahi hui. Ho sakta hai category kisi product ya doosre record se linked ho.",
      error: error.message,
    });
  }
}

async function removeSubcategory(req, res) {
  try {
    const subcategoryId = parsePositiveId(req.params.id);

    if (subcategoryId === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid subcategory ID.",
      });
    }

    const deleted = await categoriesService.removeSubcategory(subcategoryId);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Subcategory not found.",
      });
    }

    return res.json({
      success: true,
      message: "Subcategory permanently deleted.",
      deleted_subcategory_id: subcategoryId,
    });
  } catch (error) {
    logger.error({ err: error }, "Permanent subcategory delete failed");

    return res.status(500).json({
      success: false,
      message:
        "Subcategory delete nahi hui. Ho sakta hai ye kisi product se linked ho.",
      error: error.message,
    });
  }
}

module.exports = {
  list,
  create,
  createSubcategory,
  remove,
  removeSubcategory,
};
