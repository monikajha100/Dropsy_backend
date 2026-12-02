
const express = require("express");
const router = express.Router();
const pool = require("./pool");

// =====================================================
// GET ALL CATEGORIES WITH SUBCATEGORIES
// GET /api/categories
// =====================================================

router.get("/", async (req, res) => {
  try {
    const [categories] = await pool.execute(`
      SELECT
        id,
        category_name,
        category_status
      FROM categories
      WHERE category_status = 'active'
      ORDER BY id DESC
    `);

    const [subcategories] = await pool.execute(`
      SELECT
        id,
        category_id,
        subcategory_name,
        subcategory_status
      FROM subcategories
      WHERE subcategory_status = 'active'
      ORDER BY id DESC
    `);

    const formattedCategories = categories.map((category) => ({
      ...category,
      subcategories: subcategories.filter(
        (sub) => Number(sub.category_id) === Number(category.id)
      ),
    }));

    return res.json({
      success: true,
      categories: formattedCategories,
    });
  } catch (error) {
    console.error("Get categories error:", error);

    return res.status(500).json({
      success: false,
      message: "Categories fetch nahi hui.",
      error: error.message,
    });
  }
});

// =====================================================
// ADD CATEGORY
// POST /api/categories
// =====================================================

router.post("/", async (req, res) => {
  try {
    const categoryName = String(
      req.body.category_name || ""
    ).trim();

    if (categoryName.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Category name minimum 2 characters ka hona chahiye.",
      });
    }

    // Check active category
    const [existing] = await pool.execute(
      `SELECT id
       FROM categories
       WHERE LOWER(TRIM(category_name)) = LOWER(TRIM(?))
       AND category_status = 'active'
       LIMIT 1`,
      [categoryName]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Ye category pehle se available hai.",
      });
    }

    // Check old inactive category
    const [inactive] = await pool.execute(
      `SELECT id
       FROM categories
       WHERE LOWER(TRIM(category_name)) = LOWER(TRIM(?))
       AND category_status != 'active'
       ORDER BY id DESC
       LIMIT 1`,
      [categoryName]
    );

    // Reactivate legacy inactive record
    if (inactive.length > 0) {
      const categoryId = inactive[0].id;

      await pool.execute(
        `UPDATE categories
         SET category_status = 'active'
         WHERE id = ?`,
        [categoryId]
      );

      return res.status(200).json({
        success: true,
        message: "Category successfully restored.",
        category: {
          id: categoryId,
          category_name: categoryName,
        },
      });
    }

    // Insert new category
    const [result] = await pool.execute(
      `INSERT INTO categories
       (category_name, category_status)
       VALUES (?, 'active')`,
      [categoryName]
    );

    return res.status(201).json({
      success: true,
      message: "Category successfully add ho gayi.",
      category: {
        id: result.insertId,
        category_name: categoryName,
      },
    });
  } catch (error) {
    console.error("Add category error:", error);

    return res.status(500).json({
      success: false,
      message: "Category add nahi hui.",
      error: error.message,
    });
  }
});

// =====================================================
// ADD SUBCATEGORY
// POST /api/categories/subcategory
// =====================================================

router.post("/subcategory", async (req, res) => {
  try {
    const categoryId = Number(req.body.category_id);

    const subcategoryName = String(
      req.body.subcategory_name || ""
    ).trim();

    if (!Number.isInteger(categoryId) || categoryId < 1) {
      return res.status(400).json({
        success: false,
        message: "Valid category select karein.",
      });
    }

    if (subcategoryName.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Subcategory name minimum 2 characters ka hona chahiye.",
      });
    }

    const [category] = await pool.execute(
      `SELECT id
       FROM categories
       WHERE id = ?
       AND category_status = 'active'
       LIMIT 1`,
      [categoryId]
    );

    if (category.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Category nahi mili.",
      });
    }

    // Check active duplicate
    const [existing] = await pool.execute(
      `SELECT id
       FROM subcategories
       WHERE category_id = ?
       AND LOWER(TRIM(subcategory_name)) = LOWER(TRIM(?))
       AND subcategory_status = 'active'
       LIMIT 1`,
      [categoryId, subcategoryName]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Ye subcategory pehle se available hai.",
      });
    }

    // Check legacy inactive subcategory
    const [inactive] = await pool.execute(
      `SELECT id
       FROM subcategories
       WHERE category_id = ?
       AND LOWER(TRIM(subcategory_name)) = LOWER(TRIM(?))
       AND subcategory_status != 'active'
       ORDER BY id DESC
       LIMIT 1`,
      [categoryId, subcategoryName]
    );

    if (inactive.length > 0) {
      const subcategoryId = inactive[0].id;

      await pool.execute(
        `UPDATE subcategories
         SET subcategory_status = 'active'
         WHERE id = ?`,
        [subcategoryId]
      );

      return res.status(200).json({
        success: true,
        message: "Subcategory successfully restored.",
        subcategory: {
          id: subcategoryId,
          category_id: categoryId,
          subcategory_name: subcategoryName,
        },
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO subcategories
       (category_id, subcategory_name, subcategory_status)
       VALUES (?, ?, 'active')`,
      [categoryId, subcategoryName]
    );

    return res.status(201).json({
      success: true,
      message: "Subcategory successfully add ho gayi.",
      subcategory: {
        id: result.insertId,
        category_id: categoryId,
        subcategory_name: subcategoryName,
      },
    });
  } catch (error) {
    console.error("Add subcategory error:", error);

    return res.status(500).json({
      success: false,
      message: "Subcategory add nahi hui.",
      error: error.message,
    });
  }
});

// =====================================================
// PERMANENT DELETE CATEGORY
// DELETE /api/categories/:id
//
// First delete its subcategories,
// then delete the category.
// Both operations use one transaction.
// =====================================================

router.delete("/:id", async (req, res) => {
  let connection;

  try {
    const categoryId = Number(req.params.id);

    if (!Number.isInteger(categoryId) || categoryId < 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID.",
      });
    }

    connection = await pool.getConnection();

    await connection.beginTransaction();

    const [category] = await connection.execute(
      `SELECT id, category_name
       FROM categories
       WHERE id = ?
       LIMIT 1`,
      [categoryId]
    );

    if (category.length === 0) {
      await connection.rollback();

      return res.status(404).json({
        success: false,
        message: "Category not found.",
      });
    }

    // Permanently delete all subcategories
    await connection.execute(
      `DELETE FROM subcategories
       WHERE category_id = ?`,
      [categoryId]
    );

    // Permanently delete category
    const [result] = await connection.execute(
      `DELETE FROM categories
       WHERE id = ?`,
      [categoryId]
    );

    if (result.affectedRows === 0) {
      throw new Error("Category delete nahi hui.");
    }

    await connection.commit();

    return res.json({
      success: true,
      message: "Category and its subcategories permanently deleted.",
      deleted_category_id: categoryId,
    });
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    console.error("Permanent category delete error:", error);

    return res.status(500).json({
      success: false,
      message:
        "Category delete nahi hui. Ho sakta hai category kisi product ya doosre record se linked ho.",
      error: error.message,
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

// =====================================================
// PERMANENT DELETE SUBCATEGORY
// DELETE /api/categories/subcategory/:id
// =====================================================

router.delete("/subcategory/:id", async (req, res) => {
  try {
    const subcategoryId = Number(req.params.id);

    if (!Number.isInteger(subcategoryId) || subcategoryId < 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid subcategory ID.",
      });
    }

    const [result] = await pool.execute(
      `DELETE FROM subcategories
       WHERE id = ?`,
      [subcategoryId]
    );

    if (result.affectedRows === 0) {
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
    console.error("Permanent subcategory delete error:", error);

    return res.status(500).json({
      success: false,
      message:
        "Subcategory delete nahi hui. Ho sakta hai ye kisi product se linked ho.",
      error: error.message,
    });
  }
});

module.exports = router;
