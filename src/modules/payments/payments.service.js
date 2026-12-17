const crypto = require("crypto");
const Razorpay = require("razorpay");
const paymentsRepository = require("./payments.repository");
const {
  clean,
  getWholeRupeeAmountInPaise,
  validSellerData,
  sellerDataFromNotes,
  isValidPincode,
} = require("./payments.validation");

const KEY_ID = process.env.RAZORPAY_KEY_ID;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;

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

function verifyRazorpaySignature(orderId, paymentId, signature) {
  if (!KEY_SECRET) {
    throw new Error("Razorpay secret is missing.");
  }

  const expected = crypto
    .createHmac("sha256", KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const received = String(signature || "");

  if (!/^[a-f0-9]{64}$/i.test(received)) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected, "hex");
  const receivedBuffer = Buffer.from(received, "hex");

  return (
    expectedBuffer.length === receivedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

function getEnrollmentDate() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date());
  const values = {};

  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }

  return `${values.day}${values.month}${values.year}`;
}

function getSellerData(body = {}) {
  return {
    fullName: clean(body.sellerData?.fullName),
    mobile: clean(body.sellerData?.mobile),
    altMobile: clean(body.sellerData?.altMobile),
    email: clean(body.sellerData?.email).toLowerCase(),
    gstNumber: clean(body.sellerData?.gstNumber).toUpperCase(),
    whatsapp: clean(body.sellerData?.whatsapp),
    address: clean(body.sellerData?.address),
    city: clean(body.sellerData?.city),
    state: clean(body.sellerData?.state),
    pincode: clean(body.sellerData?.pincode),
  };
}

async function createRegistrationOrder(body = {}) {
  const data = getSellerData(body);
  const amountInPaise = getWholeRupeeAmountInPaise(body.amount);

  if (!validSellerData(data)) {
    return response(400, {
      success: false,
      message: "Please enter all required seller details correctly.",
    });
  }

  if (amountInPaise === null) {
    return response(400, {
      success: false,
      message: "Please enter a valid positive whole-rupee amount.",
    });
  }

  if (!isValidPincode(data.pincode)) {
    return response(400, {
      success: false,
      message: "PIN code must be exactly 6 digits.",
    });
  }

  if (await paymentsRepository.sellerAlreadyRegistered(data)) {
    return response(409, {
      success: false,
      message: "This mobile number or email is already registered.",
    });
  }

  const razorpay = getRazorpay();
  const order = await razorpay.orders.create({
    amount: amountInPaise,
    currency: "INR",
    receipt: `seller_${Date.now()}`,
    notes: {
      package: "seller-registration",
      fullName: data.fullName,
      mobile: data.mobile,
      altMobile: data.altMobile,
      email: data.email,
      gstNumber: data.gstNumber,
      whatsapp: data.whatsapp,
      address: data.address,
      city: data.city,
      state: data.state,
      pincode: data.pincode,
    },
  });

  if (
    !order.id ||
    order.amount !== amountInPaise ||
    order.currency !== "INR"
  ) {
    return response(502, {
      success: false,
      message: "Payment amount mismatch. Please contact support.",
    });
  }

  return response(200, {
    success: true,
    message: "Payment order created.",
    key_id: KEY_ID,
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
  });
}

async function completeRegistration(body = {}) {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = body;

  if (
    !razorpay_order_id ||
    !razorpay_payment_id ||
    !razorpay_signature
  ) {
    return response(400, {
      success: false,
      message: "Payment verification details are missing.",
    });
  }

  if (
    !verifyRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    )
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
    order.notes?.package !== "seller-registration" ||
    payment.order_id !== razorpay_order_id ||
    payment.amount !== order.amount ||
    payment.currency !== order.currency ||
    payment.status !== "captured"
  ) {
    return response(400, {
      success: false,
      message: "Payment could not be verified as successful.",
    });
  }

  const data = sellerDataFromNotes(order.notes);

  if (!validSellerData(data)) {
    return response(400, {
      success: false,
      message: "Seller details in payment order are invalid.",
    });
  }

  if (!isValidPincode(data.pincode)) {
    return response(400, {
      success: false,
      message: "Invalid PIN code in payment order.",
    });
  }

  const outcome = await paymentsRepository.registerSeller(
    data,
    getEnrollmentDate()
  );

  if (outcome.type === "already_registered") {
    return response(409, {
      success: false,
      message:
        "This email or mobile is already registered. If payment was completed, contact support before paying again.",
    });
  }

  return response(200, {
    success: true,
    message: "Payment verified and seller registration completed.",
    seller: outcome.seller,
  });
}

module.exports = { createRegistrationOrder, completeRegistration };
