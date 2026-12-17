const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("seller product image uploads to the directory served by its database URL", async () => {
  const uploadDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "dropsy-seller-product-upload-")
  );
  const previousUploadDir = process.env.PRODUCT_UPLOAD_DIR;
  process.env.PRODUCT_UPLOAD_DIR = uploadDir;

  const poolPath = require.resolve("../src/config/database");
  const invoiceServicePath = require.resolve("../src/routes/invoiceService");
  const sellerProductPath = require.resolve("../src/routes/sellerproduct");
  const previousModules = new Map(
    [poolPath, invoiceServicePath, sellerProductPath].map((modulePath) => [
      modulePath,
      require.cache[modulePath],
    ])
  );

  let insertedProduct;
  const fakePool = {
    async query(sql, values = []) {
      const query = sql.replace(/\s+/g, " ").trim().toLowerCase();

      if (query.includes("from seller_login_sessions")) {
        const expectedToken = crypto
          .createHash("sha256")
          .update("test-session-token")
          .digest("hex");
        assert.equal(values[0], expectedToken);
        return [[{ seller_id: 42 }], []];
      }

      if (query.includes("where sku = ?")) {
        return [[], []];
      }

      if (query.startsWith("insert into dropshy_seller_products")) {
        insertedProduct = {
          id: 501,
          seller_id: values[0],
          product_name: values[1],
          sku: values[2],
          product_image: values[15],
          product_images: values[16],
          status: "pending",
        };
        return [{ insertId: insertedProduct.id }, []];
      }

      if (query.includes("where id = ? and seller_id = ?")) {
        return [[insertedProduct], []];
      }

      throw new Error(`Unexpected fake database query: ${query}`);
    },
  };

  function setModule(modulePath, exports) {
    require.cache[modulePath] = {
      id: modulePath,
      filename: modulePath,
      loaded: true,
      exports,
    };
  }

  setModule(poolPath, fakePool);
  setModule(invoiceServicePath, { ensureInvoice: async () => {} });

  let server;
  try {
    const sellerProducts = require("../src/routes/sellerproduct");
    const app = express();
    app.use("/api/seller-products", sellerProducts);
    app.use("/uploads/products", express.static(uploadDir));

    server = await new Promise((resolve, reject) => {
      const listeningServer = app.listen(0, "127.0.0.1", () => {
        resolve(listeningServer);
      });
      listeningServer.on("error", reject);
    });

    const form = new FormData();
    form.set("product_name", "Test product");
    form.set("category_name", "Test category");
    form.set("selling_price", "25");
    form.set("wholesale_price", "10");
    form.set("mrp", "30");
    form.set("stock_quantity", "3");
    form.append(
      "product_image",
      new Blob(["test image bytes"], { type: "image/png" }),
      "test.png"
    );

    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/seller-products`,
      {
        method: "POST",
        headers: { authorization: "Bearer test-session-token" },
        body: form,
      }
    );

    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.success, true);

    const imageUrl = result.product.product_image;
    assert.match(imageUrl, /^\/uploads\/products\/[^/]+\.png$/);
    assert.equal(insertedProduct.product_image, imageUrl);
    assert.deepEqual(JSON.parse(insertedProduct.product_images), [imageUrl]);

    const filename = path.basename(imageUrl);
    const storedFilePath = path.join(uploadDir, filename);
    assert.equal(path.dirname(storedFilePath), uploadDir);
    assert.equal(fs.existsSync(storedFilePath), true);

    const imageResponse = await fetch(
      `http://127.0.0.1:${server.address().port}${imageUrl}`
    );
    assert.equal(imageResponse.status, 200);
    assert.deepEqual(
      Buffer.from(await imageResponse.arrayBuffer()),
      Buffer.from("test image bytes")
    );
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }

    for (const [modulePath, previousModule] of previousModules) {
      if (previousModule) {
        require.cache[modulePath] = previousModule;
      } else {
        delete require.cache[modulePath];
      }
    }

    if (previousUploadDir === undefined) {
      delete process.env.PRODUCT_UPLOAD_DIR;
    } else {
      process.env.PRODUCT_UPLOAD_DIR = previousUploadDir;
    }

    fs.rmSync(uploadDir, { recursive: true, force: true });
  }
});
