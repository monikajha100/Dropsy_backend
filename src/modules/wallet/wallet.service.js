const crypto = require("crypto");
const Razorpay = require("razorpay");
const walletRepository = require("./wallet.repository");
const logger = require("../../config/logger");
const {
  money,
  getRechargeAmountInPaise,
  validateSellerPassbookFilters,
  validateAdminPassbookFilters,
} = require("./wallet.validation");

const KEY_ID = process.env.RAZORPAY_KEY_ID?.trim();
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET?.trim();

logger.info(
  {
    razorpay: {
      keyIdPresent: Boolean(KEY_ID),
      keySecretPresent: Boolean(KEY_SECRET),
      keyMode: KEY_ID
        ? KEY_ID.startsWith("rzp_live_")
          ? "live"
          : KEY_ID.startsWith("rzp_test_")
          ? "test"
          : "unknown-format"
        : "missing",
    },
  },
  "Razorpay configuration checked"
);

function response(statusCode, body) {
  return { statusCode, body };
}

function getRazorpay() {
  if (!KEY_ID || !KEY_SECRET) {
    throw new Error("Razorpay environment variables are missing.");
  }

  return new Razorpay({
    key_id: KEY_ID,
    key_secret: KEY_SECRET,
  });
}

function getRazorpayErrorInfo(error) {
  const rzp = error?.error || {};

  return {
    status: error?.statusCode || null,
    code: rzp.code || error?.code || null,
    description: rzp.description || null,
    reason: rzp.reason || null,
    field: rzp.field || null,
    message: error?.message || null,
  };
}

function getKeyMode() {
  return KEY_ID
    ? KEY_ID.startsWith("rzp_live_")
      ? "live"
      : KEY_ID.startsWith("rzp_test_")
      ? "test"
      : "unknown-format"
    : "missing";
}

async function getBalance(sellerId) {
  const wallet = (await walletRepository.getBalance(sellerId)) || {
    balance: 0,
    currency: "INR",
    status: "inactive",
  };

  return response(200, {
    success: true,
    wallet,
    balance: money(wallet.balance),
    currency: wallet.currency || "INR",
    status: wallet.status,
  });
}

async function getSellerPassbook(sellerId, query) {
  const validation = validateSellerPassbookFilters(query);

  if (validation.error) {
    return response(400, {
      success: false,
      message: validation.error,
    });
  }

  const result = await walletRepository.getSellerPassbook(
    sellerId,
    validation.filters
  );
  const wallet = result.wallet || {
    balance: 0,
    currency: "INR",
    status: "inactive",
  };

  return response(200, {
    success: true,
    status: true,
    wallet,
    summary: {
      balance: money(wallet.balance),
      currency: wallet.currency || "INR",
      total_credit: money(result.totals.total_credit),
      total_debit: money(result.totals.total_debit),
    },
    transactions: result.transactions,
  });
}

async function createRechargeOrder(sellerId, inputAmount) {
  const amountInPaise = getRechargeAmountInPaise(inputAmount);

  if (!amountInPaise) {
    return response(400, {
      success: false,
      message: "Recharge amount must be between ₹1 and ₹1,00,000.",
    });
  }

  const walletStatus =
    await walletRepository.getRechargeWalletStatus(sellerId);

  if (walletStatus === "blocked") {
    return response(403, {
      success: false,
      message: "Your wallet is blocked. Please contact support.",
    });
  }

  const razorpay = getRazorpay();
  const order = await razorpay.orders.create({
    amount: amountInPaise,
    currency: "INR",
    receipt: `wr_${Date.now()}_${sellerId}`.slice(0, 40),
    notes: {
      package: "seller-wallet-recharge",
      seller_id: String(sellerId),
    },
  });

  if (
    !order.id ||
    order.amount !== amountInPaise ||
    order.currency !== "INR"
  ) {
    return response(502, {
      success: false,
      message: "Unable to confirm recharge order.",
    });
  }

  return response(200, {
    success: true,
    message: "Wallet recharge order created.",
    key_id: KEY_ID,
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
  });
}

async function verifyRecharge(sellerId, body) {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = body || {};

  if (
    !razorpay_order_id ||
    !razorpay_payment_id ||
    !razorpay_signature ||
    !/^[a-f0-9]{64}$/i.test(razorpay_signature)
  ) {
    return response(400, {
      success: false,
      message: "Payment verification details are missing or invalid.",
    });
  }

  if (!KEY_SECRET) {
    throw new Error("Razorpay secret is missing.");
  }

  const expectedSignature = crypto
    .createHmac("sha256", KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  const expectedBuffer = Buffer.from(expectedSignature, "hex");
  const receivedBuffer = Buffer.from(razorpay_signature, "hex");

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    return response(400, {
      success: false,
      message: "Invalid payment signature.",
    });
  }

  const razorpay = getRazorpay();
  const [order, payment] = await Promise.all([
    razorpay.orders.fetch(razorpay_order_id),
    razorpay.payments.fetch(razorpay_payment_id),
  ]);

  if (
    order.id !== razorpay_order_id ||
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0 ||
    order.currency !== "INR" ||
    order.notes?.package !== "seller-wallet-recharge" ||
    String(order.notes?.seller_id) !== String(sellerId) ||
    payment.order_id !== razorpay_order_id ||
    payment.amount !== order.amount ||
    payment.currency !== "INR" ||
    payment.status !== "captured"
  ) {
    return response(400, {
      success: false,
      message: "Recharge payment could not be verified.",
    });
  }

  const amount = money(order.amount / 100);

  if (amount <= 0) {
    return response(400, {
      success: false,
      message: "Invalid recharge amount.",
    });
  }

  const outcome = await walletRepository.creditRecharge(
    sellerId,
    razorpay_payment_id,
    razorpay_order_id,
    amount
  );

  if (outcome.type === "seller_not_found") {
    return response(404, {
      success: false,
      message: "Seller account not found.",
    });
  }

  if (outcome.type === "already_credited") {
    return response(200, {
      success: true,
      already_credited: true,
      message: "This recharge has already been credited.",
      balance: money(outcome.balance),
    });
  }

  if (outcome.type === "wallet_blocked") {
    return response(403, {
      success: false,
      message: "Your wallet is blocked. Contact support.",
    });
  }

  return response(200, {
    success: true,
    message: "Wallet recharge successful.",
    amount,
    balance_before: outcome.before,
    balance_after: outcome.after,
    payment_id: razorpay_payment_id,
  });
}

async function listSellers() {
  const sellers = await walletRepository.listSellers();

  return response(200, {
    success: true,
    count: sellers.length,
    sellers,
    data: sellers,
  });
}

async function getAdminPassbook(query) {
  const validation = validateAdminPassbookFilters(query);

  if (validation.error) {
    return response(400, {
      success: false,
      message: validation.error,
    });
  }

  const result = await walletRepository.getAdminPassbook(
    validation.filters
  );

  return response(200, {
    success: true,
    summary: {
      total_sellers: Number(result.walletSummary.total_sellers || 0),
      balance: money(result.walletSummary.balance),
      total_credit: money(result.transactionSummary.total_credit),
      total_debit: money(result.transactionSummary.total_debit),
    },
    count: result.transactions.length,
    transactions: result.transactions,
    data: result.transactions,
  });
}

async function adjust(sellerIdInput, amountInput, typeInput, reasonInput) {
  const sellerId = Number(sellerIdInput);
  const amount = Number(amountInput);
  const type = String(typeInput || "").toLowerCase();
  const reason = String(reasonInput || "").trim();

  if (!Number.isInteger(sellerId) || sellerId <= 0) {
    return response(400, {
      success: false,
      message: "Valid seller ID is required.",
    });
  }

  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
    return response(400, {
      success: false,
      message: "Enter a valid amount greater than zero.",
    });
  }

  if (!["credit", "debit"].includes(type)) {
    return response(400, {
      success: false,
      message: "Transaction type must be credit or debit.",
    });
  }

  if (!reason || reason.length > 255) {
    return response(400, {
      success: false,
      message: "Enter a reason (maximum 255 characters).",
    });
  }

  const roundedAmount = money(amount);

  if (roundedAmount <= 0) {
    return response(400, {
      success: false,
      message: "Amount must be greater than zero.",
    });
  }

  const outcome = await walletRepository.adjustWallet(
    sellerId,
    type,
    roundedAmount,
    reason
  );

  if (outcome.type === "seller_not_found") {
    return response(404, {
      success: false,
      message: "Seller not found.",
    });
  }

  if (outcome.type === "wallet_blocked") {
    return response(403, {
      success: false,
      message: "This seller wallet is blocked.",
    });
  }

  if (outcome.type === "insufficient_balance") {
    return response(400, {
      success: false,
      message: "Insufficient wallet balance.",
      current_balance: outcome.before,
    });
  }

  return response(201, {
    success: true,
    message: `Wallet ${type} successful.`,
    transaction: outcome.transaction,
  });
}

module.exports = {
  getRazorpayErrorInfo,
  getKeyMode,
  getBalance,
  getSellerPassbook,
  createRechargeOrder,
  verifyRecharge,
  listSellers,
  getAdminPassbook,
  adjust,
};
