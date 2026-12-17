const multer = require("multer");
const { v4: uuidv4 } = require("uuid");

const storage = multer.diskStorage({
  destination: (req, file, callback) => {
    callback(null, "public/images");
  },
  filename: (req, file, callback) => {
    const extension = file.originalname.slice(
      file.originalname.lastIndexOf(".")
    );

    callback(null, `${uuidv4()}${extension}`);
  },
});

module.exports = multer({ storage });
