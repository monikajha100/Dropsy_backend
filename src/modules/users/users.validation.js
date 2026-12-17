const ROLES = ["Customer", "Staff", "Sub Admin", "Admin"];

const MODULES = [
  "Dashboard",
  "User Management",
  "Seller Management",
  "Product Management",
  "Order Management",
  "Payment Management",
  "GST Management",
  "Support Tickets",
  "Reports",
  "Settings",
];

function normalizeRole(role) {
  return ROLES.find(
    (item) =>
      item.toLowerCase() ===
      String(role || "").trim().toLowerCase()
  ) || null;
}

function normalizePermissions(role, permissions) {
  if (!["Admin", "Sub Admin"].includes(role)) {
    return [];
  }

  if (!Array.isArray(permissions)) {
    return [];
  }

  return [
    ...new Set(permissions.filter((permission) => MODULES.includes(permission))),
  ];
}

function parsePermissions(permissions) {
  if (Array.isArray(permissions)) {
    return permissions;
  }

  try {
    return JSON.parse(permissions || "[]");
  } catch {
    return [];
  }
}

function isValidUserId(id) {
  return /^\d+$/.test(id);
}

module.exports = {
  normalizeRole,
  normalizePermissions,
  parsePermissions,
  isValidUserId,
};
