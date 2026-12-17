const usersService = require("./users.service");
const logger = require("../../config/logger");

function sendResult(res, result) {
  return res.status(result.statusCode).json(result.body);
}

async function register(req, res) {
  try {
    return sendResult(res, await usersService.register(req.body));
  } catch (error) {
    logger.error({ err: error }, "User registration failed");

    return res.status(500).json({
      status: false,
      message: "Registration failed.",
    });
  }
}

async function login(req, res) {
  try {
    return sendResult(res, await usersService.login(req.body));
  } catch (error) {
    logger.error({ err: error }, "User login failed");

    return res.status(500).json({
      status: false,
      message: "Login failed.",
    });
  }
}

async function list(req, res) {
  try {
    return sendResult(res, await usersService.list());
  } catch (error) {
    logger.error({ err: error }, "Fetching users failed");

    return res.status(500).json({
      status: false,
      message: "Unable to fetch users.",
    });
  }
}

async function create(req, res) {
  try {
    return sendResult(res, await usersService.create(req.body));
  } catch (error) {
    logger.error({ err: error }, "User creation failed");

    return res.status(500).json({
      status: false,
      message: "Unable to create account.",
    });
  }
}

async function update(req, res) {
  try {
    return sendResult(
      res,
      await usersService.update(req.params.id, req.body)
    );
  } catch (error) {
    logger.error({ err: error }, "User update failed");

    return res.status(500).json({
      status: false,
      message: "Unable to update user.",
    });
  }
}

async function updateStatus(req, res) {
  try {
    return sendResult(
      res,
      await usersService.updateStatus(req.params.id, req.body)
    );
  } catch (error) {
    logger.error({ err: error }, "User status update failed");

    return res.status(500).json({
      status: false,
      message: "Unable to update account status.",
    });
  }
}

async function remove(req, res) {
  try {
    return sendResult(
      res,
      await usersService.remove(req.params.id, req.admin)
    );
  } catch (error) {
    logger.error({ err: error }, "User deletion failed");

    return res.status(500).json({
      status: false,
      message: "Unable to delete user.",
    });
  }
}

module.exports = {
  register,
  login,
  list,
  create,
  update,
  updateStatus,
  remove,
};
