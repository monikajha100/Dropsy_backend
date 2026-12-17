const SUCCESS_STATUSES = ["success", "successful", "completed", "paid"];

const TRANSACTION_CATEGORIES = [
  "wallet_recharge",
  "shipping_order_fee",
  "shipping_charge",
  "platform_charge",
  "product_purchase",
  "package_plan",
  "refund",
  "admin_manual",
  "other",
];

function money(value) {
  return Number(Number(value || 0).toFixed(2));
}

function getRechargeAmountInPaise(value) {
  const amount = Number(value);

  if (
    value === undefined ||
    value === null ||
    value === "" ||
    !Number.isFinite(amount) ||
    amount < 1 ||
    amount > 100000
  ) {
    return null;
  }

  const paise = Math.round(amount * 100);
  return Number.isSafeInteger(paise) ? paise : null;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function validateDateFilters(from, to) {
  if (from && !validDate(from)) {
    return "Invalid start date. Use YYYY-MM-DD.";
  }

  if (to && !validDate(to)) {
    return "Invalid end date. Use YYYY-MM-DD.";
  }

  if (from && to && from > to) {
    return "Start date cannot be after end date.";
  }

  return "";
}

function getCategory(value) {
  const category = String(value || "").trim().toLowerCase();

  if (!category) {
    return "";
  }

  return TRANSACTION_CATEGORIES.includes(category) ? category : null;
}

function validateSellerPassbookFilters({
  from,
  to,
  search,
  type,
  category,
}) {
  const dateError = validateDateFilters(from, to);

  if (dateError) {
    return { error: dateError };
  }

  const normalizedType = String(type || "").toLowerCase();

  if (
    normalizedType &&
    !["credit", "debit"].includes(normalizedType)
  ) {
    return { error: "Type must be credit or debit." };
  }

  const normalizedCategory = getCategory(category);

  if (normalizedCategory === null) {
    return { error: "Invalid transaction category." };
  }

  return {
    filters: {
      from,
      to,
      search,
      type: normalizedType,
      category: normalizedCategory,
    },
  };
}

function validateAdminPassbookFilters({
  from,
  to,
  search,
  seller_id,
  type,
  category,
}) {
  const dateError = validateDateFilters(from, to);

  if (dateError) {
    return { error: dateError };
  }

  if (seller_id && !/^\d+$/.test(String(seller_id))) {
    return { error: "Invalid seller ID." };
  }

  const normalizedType = type ? String(type).toLowerCase() : "";

  if (normalizedType && !["credit", "debit"].includes(normalizedType)) {
    return { error: "Type must be credit or debit." };
  }

  const normalizedCategory = getCategory(category);

  if (normalizedCategory === null) {
    return { error: "Invalid transaction category." };
  }

  return {
    filters: {
      from,
      to,
      search,
      sellerId: seller_id ? Number(seller_id) : null,
      type: normalizedType,
      category: normalizedCategory,
    },
  };
}

module.exports = {
  SUCCESS_STATUSES,
  money,
  getRechargeAmountInPaise,
  validateSellerPassbookFilters,
  validateAdminPassbookFilters,
};
