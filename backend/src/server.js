import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import menuRoutes from "./routes/menu.js";
import memberRoutes from "./routes/members.js";
import trxRoutes from "./routes/transactions.js";
import dsRoutes from "./routes/ds.js";

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") || true }));
app.use(express.json());

app.get("/", (_req, res) => res.json({ status: "ok", service: "ilmora-cafe-backend" }));
app.use("/api/auth", authRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/members", memberRoutes);
app.use("/api/transactions", trxRoutes);
app.use("/api/ds", dsRoutes);

app.use((_req, res) => res.status(404).json({ error: "Endpoint tidak ditemukan" }));
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Terjadi kesalahan server" });
});

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Server jalan di http://localhost:${port}`));
