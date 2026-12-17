function getCategoryName(value) {
  return String(value || "").trim();
}

function getSubcategoryName(value) {
  return String(value || "").trim();
}

function isValidName(value) {
  return value.length >= 2;
}

function parsePositiveId(value) {
  const id = Number(value);

  if (!Number.isInteger(id) || id < 1) {
    return null;
  }

  return id;
}

module.exports = {
  getCategoryName,
  getSubcategoryName,
  isValidName,
  parsePositiveId,
};
