const test = require("node:test");
const assert = require("node:assert/strict");

const databasePath = require.resolve("../src/config/database");

require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: {},
};

const kycRoutes = require("../src/modules/kyc/kyc.routes");
const vendorRoutes = require("../src/modules/vendors/vendors.routes");
const userRoutes = require("../src/modules/users/users.routes");
const orderRoutes = require("../src/modules/orders/orders.routes");
const walletRoutes = require("../src/modules/wallet/wallet.routes");
const paymentsRoutes = require("../src/modules/payments/payments.routes");
const kycRepositoryPath = require.resolve(
  "../src/modules/kyc/kyc.repository"
);
const kycServicePath = require.resolve(
  "../src/modules/kyc/kyc.service"
);

function routeInfo(router) {
  return router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      method: Object.keys(layer.route.methods).find(
        (method) => method !== "_all"
      ),
      handlers: layer.route.stack.length,
    }));
}

test("migrated modules retain their route methods, paths, and auth middleware", () => {
  assert.deepEqual(routeInfo(kycRoutes), [
    { path: "/all", method: "get", handlers: 1 },
    { path: "/seller/:sellerId", method: "get", handlers: 1 },
    { path: "/:id/status", method: "put", handlers: 1 },
  ]);

  assert.deepEqual(routeInfo(vendorRoutes), [
    { path: "/", method: "post", handlers: 2 },
    { path: "/", method: "get", handlers: 2 },
    { path: "/:id", method: "get", handlers: 2 },
    { path: "/:id", method: "put", handlers: 2 },
    { path: "/:id/status", method: "patch", handlers: 2 },
  ]);

  assert.deepEqual(routeInfo(userRoutes), [
    { path: "/users/register", method: "post", handlers: 1 },
    { path: "/users/login", method: "post", handlers: 1 },
    { path: "/users/all", method: "get", handlers: 2 },
    { path: "/users/create", method: "post", handlers: 2 },
    { path: "/users/:id", method: "put", handlers: 2 },
    { path: "/users/:id/status", method: "patch", handlers: 2 },
    { path: "/users/:id", method: "delete", handlers: 2 },
  ]);

  assert.deepEqual(routeInfo(orderRoutes), [
    { path: "/stats", method: "get", handlers: 2 },
    { path: "/", method: "get", handlers: 2 },
    { path: "/", method: "post", handlers: 2 },
    { path: "/:id/status", method: "patch", handlers: 2 },
  ]);

  assert.deepEqual(routeInfo(walletRoutes), [
    { path: "/balance", method: "get", handlers: 2 },
    { path: "/passbook", method: "get", handlers: 2 },
    { path: "/recharge/create-order", method: "post", handlers: 2 },
    { path: "/recharge/verify", method: "post", handlers: 2 },
    { path: "/admin/sellers", method: "get", handlers: 2 },
    { path: "/admin/passbook", method: "get", handlers: 2 },
    { path: "/admin/adjust", method: "post", handlers: 2 },
  ]);

  assert.deepEqual(routeInfo(paymentsRoutes), [
    { path: "/pay", method: "post", handlers: 1 },
    { path: "/payment-success", method: "post", handlers: 1 },
  ]);
});

test("user registration keeps invalid-input response without database access", async () => {
  const usersService = require("../src/modules/users/users.service");

  assert.deepEqual(await usersService.register({}), {
    statusCode: 400,
    body: {
      status: false,
      message: "Name, email and password are required.",
    },
  });
});

test("KYC service preserves the all-record aliases and seller URL shape", async (t) => {
  const previousRepository = require.cache[kycRepositoryPath];
  const previousService = require.cache[kycServicePath];

  t.after(() => {
    if (previousRepository) {
      require.cache[kycRepositoryPath] = previousRepository;
    } else {
      delete require.cache[kycRepositoryPath];
    }

    if (previousService) {
      require.cache[kycServicePath] = previousService;
    } else {
      delete require.cache[kycServicePath];
    }
  });

  const row = {
    seller_id: 3,
    document_status: "submitted",
    storage_path: "/uploads/kyc/document.pdf",
  };
  require.cache[kycRepositoryPath] = {
    id: kycRepositoryPath,
    filename: kycRepositoryPath,
    loaded: true,
    exports: {
      async listAll() {
        return [row];
      },
      async listBySeller() {
        return [row];
      },
    },
  };
  delete require.cache[kycServicePath];

  const kycService = require(kycServicePath);
  const baseUrl = "https://api.example.test";

  assert.deepEqual(await kycService.listAll(baseUrl), [
    {
      ...row,
      status: "submitted",
      kyc_status: "submitted",
      document_url: `${baseUrl}/uploads/kyc/document.pdf`,
    },
  ]);
  assert.deepEqual(await kycService.listBySeller(3, baseUrl), [
    {
      ...row,
      status: "submitted",
      document_url: `${baseUrl}/uploads/kyc/document.pdf`,
    },
  ]);
});

test("order creation keeps validation errors before database access", async () => {
  const ordersService = require("../src/modules/orders/orders.service");

  assert.deepEqual(await ordersService.create(7, {}), {
    statusCode: 400,
    body: {
      success: false,
      message: "Customer name, phone and address are required",
    },
  });
});

test("wallet passbook rejects invalid dates before database access", async () => {
  const walletService = require("../src/modules/wallet/wallet.service");

  assert.deepEqual(await walletService.getSellerPassbook(5, {
    from: "2025-02-30",
  }), {
    statusCode: 400,
    body: {
      success: false,
      message: "Invalid start date. Use YYYY-MM-DD.",
    },
  });
});

test("registration payment rejects incomplete input before database access", async () => {
  const paymentsService = require("../src/modules/payments/payments.service");

  assert.deepEqual(
    await paymentsService.createRegistrationOrder({}),
    {
      statusCode: 400,
      body: {
        success: false,
        message: "Please enter all required seller details correctly.",
      },
    }
  );
});
