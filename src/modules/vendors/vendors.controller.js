const vendorsService = require("./vendors.service");
const logger = require("../../config/logger");
const {
  parseVendorId,
  validateVendorData,
  normalizeVendorStatus,
  isValidVendorStatus,
} = require("./vendors.validation");

async function create(req, res) {
  const validation = validateVendorData(req.body);

  if (validation.error) {
    return res.status(400).json({
      success: false,
      message: validation.error,
    });
  }

  try {
    const vendor = await vendorsService.create(validation.data);

    return res.status(201).json({
      success: true,
      message: "Vendor added successfully",
      vendor,
    });
  } catch (error) {
    logger.error({ err: error }, "Vendor creation failed");

    return res.status(500).json({
      success: false,
      message: "Vendor add nahi ho saka",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : undefined,
    });
  }
}

async function list(req, res) {
  try {
    const vendors = await vendorsService.list({
      search: req.query.search,
      status: req.query.status,
    });

    return res.status(200).json({
      success: true,
      count: vendors.length,
      vendors,
    });
  } catch (error) {
    logger.error({ err: error }, "Fetching vendors failed");

    return res.status(500).json({
      success: false,
      message: "Vendor list fetch nahi ho saki",
    });
  }
}

async function getById(req, res) {
  try {
    const id = parseVendorId(req.params.id);

    if (id === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid vendor ID",
      });
    }

    const vendor = await vendorsService.getById(id);

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor not found",
      });
    }

    return res.status(200).json({
      success: true,
      vendor,
    });
  } catch (error) {
    logger.error({ err: error }, "Fetching vendor failed");

    return res.status(500).json({
      success: false,
      message: "Vendor details fetch nahi ho sake",
    });
  }
}

async function update(req, res) {
  try {
    const id = parseVendorId(req.params.id);

    if (id === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid vendor ID",
      });
    }

    const validation = validateVendorData(req.body);

    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const vendor = await vendorsService.update(id, validation.data);

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Vendor updated successfully",
      vendor,
    });
  } catch (error) {
    logger.error({ err: error }, "Vendor update failed");

    return res.status(500).json({
      success: false,
      message: "Vendor update nahi ho saka",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : undefined,
    });
  }
}

async function updateStatus(req, res) {
  try {
    const id = parseVendorId(req.params.id);
    const status = normalizeVendorStatus(req.body?.status);

    if (id === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid vendor ID",
      });
    }

    if (!isValidVendorStatus(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or inactive",
      });
    }

    const updated = await vendorsService.updateStatus(id, status);

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Vendor not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Vendor ${status} successfully`,
      status,
    });
  } catch (error) {
    logger.error({ err: error }, "Vendor status update failed");

    return res.status(500).json({
      success: false,
      message: "Vendor status update nahi ho saka",
    });
  }
}

module.exports = { create, list, getById, update, updateStatus };
