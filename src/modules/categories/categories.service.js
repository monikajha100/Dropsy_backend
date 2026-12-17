const categoriesRepository = require("./categories.repository");

async function list() {
  const categories = await categoriesRepository.listActiveCategories();
  const subcategories = await categoriesRepository.listActiveSubcategories();

  return categories.map((category) => ({
    ...category,
    subcategories: subcategories.filter(
      (subcategory) =>
        Number(subcategory.category_id) === Number(category.id)
    ),
  }));
}

async function create(categoryName) {
  const existing =
    await categoriesRepository.findActiveCategoryByName(categoryName);

  if (existing) {
    return { type: "exists" };
  }

  const inactive =
    await categoriesRepository.findInactiveCategoryByName(categoryName);

  if (inactive) {
    await categoriesRepository.restoreCategory(inactive.id);

    return {
      type: "restored",
      category: {
        id: inactive.id,
        category_name: categoryName,
      },
    };
  }

  const id = await categoriesRepository.insertCategory(categoryName);

  return {
    type: "created",
    category: {
      id,
      category_name: categoryName,
    },
  };
}

async function createSubcategory(categoryId, subcategoryName) {
  const category =
    await categoriesRepository.findActiveCategoryById(categoryId);

  if (!category) {
    return { type: "category_not_found" };
  }

  const existing =
    await categoriesRepository.findActiveSubcategoryByName(
      categoryId,
      subcategoryName
    );

  if (existing) {
    return { type: "exists" };
  }

  const inactive =
    await categoriesRepository.findInactiveSubcategoryByName(
      categoryId,
      subcategoryName
    );

  if (inactive) {
    await categoriesRepository.restoreSubcategory(inactive.id);

    return {
      type: "restored",
      subcategory: {
        id: inactive.id,
        category_id: categoryId,
        subcategory_name: subcategoryName,
      },
    };
  }

  const id = await categoriesRepository.insertSubcategory(
    categoryId,
    subcategoryName
  );

  return {
    type: "created",
    subcategory: {
      id,
      category_id: categoryId,
      subcategory_name: subcategoryName,
    },
  };
}

async function remove(categoryId) {
  return categoriesRepository.deleteCategoryAndSubcategories(categoryId);
}

async function removeSubcategory(subcategoryId) {
  return categoriesRepository.deleteSubcategory(subcategoryId);
}

module.exports = {
  list,
  create,
  createSubcategory,
  remove,
  removeSubcategory,
};
