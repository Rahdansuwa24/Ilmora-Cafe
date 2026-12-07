import { Router } from "express";
import { query } from "../db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

// GET /api/menu  (publik)
router.get("/", async (_req, res, next) => {
  try {
    const { rows } = await query(
      "SELECT id, name, category, price FROM menu_items WHERE is_active ORDER BY category, name"
    );
    res.json(rows);
  } catch (e) {
    next(e);
  }
});

// POST /api/menu  (admin)
router.post("/", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const { name, category, price } = req.body;
    if (!name || !category || price == null)
      return res.status(400).json({ error: "name, category, price wajib" });
    const { rows } = await query(
      "INSERT INTO menu_items (name, category, price) VALUES ($1,$2,$3) RETURNING *",
      [name, category, price]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    next(e);
  }
});

export default router;
