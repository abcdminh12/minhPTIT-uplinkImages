// server.js
require("dotenv").config();
const express = require("express");
const multer = require("multer");
const cloudinary = require("cloudinary").v2;
const cors = require("cors");
const streamifier = require("streamifier");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(__dirname + "/index.html");
});

app.use(cors());
app.use(express.json());

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "123456";

const MAX_FILES_LIMIT = 50;

const accounts = [
  {
    name: "Kho Chính (Cloudinary 1)",
    cloud_name: process.env.CLOUD_NAME_1,
    api_key: process.env.CLOUD_API_KEY_1,
    api_secret: process.env.CLOUD_API_SECRET_1,
  },
  {
    name: "Kho Dự Phòng 1 (Cloudinary 2)",
    cloud_name: process.env.CLOUD_NAME_2,
    api_key: process.env.CLOUD_API_KEY_2,
    api_secret: process.env.CLOUD_API_SECRET_2,
  },
  {
    name: "Kho Dự Phòng 2 (Cloudinary 3)",
    cloud_name: process.env.CLOUD_NAME_3,
    api_key: process.env.CLOUD_API_KEY_3,
    api_secret: process.env.CLOUD_API_SECRET_3,
  },
];

const setCloudinaryConfig = (index) => {
  const acc = accounts[index];

  if (!acc || !acc.cloud_name || !acc.api_key || !acc.api_secret) {
    return null;
  }

  try {
    cloudinary.config({
      cloud_name: acc.cloud_name,
      api_key: acc.api_key,
      api_secret: acc.api_secret,
    });
    return acc;
  } catch (e) {
    console.error("Lỗi config Cloudinary:", e);
    return null;
  }
};

app.get("/stats", async (req, res) => {
  const index = req.query.index || 0;

  const acc = setCloudinaryConfig(index);

  if (!acc) {
    return res.json({
      success: true,
      isEmpty: true,
      totalFiles: 0,
      storage: { used: 0, total: 0, percent: 0 },
    });
  }

  try {
    let totalFiles = 0;

    try {
      const checkResult = await cloudinary.search
        .expression(
          "resource_type:image OR resource_type:video OR resource_type:raw"
        )
        .max_results(1)
        .execute();
      totalFiles = checkResult.total_count;
    } catch (err) {
      console.log(`Cổng ${index} sai mật khẩu hoặc lỗi mạng:`, err.message);

      return res.json({
        success: true,
        isAuthError: true,
        totalFiles: 0,
        storage: { used: 0, total: 0, percent: 0 },
      });
    }

    let usageData = { used: 0, total: 25, percent: 0 };
    try {
      const usageResult = await cloudinary.api.usage();
      const usedCredits = usageResult.credits?.usage || 0;
      const limitCredits = usageResult.plan_limits?.credits || 25;
      usageData = {
        used: usedCredits.toFixed(2),
        total: limitCredits,
        percent: Math.min(100, Math.round((usedCredits / limitCredits) * 100)),
      };
    } catch (e) {}

    res.json({
      success: true,
      totalFiles: totalFiles,
      storage: usageData,
      files: { remaining: 50 - totalFiles, limit: 50 },
    });
  } catch (error) {
    res.json({ success: false, message: "Lỗi server nội bộ" });
  }
});

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

const getCloudinaryCount = async () => {
  try {
    const result = await cloudinary.search
      .expression("resource_type:image OR resource_type:video")
      .max_results(1)
      .execute();
    return result.total_count;
  } catch (error) {
    console.error("Lỗi đếm file:", error.message);
    return 0;
  }
};

app.get("/accounts", (req, res) => {
  const list = accounts
    .map((acc, index) => (acc.cloud_name ? { index, name: acc.name } : null))
    .filter((item) => item !== null);
  res.json({ success: true, accounts: list });
});

app.post("/upload", upload.single("myFile"), async (req, res) => {
  if (!req.file)
    return res.status(400).json({ success: false, message: "Chưa chọn file!" });

  const index = req.body.accountIndex || 0;
  const acc = setCloudinaryConfig(index);
  if (!acc)
    return res
      .status(500)
      .json({ success: false, message: "Lỗi cấu hình server." });

  const uploadStream = cloudinary.uploader.upload_stream(
    {
      folder: "upload_master",
      resource_type: "auto",
    },
    (error, result) => {
      if (error)
        return res.status(500).json({ success: false, message: error.message });
      res.json({
        success: true,
        data: {
          public_id: result.public_id,
          asset_id: result.asset_id,
          cloud_name: acc.cloud_name,
          filename: result.original_filename,
          secure_url: result.secure_url,
          resource_type: result.resource_type,
          format: result.format,
          bytes: result.bytes,
          created_at: result.created_at,
        },
      });
    }
  );
  streamifier.createReadStream(req.file.buffer).pipe(uploadStream);
});

app.post("/upload-url", async (req, res) => {
  const { url, accountIndex } = req.body;
  if (!url) return res.json({ success: false, message: "Thiếu URL" });

  const acc = setCloudinaryConfig(accountIndex || 0);
  if (!acc) return res.json({ success: false, message: "Lỗi cấu hình Cloud" });

  try {
    const result = await cloudinary.uploader.upload(url, {
      folder: "upload_master_url",
      resource_type: "auto",
    });

    res.json({
      success: true,
      data: {
        public_id: result.public_id,
        asset_id: result.asset_id,
        cloud_name: acc.cloud_name,
        filename: result.original_filename || "url_upload",
        secure_url: result.secure_url,
        resource_type: result.resource_type,
        format: result.format,
        bytes: result.bytes,
        created_at: result.created_at,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Lỗi: " + error.message });
  }
});

app.get("/stats", async (req, res) => {
  const index = req.query.index || 0;

  if (!accounts[index] || !accounts[index].cloud_name) {
    return res.json({
      success: true,
      totalFiles: 0,
      storage: { used: 0, total: 0, percent: 0 },
      message: "Chưa cấu hình Cloud này",
    });
  }

  const acc = setCloudinaryConfig(index);

  if (!acc) {
    return res.json({
      success: true,
      totalFiles: "Lỗi Config",
      storage: { used: 0, total: 0, percent: 0 },
    });
  }

  try {
    let totalFiles = 0;
    try {
      const resourcesResult = await cloudinary.api.resources({
        type: "upload",
        max_results: 1,
        resource_type: "auto",
      });

      const countResult = await cloudinary.search
        .expression(
          "resource_type:image OR resource_type:video OR resource_type:raw"
        )
        .max_results(1)
        .execute();
      totalFiles = countResult.total_count;
    } catch (err) {
      console.warn(
        `[Cảnh báo] Cloud ${acc.name} lỗi kết nối API:`,
        err.message
      );

      totalFiles = -1;
    }

    let usageData = { used: 0, total: 25, percent: 0 };
    if (totalFiles !== -1) {
      try {
        const usageResult = await cloudinary.api.usage();

        const rawUsed = usageResult.credits?.usage || 0;
        const usedCredits = Math.max(0, rawUsed);

        const limitCredits = usageResult.plan_limits?.credits || 25;
        usageData = {
          used: usedCredits.toFixed(2),
          total: limitCredits,
          percent: Math.min(
            100,
            Math.round((usedCredits / limitCredits) * 100)
          ),
        };
      } catch (err) {
        console.warn(
          "Không lấy được thông tin dung lượng (có thể do quyền hạn key):",
          err.message
        );
      }
    }

    res.json({
      success: true,
      totalFiles: totalFiles,
      storage: usageData,
      isAuthError: totalFiles === -1,
    });
  } catch (error) {
    console.error("Lỗi nghiêm trọng /stats:", error.message);

    res.json({ success: false, message: error.message });
  }
});

async function getFilesHandler(req, res, indexParam) {
  const index = indexParam || req.query.index || 0;

  const acc = setCloudinaryConfig(index);

  if (!acc) {
    return res.json({
      success: true,
      files: [],
      message: "Cổng này chưa được kết nối hoặc cấu hình sai.",
    });
  }

  try {
    const result = await cloudinary.search
      .expression(
        "resource_type:image OR resource_type:video OR resource_type:raw"
      )
      .sort_by("created_at", "desc")
      .max_results(500)
      .execute();

    res.json({ success: true, files: result.resources });
  } catch (e) {
    console.error(`Lỗi lấy danh sách file (Cổng ${index}):`, e.message);

    res.json({ success: false, message: e.message, files: [] });
  }
}

app.get("/files", (req, res) => getFilesHandler(req, res));

app.get("/admin/files/:index", (req, res) => {
  const token = req.headers["x-admin-pass"];
  if (token !== ADMIN_PASSWORD)
    return res.json({ success: false, message: "Sai mật khẩu Admin" });

  return getFilesHandler(req, res, req.params.index);
});

app.post("/admin/login", (req, res) => {
  const { password } = req.body;
  res.json({ success: password === ADMIN_PASSWORD });
});

app.delete("/admin/files/:index/:id", async (req, res) => {
  const token = req.headers["x-admin-pass"];
  if (token !== ADMIN_PASSWORD)
    return res.status(403).json({ success: false, message: "Forbidden" });

  const { index, id } = req.params;
  setCloudinaryConfig(index);

  try {
    const publicId = decodeURIComponent(id);
    let result = await cloudinary.uploader.destroy(publicId);

    if (result.result !== "ok") {
      result = await cloudinary.uploader.destroy(publicId, {
        resource_type: "video",
      });
    }
    if (result.result !== "ok") {
      result = await cloudinary.uploader.destroy(publicId, {
        resource_type: "raw",
      });
    }

    if (result.result === "ok" || result.result === "not found") {
      res.json({ success: true });
    } else {
      res.json({ success: false, message: result.result });
    }
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

app.post("/admin/rename", async (req, res) => {
  const token = req.headers["x-admin-pass"];
  if (token !== ADMIN_PASSWORD)
    return res.status(403).json({ success: false, message: "Forbidden" });

  const { accountIndex, fileId, newName } = req.body;
  setCloudinaryConfig(accountIndex);

  try {
    const result = await cloudinary.uploader.rename(fileId, newName);
    res.json({ success: true, data: result });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

app.post("/admin/delete-batch", async (req, res) => {
  const token = req.headers["x-admin-pass"];
  if (token !== ADMIN_PASSWORD)
    return res.json({ success: false, message: "Forbidden" });

  const { accountIndex, files } = req.body;
  setCloudinaryConfig(accountIndex);

  if (!files || !Array.isArray(files) || files.length === 0) {
    return res.json({ success: false, message: "Chưa chọn file nào." });
  }

  try {
    let deletedCount = 0;

    const deletePromises = files.map(async (file) => {
      try {
        const type = file.type || "image";
        await cloudinary.uploader.destroy(file.id, { resource_type: type });
        deletedCount++;
      } catch (err) {
        console.error(`Lỗi xóa file ${file.id}:`, err.message);
      }
    });

    await Promise.all(deletePromises);

    res.json({ success: true, count: deletedCount });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

app.get("/admin/stats-all", async (req, res) => {
  const token = req.headers["x-admin-pass"];
  if (token !== ADMIN_PASSWORD)
    return res.json({ success: false, message: "Forbidden" });

  try {
    const results = [];

    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];

      if (!acc.cloud_name) {
        results.push({
          index: i,
          name: acc.name || `Server ${i + 1}`,
          percent: 0,
          usedGB: 0,
          totalGB: 0,
          status: "empty",
        });
        continue;
      }

      try {
        cloudinary.config({
          cloud_name: acc.cloud_name,
          api_key: acc.api_key,
          api_secret: acc.api_secret,
        });

        const checkCount = await cloudinary.search
          .expression(
            "resource_type:image OR resource_type:video OR resource_type:raw"
          )
          .max_results(1)
          .execute();

        const realTotalFiles = checkCount.total_count;

        const usageResult = await cloudinary.api.usage();
        let rawUsed = usageResult.credits?.usage || 0;
        const total = usageResult.plan_limits?.credits || 25;

        if (realTotalFiles === 0) {
          rawUsed = 0;
        }

        let used = Math.max(0, rawUsed);
        let finalPercent = parseFloat(((used / total) * 100).toFixed(2));

        results.push({
          index: i,
          name: acc.name,
          usedGB: used.toFixed(2),
          totalGB: total,
          percent: finalPercent,
          status: "online",
        });
      } catch (err) {
        console.error(`Lỗi check stats server ${i}:`, err.message);
        results.push({
          index: i,
          name: acc.name,
          percent: 0,
          usedGB: 0,
          totalGB: 0,
          status: "error",
          message: "Lỗi kết nối",
        });
      }
    }

    res.json({ success: true, servers: results });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

app.post("/admin/empty-trash/:index", (req, res) => {
  res.json({ success: true, message: "Cloudinary tự động quản lý thùng rác." });
});

app.listen(port, () => {
  console.log(`Server Cloudinary đang chạy tại http://localhost:${port}`);
});
