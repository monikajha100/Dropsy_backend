const test = require("node:test");
const assert = require("node:assert/strict");

const repositoryPath = require.resolve(
  "../src/modules/categories/categories.repository"
);
const servicePath = require.resolve(
  "../src/modules/categories/categories.service"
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

function loadService(repository) {
  setModule(repositoryPath, repository);
  delete require.cache[servicePath];
  return require(servicePath);
}

test("categories service groups active subcategories under their category", async (t) => {
  const previousRepository = require.cache[repositoryPath];
  const previousService = require.cache[servicePath];
  t.after(() => {
    restoreModule(repositoryPath, previousRepository);
    restoreModule(servicePath, previousService);
  });

  const service = loadService({
    async listActiveCategories() {
      return [{ id: 1 }, { id: 2 }];
    },
    async listActiveSubcategories() {
      return [
        { id: 11, category_id: 1 },
        { id: 22, category_id: 2 },
        { id: 33, category_id: 3 },
      ];
    },
  });

  assert.deepEqual(await service.list(), [
    { id: 1, subcategories: [{ id: 11, category_id: 1 }] },
    { id: 2, subcategories: [{ id: 22, category_id: 2 }] },
  ]);
});

test("categories service restores an inactive category instead of inserting", async (t) => {
  const previousRepository = require.cache[repositoryPath];
  const previousService = require.cache[servicePath];
  t.after(() => {
    restoreModule(repositoryPath, previousRepository);
    restoreModule(servicePath, previousService);
  });

  const calls = [];
  const service = loadService({
    async findActiveCategoryByName() {
      return null;
    },
    async findInactiveCategoryByName() {
      return { id: 9 };
    },
    async restoreCategory(id) {
      calls.push(["restore", id]);
    },
    async insertCategory() {
      calls.push(["insert"]);
      return 10;
    },
  });

  assert.deepEqual(await service.create("Restored"), {
    type: "restored",
    category: { id: 9, category_name: "Restored" },
  });
  assert.deepEqual(calls, [["restore", 9]]);
});

test("categories service reports active duplicates without writing", async (t) => {
  const previousRepository = require.cache[repositoryPath];
  const previousService = require.cache[servicePath];
  t.after(() => {
    restoreModule(repositoryPath, previousRepository);
    restoreModule(servicePath, previousService);
  });

  let writeCalled = false;
  const service = loadService({
    async findActiveCategoryByName() {
      return { id: 4 };
    },
    async findInactiveCategoryByName() {
      throw new Error("Inactive category lookup should not run");
    },
    async restoreCategory() {
      writeCalled = true;
    },
    async insertCategory() {
      writeCalled = true;
    },
  });

  assert.deepEqual(await service.create("Existing"), { type: "exists" });
  assert.equal(writeCalled, false);
});
