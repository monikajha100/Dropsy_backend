const VALID_STATUSES = [
  "new",
  "courier_assigned",
  "pickup_scheduled",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "ndr",
  "rto_in_transit",
  "rto_delivered",
  "cancelled",
];

const VALID_ORDER_TYPES = ["forward", "reverse"];
const VALID_ZONES = ["domestic", "international"];
const VALID_PAYMENT_MODES = ["prepaid", "cod"];

function numberValue(value, fallback = 0) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return Number(value);
}

function nullableString(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  return String(value).trim() || null;
}

function normalizeOrder(body) {
  const buyer = body.buyer || {};
  const paymentText = String(
    body.payment_mode ?? body.payMode ?? "prepaid"
  )
    .trim()
    .toLowerCase();
  const statusText = String(body.status || "new")
    .trim()
    .toLowerCase();
  const orderType = String(body.order_type || "forward")
    .trim()
    .toLowerCase();
  const zone = String(body.zone || "domestic")
    .trim()
    .toLowerCase();
  const isCOD =
    paymentText === "cash on delivery" || paymentText === "cod";
  const invoiceAmount = numberValue(
    body.invoice_amount ?? body.amount ?? body.cod_amount
  );
  const dimensions = {
    length: numberValue(body.length),
    width: numberValue(body.width ?? body.breadth),
    height: numberValue(body.height),
    deadWeight: numberValue(body.dead_weight ?? body.deadWeight),
  };
  const customerAddress =
    body.customer_address ??
    buyer.address ??
    [
      body.address_line1,
      body.address_line2,
      body.pincode ?? buyer.pincode,
    ]
      .filter(Boolean)
      .join(", ");

  return {
    warehouse_id: body.warehouse_id || null,
    order_no: nullableString(body.order_no ?? body.id),
    reference_id: nullableString(body.reference_id ?? body.ref),
    order_date: body.order_date ?? body.date ?? null,
    order_type: orderType,
    zone,
    status: statusText === "assigned" ? "courier_assigned" : statusText,
    payment_mode: isCOD ? "cod" : paymentText,
    cod_amount: isCOD
      ? numberValue(
          body.cod_amount ?? body.amount ?? body.invoice_amount
        )
      : 0,
    invoice_amount: invoiceAmount,
    customer_name: String(body.customer_name ?? buyer.name ?? "").trim(),
    customer_phone: String(body.customer_phone ?? buyer.phone ?? "").trim(),
    customer_email: nullableString(body.customer_email ?? buyer.email),
    customer_address: String(customerAddress || "").trim(),
    customer_city: nullableString(body.customer_city ?? buyer.city),
    customer_state: nullableString(body.customer_state ?? buyer.state),
    customer_pincode: nullableString(
      body.customer_pincode ?? body.pincode ?? buyer.pincode
    ),
    customer_country: String(body.customer_country || "India").trim(),
    dead_weight: dimensions.deadWeight,
    length: dimensions.length,
    width: dimensions.width,
    height: dimensions.height,
  };
}

function validateOrder(order) {
  if (
    !order.customer_name ||
    !order.customer_phone ||
    !order.customer_address
  ) {
    return "Customer name, phone and address are required";
  }

  if (order.customer_phone.length > 15) {
    return "Customer phone number is too long";
  }

  if (!isValidOrderDate(order.order_date)) {
    return "Please provide a valid order date";
  }

  if (!VALID_ORDER_TYPES.includes(order.order_type)) {
    return "Invalid order type";
  }

  if (!VALID_ZONES.includes(order.zone)) {
    return "Invalid zone";
  }

  if (!VALID_STATUSES.includes(order.status)) {
    return "Invalid order status";
  }

  if (!VALID_PAYMENT_MODES.includes(order.payment_mode)) {
    return "Invalid payment mode";
  }

  const numericFields = [
    order.cod_amount,
    order.invoice_amount,
    order.dead_weight,
    order.length,
    order.width,
    order.height,
  ];

  if (
    numericFields.some(
      (value) => !Number.isFinite(value) || value < 0
    )
  ) {
    return "Amounts, weight and dimensions must be valid";
  }

  if (order.payment_mode === "cod" && order.cod_amount <= 0) {
    return "COD amount must be greater than zero";
  }

  return null;
}

function isValidOrderDate(value) {
  if (!value) {
    return false;
  }

  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

function normalizeStatusFilter(value) {
  if (!value || value === "all") {
    return { status: null, error: false };
  }

  const status = String(value).toLowerCase();
  const normalizedStatus =
    status === "assigned" ? "courier_assigned" : status;

  return {
    status: normalizedStatus,
    error: !VALID_STATUSES.includes(normalizedStatus),
  };
}

function parseOrderId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function normalizeRequestedStatus(value) {
  return String(value || "").trim().toLowerCase();
}

module.exports = {
  VALID_STATUSES,
  normalizeOrder,
  validateOrder,
  normalizeStatusFilter,
  parseOrderId,
  normalizeRequestedStatus,
};
