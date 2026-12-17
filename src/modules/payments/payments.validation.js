function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

function getWholeRupeeAmountInPaise(value) {
  const amount = Number(value);

  if (
    value === undefined ||
    value === null ||
    value === "" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    return null;
  }

  return amount * 100;
}

function validSellerData(data) {
  if (!data || typeof data !== "object") {
    return false;
  }

  const requiredValid = Boolean(
    clean(data.fullName) &&
    /^\d{10}$/.test(clean(data.mobile)) &&
    /^\S+@\S+\.\S+$/.test(clean(data.email)) &&
    clean(data.address) &&
    clean(data.city) &&
    clean(data.state)
  );
  const gst = clean(data.gstNumber);
  const gstValid = !gst || /^[0-9A-Z]{15}$/.test(gst);

  return requiredValid && gstValid;
}

function sellerDataFromNotes(notes = {}) {
  return {
    fullName: clean(notes.fullName),
    mobile: clean(notes.mobile),
    altMobile: clean(notes.altMobile),
    email: clean(notes.email).toLowerCase(),
    gstNumber: clean(notes.gstNumber).toUpperCase(),
    whatsapp: clean(notes.whatsapp),
    address: clean(notes.address),
    city: clean(notes.city),
    state: clean(notes.state),
    pincode: clean(notes.pincode),
  };
}

function isValidPincode(pincode) {
  return !pincode || /^\d{6}$/.test(pincode);
}

module.exports = {
  clean,
  getWholeRupeeAmountInPaise,
  validSellerData,
  sellerDataFromNotes,
  isValidPincode,
};
