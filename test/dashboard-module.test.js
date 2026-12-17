const test = require("node:test");
const assert = require("node:assert/strict");

const servicePath = require.resolve(
  "../src/modules/dashboard/dashboard.service"
);
const controllerPath = require.resolve(
  "../src/modules/dashboard/dashboard.controller"
);

function setModule(modulePath, exports) {
  require.cache[modulePath] = {
    id: modulePath,
    filename: modulePath,
    loaded: true,
    exports,
  };
}

function restoreModule(modulePath, previousModule) {
  if (previousModule) {
    require.cache[modulePath] = previousModule;
  } else {
    delete require.cache[modulePath];
  }
}

function makeResponse() {
  return {
    statusCode: null,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function loadController(getOverview) {
  setModule(servicePath, { getOverview });
  delete require.cache[controllerPath];
  return require(controllerPath);
}

test("dashboard controller rejects invalid seller IDs before querying", async (t) => {
  const previousService = require.cache[servicePath];
  const previousController = require.cache[controllerPath];
  t.after(() => {
    restoreModule(servicePath, previousService);
    restoreModule(controllerPath, previousController);
  });

  let called = false;
  const controller = loadController(async () => {
    called = true;
  });
  const response = makeResponse();

  await controller.getOverview(
    { query: { sellerId: "invalid" } },
    response
  );

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.message, "Valid sellerId is required.");
  assert.equal(called, false);
});

test("dashboard controller returns the service result for a valid seller", async (t) => {
  const previousService = require.cache[servicePath];
  const previousController = require.cache[controllerPath];
  t.after(() => {
    restoreModule(servicePath, previousService);
    restoreModule(controllerPath, previousController);
  });

  const data = {
    seller: { id: 7 },
    stats: { totalOrders: 2 },
    recentOrders: [],
    recentShipments: [],
  };
  const controller = loadController(async (sellerId) => {
    assert.equal(sellerId, 7);
    return data;
  });
  const response = makeResponse();

  await controller.getOverview({ query: { sellerId: "7" } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, {
    success: true,
    message: "Dashboard data fetched successfully.",
    data,
  });
});
