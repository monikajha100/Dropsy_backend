const ALLOWED_STATUSES = [
  "pending",
  "submitted",
  "approved",
  "rejected",
];

function parsePositiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function isAllowedStatus(status) {
  return ALLOWED_STATUSES.includes(status);
}

function getRejectionReason(value) {
  return String(value || "").trim();
}

module.exports = {
  parsePositiveId,
  isAllowedStatus,
  getRejectionReason,
};
