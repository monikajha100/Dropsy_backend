const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const usersRepository = require("./users.repository");
const {
  normalizeRole,
  normalizePermissions,
  parsePermissions,
  isValidUserId,
} = require("./users.validation");

const JWT_SECRET =
  process.env.JWT_SECRET || "DROPSHY_ADMIN_SECRET_2026";

function response(statusCode, body) {
  return { statusCode, body };
}

async function register(body) {
  const { name, email, phone, password } = body;

  if (
    !String(name || "").trim() ||
    !String(email || "").trim() ||
    !password
  ) {
    return response(400, {
      status: false,
      message: "Name, email and password are required.",
    });
  }

  if (password.length < 6) {
    return response(400, {
      status: false,
      message: "Password must contain at least 6 characters.",
    });
  }

  const cleanEmail = email.trim().toLowerCase();
  const existing = await usersRepository.findByEmail(cleanEmail);

  if (existing) {
    return response(409, {
      status: false,
      message: "Email already registered.",
    });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const userId = await usersRepository.createCustomer({
    name: name.trim(),
    email: cleanEmail,
    phone: phone || null,
    password: hashedPassword,
  });

  return response(201, {
    status: true,
    message: "Customer account created successfully.",
    userId,
  });
}

async function login(body) {
  const { email, password } = body;

  if (!email || !password) {
    return response(400, {
      status: false,
      message: "Email and password are required.",
    });
  }

  const user = await usersRepository.findForLogin(
    email.trim().toLowerCase()
  );

  if (!user) {
    return response(401, {
      status: false,
      message: "Invalid email or password.",
    });
  }

  if (user.status !== "active") {
    return response(403, {
      status: false,
      message: "Your account has been deactivated.",
    });
  }

  const matches = await bcrypt.compare(password, user.password);

  if (!matches) {
    return response(401, {
      status: false,
      message: "Invalid email or password.",
    });
  }

  const token = jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role || "Customer",
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );

  return response(200, {
    status: true,
    message: "Login successful.",
    token,
    user: {
      ...user,
      password: undefined,
      permissions: parsePermissions(user.permissions),
    },
  });
}

async function list() {
  const rows = await usersRepository.listAll();

  return response(200, {
    status: true,
    count: rows.length,
    users: rows.map((user) => ({
      ...user,
      permissions: parsePermissions(user.permissions),
    })),
  });
}

async function create(body) {
  const {
    name,
    email,
    phone,
    password,
    role,
    department,
    designation,
    reporting_manager,
    branch,
    employment_type,
    joining_date,
    permissions,
  } = body;

  const cleanRole = normalizeRole(role);
  const cleanEmail = String(email || "").trim().toLowerCase();

  if (
    !String(name || "").trim() ||
    !cleanEmail ||
    !phone ||
    !password ||
    !cleanRole
  ) {
    return response(400, {
      status: false,
      message: "Please provide all required details.",
    });
  }

  if (password.length < 6) {
    return response(400, {
      status: false,
      message: "Password must contain at least 6 characters.",
    });
  }

  if (await usersRepository.findByEmail(cleanEmail)) {
    return response(409, {
      status: false,
      message: "Email already exists.",
    });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const safePermissions = normalizePermissions(cleanRole, permissions);
  const userId = await usersRepository.createUser({
    name: name.trim(),
    email: cleanEmail,
    phone,
    password: hashedPassword,
    role: cleanRole,
    department: department || null,
    designation: designation || null,
    reportingManager: reporting_manager || null,
    branch: branch || null,
    employmentType: employment_type || null,
    joiningDate: joining_date || null,
    permissions: JSON.stringify(safePermissions),
  });

  return response(201, {
    status: true,
    message: `${cleanRole} created successfully.`,
    userId,
  });
}

async function update(id, body) {
  if (!isValidUserId(id)) {
    return response(400, {
      status: false,
      message: "Invalid user ID.",
    });
  }

  const {
    name,
    email,
    phone,
    password,
    role,
    department,
    designation,
    reporting_manager,
    branch,
    employment_type,
    joining_date,
    permissions,
  } = body;

  const cleanRole = normalizeRole(role);
  const cleanEmail = String(email || "").trim().toLowerCase();

  if (
    !String(name || "").trim() ||
    !cleanEmail ||
    !phone ||
    !cleanRole
  ) {
    return response(400, {
      status: false,
      message: "Name, email, phone and valid role are required.",
    });
  }

  if (await usersRepository.findDuplicateEmail(cleanEmail, id)) {
    return response(409, {
      status: false,
      message: "Email already exists.",
    });
  }

  let hashedPassword;

  if (password) {
    if (password.length < 6) {
      return response(400, {
        status: false,
        message: "Password must contain at least 6 characters.",
      });
    }

    hashedPassword = await bcrypt.hash(password, 10);
  }

  const result = await usersRepository.updateUser(id, {
    name: name.trim(),
    email: cleanEmail,
    phone,
    role: cleanRole,
    department: department || null,
    designation: designation || null,
    reportingManager: reporting_manager || null,
    branch: branch || null,
    employmentType: employment_type || null,
    joiningDate: joining_date || null,
    permissions: JSON.stringify(
      normalizePermissions(cleanRole, permissions)
    ),
    password: hashedPassword,
  });

  if (!result.affectedRows) {
    return response(404, {
      status: false,
      message: "User not found.",
    });
  }

  return response(200, {
    status: true,
    message: "User updated successfully.",
  });
}

async function updateStatus(id, body) {
  const { status } = body;

  if (!["active", "inactive"].includes(status)) {
    return response(400, {
      status: false,
      message: "Invalid account status.",
    });
  }

  const result = await usersRepository.updateStatus(id, status);

  if (!result.affectedRows) {
    return response(404, {
      status: false,
      message: "User not found.",
    });
  }

  return response(200, {
    status: true,
    message: `Account ${status} successfully.`,
  });
}

async function remove(id, admin) {
  if (!isValidUserId(id)) {
    return response(400, {
      status: false,
      message: "Invalid user ID.",
    });
  }

  if (Number(id) === Number(admin.id)) {
    return response(400, {
      status: false,
      message: "You cannot delete your own account.",
    });
  }

  const result = await usersRepository.deleteUser(id);

  if (!result.affectedRows) {
    return response(404, {
      status: false,
      message: "User not found.",
    });
  }

  return response(200, {
    status: true,
    message: "User deleted successfully.",
  });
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
