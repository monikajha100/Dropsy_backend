function parseVendorId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function validateVendorData(body) {
  const {
    vendor_name,
    contact_person,
    mobile,
    alternate_mobile,
    email,
    gst_number,
    whatsapp,
    address,
    city,
    state,
    pincode,
  } = body || {};

  const name = String(vendor_name || "").trim();
  const phone = String(mobile || "").trim();
  const emailValue = String(email || "").trim();

  if (!name) {
    return { error: "Vendor name is required" };
  }

  if (!/^[0-9]{10,15}$/.test(phone)) {
    return { error: "Valid mobile number is required" };
  }

  if (
    emailValue &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)
  ) {
    return { error: "Invalid email address" };
  }

  return {
    data: {
      vendor_name: name,
      contact_person: contact_person || null,
      mobile: phone,
      alternate_mobile: alternate_mobile || null,
      email: emailValue || null,
      gst_number: gst_number || null,
      whatsapp: whatsapp || null,
      address: address || null,
      city: city || null,
      state: state || null,
      pincode: pincode || null,
    },
  };
}

function normalizeVendorStatus(value) {
  return String(value || "").toLowerCase();
}

function isValidVendorStatus(status) {
  return ["active", "inactive"].includes(status);
}

module.exports = {
  parseVendorId,
  validateVendorData,
  normalizeVendorStatus,
  isValidVendorStatus,
};
