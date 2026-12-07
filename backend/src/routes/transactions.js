import { Router } from "express";
import { pool } from "../db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

// Aturan poin (ubah sesuai kesepakatan tim)
const RUPIAH_PER_POINT = 1000; // tiap Rp1.000 = 1 poin
const XP_PER_POINT = 1;        // 1 poin = 1 XP

// POST /api/transactions   (kasir/admin)
// body: { member_code?: "ILMxxxx", payment: "cash", items: [{ menu_item_id, qty }] }
router.post("/", authenticate, requireRole("kasir", "admin"), async (req, res, next) => {
  const { member_code, payment = "cash", items } = req.body;
  if (!Array.isArray(items) || items.length === 0)
    return res.status(400).json({ error: "items wajib diisi" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // harga diambil dari DB, bukan dari client
    const ids = items.map((i) => i.menu_item_id);
    const menu = await client.query(
      "SELECT id, price FROM menu_items WHERE id = ANY($1) AND is_active",
      [ids]
    );
    const priceOf = Object.fromEntries(menu.rows.map((m) => [m.id, Number(m.price)]));

    let total = 0;
    for (const it of items) {
      if (!priceOf[it.menu_item_id] && priceOf[it.menu_item_id] !== 0)
        throw Object.assign(new Error(`Menu ${it.menu_item_id} tidak valid`), { status: 400 });
      if (!Number.isInteger(it.qty) || it.qty <= 0)
        throw Object.assign(new Error("qty harus bilangan bulat > 0"), { status: 400 });
      total += priceOf[it.menu_item_id] * it.qty;
    }

    let memberId = null;
    if (member_code) {
      const m = await client.query(
        "SELECT user_id FROM members WHERE member_code = $1 FOR UPDATE",
        [member_code.toUpperCase()]
      );
      if (!m.rows[0]) throw Object.assign(new Error("Member tidak ditemukan"), { status: 404 });
      memberId = m.rows[0].user_id;
    }

    const points = memberId ? Math.floor(total / RUPIAH_PER_POINT) : 0;
    const xp = points * XP_PER_POINT;

    const trx = await client.query(
      `INSERT INTO transactions (member_id, cashier_id, total, payment, points_earned, xp_earned)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, total, points_earned, xp_earned, created_at`,
      [memberId, req.user.id, total, payment, points, xp]
    );
    const trxId = trx.rows[0].id;

    for (const it of items) {
      await client.query(
        `INSERT INTO transaction_items (transaction_id, menu_item_id, qty, unit_price)
         VALUES ($1,$2,$3,$4)`,
        [trxId, it.menu_item_id, it.qty, priceOf[it.menu_item_id]]
      );
      // kurangi stok bahan sesuai resep
      await client.query(
        `INSERT INTO stock_movements (ingredient_id, type, qty, reference, created_by)
         SELECT r.ingredient_id, 'out', -(r.qty_per_serving * $2), $3, $4
         FROM recipes r WHERE r.menu_item_id = $1`,
        [it.menu_item_id, it.qty, `TRX-${trxId}`, req.user.id]
      );
      await client.query(
        `UPDATE ingredients i
         SET current_stock = GREATEST(0, i.current_stock - r.qty_per_serving * $2)
         FROM recipes r WHERE r.menu_item_id = $1 AND r.ingredient_id = i.id`,
        [it.menu_item_id, it.qty]
      );
    }

    if (memberId && points > 0) {
      await client.query(
        `INSERT INTO point_ledger (member_id, type, points_delta, xp_delta, transaction_id, note)
         VALUES ($1,'earn',$2,$3,$4,'Poin dari transaksi')`,
        [memberId, points, xp, trxId]
      );
      await client.query(
        `UPDATE members SET points = points + $2, xp = xp + $3,
           level_id = (SELECT id FROM levels WHERE min_xp <= members.xp + $3
                       ORDER BY min_xp DESC LIMIT 1)
         WHERE user_id = $1`,
        [memberId, points, xp]
      );
    }

    await client.query("COMMIT");
    res.status(201).json(trx.rows[0]);
  } catch (e) {
    await client.query("ROLLBACK");
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  } finally {
    client.release();
  }
});

export default router;
