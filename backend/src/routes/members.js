import { Router } from "express";
import { query } from "../db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

// GET /api/members/me  -> profil member + level + kode QR
router.get("/me", authenticate, requireRole("member"), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT m.member_code, m.points, m.xp, lv.name AS level, m.joined_at
       FROM members m LEFT JOIN levels lv ON lv.id = m.level_id
       WHERE m.user_id = $1`,
      [req.user.id]
    );
    res.json(rows[0]);
  } catch (e) {
    next(e);
  }
});

// GET /api/members/me/transactions
router.get("/me/transactions", authenticate, requireRole("member"), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, total, payment, points_earned, xp_earned, created_at
       FROM transactions WHERE member_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    res.json(rows);
  } catch (e) {
    next(e);
  }
});

// GET /api/members/leaderboard  -> top 10 bulan ini
router.get("/leaderboard", authenticate, async (_req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT rank, name, xp_month FROM v_leaderboard_monthly
       WHERE month = date_trunc('month', CURRENT_DATE)::date
       ORDER BY rank LIMIT 10`
    );
    res.json(rows);
  } catch (e) {
    next(e);
  }
});

// GET /api/members/lookup/:code  -> kasir scan QR
router.get("/lookup/:code", authenticate, requireRole("kasir", "admin"), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT m.member_code, u.name, m.points, m.xp, lv.name AS level
       FROM members m JOIN users u ON u.id = m.user_id
       LEFT JOIN levels lv ON lv.id = m.level_id
       WHERE m.member_code = $1`,
      [req.params.code.toUpperCase()]
    );
    if (!rows[0]) return res.status(404).json({ error: "Member tidak ditemukan" });
    res.json(rows[0]);
  } catch (e) {
    next(e);
  }
});

export default router;
