const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {
  DEFAULT_PRODUCT_UPLOAD_PATH,
  resolveProductUploadPath,
} = require("../src/config/productStorage");

test("product storage uses the configured absolute directory", () => {
  const projectRoot = path.resolve("project");
  const configuredPath = path.resolve("custom-product-storage");

  assert.equal(
    resolveProductUploadPath(configuredPath, projectRoot),
    configuredPath
  );
});

test("product storage reads PRODUCT_UPLOAD_DIR from the environment", () => {
  const previousPath = process.env.PRODUCT_UPLOAD_DIR;
  const configuredPath = path.resolve("env-product-storage");

  try {
    process.env.PRODUCT_UPLOAD_DIR = configuredPath;
    assert.equal(resolveProductUploadPath(), configuredPath);
  } finally {
    if (previousPath === undefined) {
      delete process.env.PRODUCT_UPLOAD_DIR;
    } else {
      process.env.PRODUCT_UPLOAD_DIR = previousPath;
    }
  }
});

test("product storage resolves configured relative paths from the project root", () => {
  const projectRoot = path.resolve("project");

  assert.equal(
    resolveProductUploadPath("var/product-storage", projectRoot),
    path.resolve(projectRoot, "var/product-storage")
  );
});

test("product storage retains the existing default when no override is set", () => {
  const projectRoot = path.resolve("project");

  assert.equal(
    resolveProductUploadPath("", projectRoot),
    path.resolve(projectRoot, DEFAULT_PRODUCT_UPLOAD_PATH)
  );
});
