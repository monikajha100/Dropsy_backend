const crypto = require("crypto");
const ordersRepository = require("./orders.repository");
const {
  VALID_STATUSES,
  normalizeOrder,
  validateOrder,
  normalizeStatusFilter,
  parseOrderId,
  normalizeRequestedStatus,
} = require("./orders.validation");

const PLATFORM_FEE = 10;

function result(statusCode, body) {
  return { statusCode, body };
}

async function getStats(sellerId) {
  return ordersRepository.getStats(sellerId);
}

async function list(sellerId, query) {
  const statusFilter = normalizeStatusFilter(query.status);

  if (statusFilter.error) {
    return result(400, {
      success: false,
      message: "Invalid order status filter",
    });
  }

  const orders = await ordersRepository.list(
    sellerId,
    statusFilter.status,
    query.search
  );

  return result(200, {
    success: true,
    count: orders.length,
    orders,
  });
}

async function create(sellerId, body) {
  const order = normalizeOrder(body);
  const validationError = validateOrder(order);

  if (validationError) {
    return result(400, {
      success: false,
      message: validationError,
    });
  }

  const volumetricWeight =
    (order.length * order.width * order.height) / 5000;
  const chargeableWeight = Math.max(
    order.dead_weight,
    volumetricWeight
  );
  const orderNo =
    order.order_no ||
    `DSO-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const outcome = await ordersRepository.createWithPlatformFee({
    sellerId,
    orderNo,
    order,
    volumetricWeight,
    chargeableWeight,
    platformFee: PLATFORM_FEE,
  });

  if (outcome.type === "duplicate") {
    return result(200, {
      success: true,
      duplicate: true,
      message: "This order already exists",
      order: outcome.order,
      platform_fee: 0,
    });
  }

  if (outcome.type === "wallet_not_found") {
    return result(402, {
      success: false,
      message: "Wallet not found. Please recharge your wallet.",
    });
  }

  if (outcome.type === "wallet_inactive") {
    return result(403, {
      success: false,
      message: "Your wallet is inactive",
    });
  }

  if (outcome.type === "insufficient_balance") {
    return result(402, {
      success: false,
      message: "Insufficient wallet balance",
      required_amount: PLATFORM_FEE,
      available_balance: outcome.balanceBefore,
    });
  }

  return result(201, {
    success: true,
    message: "Order created successfully",
    order: outcome.order,
    charges: {
      platform_fee: PLATFORM_FEE,
      courier_charge: 0,
    },
    wallet: {
      balance_before: outcome.balanceBefore,
      balance_after: outcome.balanceAfter,
    },
  });
}

async function updateStatus(sellerId, id, inputStatus) {
  const orderId = parseOrderId(id);

  if (orderId === null) {
    return result(400, {
      success: false,
      message: "Invalid order ID",
    });
  }

  const status = normalizeRequestedStatus(inputStatus);

  if (!VALID_STATUSES.includes(status)) {
    return result(400, {
      success: false,
      message: "Invalid order status",
      allowed_statuses: VALID_STATUSES,
    });
  }

  const outcome = await ordersRepository.updateStatus(
    sellerId,
    orderId,
    status
  );

  if (outcome.type === "not_found") {
    return result(404, {
      success: false,
      message: "Order not found",
    });
  }

  if (outcome.type === "unchanged") {
    return result(200, {
      success: true,
      message: "Order status is already updated",
      order: outcome.order,
    });
  }

  return result(200, {
    success: true,
    message: "Order status updated successfully",
    order: outcome.order,
  });
}

module.exports = { getStats, list, create, updateStatus };
