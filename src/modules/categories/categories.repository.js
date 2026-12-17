const pool = require("../../config/database");

async function listActiveCategories() {
  const [rows] = await pool.execute(`
    SELECT
      id,
      category_name,
      category_status
    FROM categories
    WHERE category_status = 'active'
    ORDER BY id DESC
  `);

  return rows;
}

async function listActiveSubcategories() {
  const [rows] = await pool.execute(`
    SELECT
      id,
      category_id,
      subcategory_name,
      subcategory_status
    FROM subcategories
    WHERE subcategory_status = 'active'
    ORDER BY id DESC
  `);

  return rows;
}

async function findActiveCategoryByName(categoryName) {
  const [rows] = await pool.execute(
    `SELECT id
     FROM categories
     WHERE LOWER(TRIM(category_name)) = LOWER(TRIM(?))
       AND category_status = 'active'
     LIMIT 1`,
    [categoryName]
  );

  return rows[0] || null;
}

async function findInactiveCategoryByName(categoryName) {
  const [rows] = await pool.execute(
    `SELECT id
     FROM categories
     WHERE LOWER(TRIM(category_name)) = LOWER(TRIM(?))
       AND category_status != 'active'
     ORDER BY id DESC
     LIMIT 1`,
    [categoryName]
  );

  return rows[0] || null;
}

async function restoreCategory(categoryId) {
  await pool.execute(
    `UPDATE categories
     SET category_status = 'active'
     WHERE id = ?`,
    [categoryId]
  );
}

async function insertCategory(categoryName) {
  const [result] = await pool.execute(
    `INSERT INTO categories
     (category_name, category_status)
     VALUES (?, 'active')`,
    [categoryName]
  );

  return result.insertId;
}

async function findActiveCategoryById(categoryId) {
  const [rows] = await pool.execute(
    `SELECT id
     FROM categories
     WHERE id = ?
       AND category_status = 'active'
     LIMIT 1`,
    [categoryId]
  );

  return rows[0] || null;
}

async function findActiveSubcategoryByName(categoryId, subcategoryName) {
  const [rows] = await pool.execute(
    `SELECT id
     FROM subcategories
     WHERE category_id = ?
       AND LOWER(TRIM(subcategory_name)) = LOWER(TRIM(?))
       AND subcategory_status = 'active'
     LIMIT 1`,
    [categoryId, subcategoryName]
  );

  return rows[0] || null;
}

async function findInactiveSubcategoryByName(categoryId, subcategoryName) {
  const [rows] = await pool.execute(
    `SELECT id
     FROM subcategories
     WHERE category_id = ?
       AND LOWER(TRIM(subcategory_name)) = LOWER(TRIM(?))
       AND subcategory_status != 'active'
     ORDER BY id DESC
     LIMIT 1`,
    [categoryId, subcategoryName]
  );

  return rows[0] || null;
}

async function restoreSubcategory(subcategoryId) {
  await pool.execute(
    `UPDATE subcategories
     SET subcategory_status = 'active'
     WHERE id = ?`,
    [subcategoryId]
  );
}

async function insertSubcategory(categoryId, subcategoryName) {
  const [result] = await pool.execute(
    `INSERT INTO subcategories
     (category_id, subcategory_name, subcategory_status)
     VALUES (?, ?, 'active')`,
    [categoryId, subcategoryName]
  );

  return result.insertId;
}

async function deleteCategoryAndSubcategories(categoryId) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [categories] = await connection.execute(
      `SELECT id, category_name
       FROM categories
       WHERE id = ?
       LIMIT 1`,
      [categoryId]
    );

    if (categories.length === 0) {
      await connection.rollback();
      return false;
    }

    await connection.execute(
      `DELETE FROM subcategories
       WHERE category_id = ?`,
      [categoryId]
    );

    const [result] = await connection.execute(
      `DELETE FROM categories
       WHERE id = ?`,
      [categoryId]
    );

    if (result.affectedRows === 0) {
      throw new Error("Category delete nahi hui.");
    }

    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteSubcategory(subcategoryId) {
  const [result] = await pool.execute(
    `DELETE FROM subcategories
     WHERE id = ?`,
    [subcategoryId]
  );

  return result.affectedRows > 0;
}

module.exports = {
  listActiveCategories,
  listActiveSubcategories,
  findActiveCategoryByName,
  findInactiveCategoryByName,
  restoreCategory,
  insertCategory,
  findActiveCategoryById,
  findActiveSubcategoryByName,
  findInactiveSubcategoryByName,
  restoreSubcategory,
  insertSubcategory,
  deleteCategoryAndSubcategories,
  deleteSubcategory,
};
