import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  INITIAL_BATTLE_PASS,
  INITIAL_INGREDIENTS_FORECAST,
  INITIAL_MEMBERS,
  INITIAL_MISSIONS,
  INITIAL_PROMOS,
  INITIAL_REWARDS,
  INITIAL_ROULETTE_PRIZES,
  INITIAL_STAFFS,
  INITIAL_TRANSACTIONS,
  INITIAL_VOUCHERS,
  MENU_CATALOG
} from "../data/seedData";
import { isVoucherExpired, parseIlmoraQR, tierFromXp, uid } from "../lib/utils";

const STORAGE_KEY = "ilmora_staff_portal_v1";

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // fallback to seed
  }
  return null;
}

const DEFAULT_STATE = {
  session: null,
  staffs: INITIAL_STAFFS,
  members: INITIAL_MEMBERS,
  menus: MENU_CATALOG,
  battlePass: INITIAL_BATTLE_PASS,
  missions: INITIAL_MISSIONS,
  rewards: INITIAL_REWARDS,
  roulettePrizes: INITIAL_ROULETTE_PRIZES,
  vouchers: INITIAL_VOUCHERS,
  promos: INITIAL_PROMOS,
  transactions: INITIAL_TRANSACTIONS,
  ingredients: INITIAL_INGREDIENTS_FORECAST,
  conversionRatio: {
    idrPerUnit: 1000,
    pointsPerUnit: 1,
    xpPerUnit: 2
  }
};

const LoyaltyContext = createContext(null);

export function LoyaltyProvider({ children }) {
  const saved = useMemo(() => loadInitialState(), []);
  const [state, setState] = useState(() => ({ ...DEFAULT_STATE, ...(saved || {}) }));
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  const pushToast = (message, variant = "success") => {
    const id = uid("toast");
    setToasts((prev) => [...prev, { id, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  };

  const loginStaff = (email, password) => {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(password || "");
    if (!cleanEmail || !cleanPass) {
      return { ok: false, error: "Email dan kata sandi wajib diisi." };
    }
    const staff = state.staffs.find(
      (s) => s.email.toLowerCase() === cleanEmail && s.pass === cleanPass
    );
    if (!staff) {
      return { ok: false, error: "Email atau kata sandi staff tidak valid." };
    }
    if (!staff.active) {
      return { ok: false, error: "Akun staff sedang dinonaktifkan oleh Admin." };
    }
    const session = {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      code: staff.code
    };
    setState((prev) => ({ ...prev, session }));
    pushToast(`Masuk sebagai ${staff.name} (${staff.role.toUpperCase()}).`);
    return { ok: true, session };
  };

  const logoutStaff = () => {
    setState((prev) => ({ ...prev, session: null }));
    pushToast("Sesi staff ditutup.");
  };

  const findMember = (query) => {
    const q = String(query || "").trim();
    if (!q) return null;
    const parsed = parseIlmoraQR(q);
    const upper = parsed?.code ? parsed.code.toUpperCase() : q.toUpperCase();
    return (
      state.members.find(
        (m) =>
          m.id.toUpperCase() === upper ||
          m.name.toLowerCase().includes(q.toLowerCase()) ||
          m.phone.replace(/\D/g, "").includes(q.replace(/\D/g, "") || "__none__")
      ) || null
    );
  };

  const createTransaction = ({ memberId, isGuest, cartItems, customAmount }) => {
    const totalFromCart = cartItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const amount = Number(customAmount) > 0 ? Number(customAmount) : totalFromCart;

    if (!amount || amount <= 0) {
      return { ok: false, error: "Pilih minimal 1 menu atau masukkan nominal transaksi lebih dari Rp 0." };
    }

    const member = !isGuest ? state.members.find((m) => m.id === memberId) : null;
    if (!isGuest && !member) {
      return { ok: false, error: "Member tidak ditemukan. Periksa ID Member atau aktifkan mode Non-Member." };
    }

    const { idrPerUnit, pointsPerUnit, xpPerUnit } = state.conversionRatio;
    const units = Math.floor(amount / Math.max(1, idrPerUnit));
    const pointsEarned = isGuest ? 0 : units * pointsPerUnit;
    const xpEarned = isGuest ? 0 : units * xpPerUnit;

    const itemsSummary =
      cartItems.length > 0
        ? cartItems.map((i) => `${i.qty}x ${i.name}`).join(", ")
        : "Transaksi Nominal Kasir";

    const tx = {
      id: uid("tx"),
      receiptNo: `TRX-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${String(state.transactions.length + 1).padStart(2, "0")}`,
      memberId: member ? member.id : null,
      memberName: member ? member.name : "Pelanggan Non-Member",
      isGuest: Boolean(isGuest),
      itemsSummary,
      amount,
      pointsEarned,
      xpEarned,
      cashierName: state.session?.name || "Kasir Ilmora",
      createdAt: Date.now()
    };

    let updatedMember = null;
    setState((prev) => {
      const nextMembers = prev.members.map((m) => {
        if (!member || m.id !== member.id) return m;
        const nextXp = m.xp + xpEarned;
        updatedMember = {
          ...m,
          points: m.points + pointsEarned,
          xp: nextXp,
          passXp: (m.passXp || 0) + xpEarned,
          tier: tierFromXp(nextXp),
          visits: m.visits + 1
        };
        return updatedMember;
      });
      const nextStaffs = prev.staffs.map((s) =>
        s.id === prev.session?.id ? { ...s, servedCount: (s.servedCount || 0) + 1 } : s
      );
      return {
        ...prev,
        members: nextMembers,
        staffs: nextStaffs,
        transactions: [tx, ...prev.transactions]
      };
    });

    pushToast(
      isGuest
        ? "Transaksi Non-Member berhasil dicatat."
        : `Transaksi berhasil. +${pointsEarned} Poin & +${xpEarned} XP masuk ke ${member.name}.`
    );

    return { ok: true, transaction: tx, memberAfter: updatedMember };
  };

  const lookupVoucher = (rawInput) => {
    const parsed = parseIlmoraQR(rawInput);
    const code = parsed?.code ? parsed.code.toUpperCase() : String(rawInput || "").trim().toUpperCase();
    if (!code) return null;
    return state.vouchers.find((v) => v.code.toUpperCase() === code) || null;
  };

  const redeemVoucher = (rawInput) => {
    const voucher = lookupVoucher(rawInput);
    if (!voucher) {
      return { ok: false, error: "Kode voucher tidak ditemukan di sistem." };
    }
    if (voucher.used) {
      return { ok: false, error: `Voucher ${voucher.code} sudah pernah dipakai.` };
    }
    if (isVoucherExpired(voucher)) {
      return { ok: false, error: `Voucher ${voucher.code} sudah kedaluwarsa.` };
    }

    const updated = {
      ...voucher,
      used: true,
      usedAt: Date.now(),
      redeemedBy: state.session?.name || "Kasir"
    };

    setState((prev) => ({
      ...prev,
      vouchers: prev.vouchers.map((v) => (v.id === voucher.id ? updated : v))
    }));
    pushToast(`Voucher ${voucher.label} (${voucher.code}) berhasil digunakan.`);
    return { ok: true, voucher: updated };
  };

  const adjustMember = (memberId, { deltaPoints = 0, deltaXp = 0, active }) => {
    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== memberId) return m;
        const nextPoints = Math.max(0, m.points + Number(deltaPoints || 0));
        const nextXp = Math.max(0, m.xp + Number(deltaXp || 0));
        return {
          ...m,
          points: nextPoints,
          xp: nextXp,
          tier: tierFromXp(nextXp),
          active: typeof active === "boolean" ? active : m.active
        };
      })
    }));
    pushToast(`Data member ${memberId} diperbarui.`);
  };

  const addStaff = ({ name, email, pass, role }) => {
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!name.trim() || !cleanEmail.includes("@") || String(pass || "").length < 6) {
      return { ok: false, error: "Nama, email valid, dan kata sandi min. 6 karakter wajib diisi." };
    }
    if (state.staffs.some((s) => s.email.toLowerCase() === cleanEmail)) {
      return { ok: false, error: "Email staff sudah terdaftar." };
    }
    const newStaff = {
      id: uid("st"),
      code: String(state.staffs.length + 1).padStart(2, "0"),
      name: name.trim(),
      email: cleanEmail,
      pass,
      role: role === "admin" ? "admin" : "kasir",
      active: true,
      servedCount: 0
    };
    setState((prev) => ({ ...prev, staffs: [...prev.staffs, newStaff] }));
    pushToast(`Akun ${newStaff.role} untuk ${newStaff.name} ditambahkan.`);
    return { ok: true };
  };

  const toggleStaffActive = (staffId) => {
    if (staffId === state.session?.id) {
      pushToast("Tidak dapat menonaktifkan akun yang sedang dipakai login.", "error");
      return;
    }
    setState((prev) => ({
      ...prev,
      staffs: prev.staffs.map((s) => (s.id === staffId ? { ...s, active: !s.active } : s))
    }));
    pushToast("Status akun staff diperbarui.");
  };

  const updateBattlePass = (payload) => {
    if (!payload.name?.trim() || !payload.startDate || !payload.endDate) {
      return { ok: false, error: "Nama Season, tanggal mulai, dan deadline wajib diisi." };
    }
    if (payload.endDate <= payload.startDate) {
      return { ok: false, error: "Tanggal berakhir harus lebih besar dari tanggal mulai." };
    }
    setState((prev) => ({
      ...prev,
      battlePass: {
        ...prev.battlePass,
        ...payload
      }
    }));
    pushToast("Pengaturan Season Battle Pass disimpan.");
    return { ok: true };
  };

  const savePassTier = (tier) => {
    if (!tier.level || Number(tier.level) < 1 || !tier.rewardLabel?.trim()) {
      return { ok: false, error: "Level dan label hadiah wajib diisi." };
    }
    setState((prev) => {
      const existing = prev.battlePass.tiers.some((t) => t.id === tier.id);
      const nextTiers = existing
        ? prev.battlePass.tiers.map((t) => (t.id === tier.id ? tier : t))
        : [...prev.battlePass.tiers, { ...tier, id: uid("tier") }];
      nextTiers.sort((a, b) => Number(a.level) - Number(b.level));
      return {
        ...prev,
        battlePass: { ...prev.battlePass, tiers: nextTiers }
      };
    });
    pushToast("Reward level Battle Pass disimpan.");
    return { ok: true };
  };

  const deletePassTier = (tierId) => {
    setState((prev) => ({
      ...prev,
      battlePass: {
        ...prev.battlePass,
        tiers: prev.battlePass.tiers.filter((t) => t.id !== tierId)
      }
    }));
    pushToast("Reward level Battle Pass dihapus.");
  };

  const saveMission = (mission) => {
    if (!mission.title?.trim() || Number(mission.targetValue) <= 0) {
      return { ok: false, error: "Judul misi dan target > 0 wajib diisi." };
    }
    setState((prev) => {
      const exists = prev.missions.some((m) => m.id === mission.id);
      const next = exists
        ? prev.missions.map((m) => (m.id === mission.id ? mission : m))
        : [...prev.missions, { ...mission, id: uid("m") }];
      return { ...prev, missions: next };
    });
    pushToast("Konfigurasi misi disimpan.");
    return { ok: true };
  };

  const deleteMission = (id) => {
    setState((prev) => ({ ...prev, missions: prev.missions.filter((m) => m.id !== id) }));
    pushToast("Misi dihapus.");
  };

  const saveReward = (reward) => {
    if (!reward.name?.trim() || Number(reward.cost) <= 0) {
      return { ok: false, error: "Nama reward dan biaya poin > 0 wajib diisi." };
    }
    setState((prev) => {
      const exists = prev.rewards.some((r) => r.id === reward.id);
      const next = exists
        ? prev.rewards.map((r) => (r.id === reward.id ? reward : r))
        : [...prev.rewards, { ...reward, id: uid("rw") }];
      return { ...prev, rewards: next };
    });
    pushToast("Katalog reward diperbarui.");
    return { ok: true };
  };

  const deleteReward = (id) => {
    setState((prev) => ({ ...prev, rewards: prev.rewards.filter((r) => r.id !== id) }));
    pushToast("Reward dihapus dari katalog.");
  };

  const saveRoulettePrize = (prize) => {
    if (!prize.label?.trim() || Number(prize.weight) <= 0) {
      return { ok: false, error: "Label hadiah dan bobot probabilitas > 0 wajib diisi." };
    }
    setState((prev) => {
      const exists = prev.roulettePrizes.some((p) => p.id === prize.id);
      const next = exists
        ? prev.roulettePrizes.map((p) => (p.id === prize.id ? prize : p))
        : [...prev.roulettePrizes, { ...prize, id: uid("rp") }];
      return { ...prev, roulettePrizes: next };
    });
    pushToast("Segmen hadiah Roulette disimpan.");
    return { ok: true };
  };

  const deleteRoulettePrize = (id) => {
    setState((prev) => ({
      ...prev,
      roulettePrizes: prev.roulettePrizes.filter((p) => p.id !== id)
    }));
    pushToast("Segmen Roulette dihapus.");
  };

  const updateConversionRatio = (ratio) => {
    if (Number(ratio.idrPerUnit) <= 0 || Number(ratio.pointsPerUnit) < 0 || Number(ratio.xpPerUnit) < 0) {
      return { ok: false, error: "Nilai rasio konversi tidak valid." };
    }
    setState((prev) => ({ ...prev, conversionRatio: ratio }));
    pushToast("Rasio perolehan Poin & XP diperbarui.");
    return { ok: true };
  };

  const savePromo = (promo) => {
    if (!promo.title?.trim() || !promo.code?.trim() || !promo.startDate || !promo.expiresAt) {
      return { ok: false, error: "Judul promo, kode, tanggal mulai, dan tanggal kedaluwarsa wajib diisi." };
    }
    if (promo.expiresAt < promo.startDate) {
      return { ok: false, error: "Tanggal kedaluwarsa tidak boleh lebih awal dari tanggal mulai." };
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    if (!promo.id && promo.expiresAt < todayStr) {
      return { ok: false, error: "Tanggal kedaluwarsa promo baru tidak boleh sudah lewat." };
    }
    setState((prev) => {
      const exists = prev.promos.some((p) => p.id === promo.id);
      const clean = { ...promo, code: promo.code.trim().toUpperCase() };
      const next = exists
        ? prev.promos.map((p) => (p.id === promo.id ? clean : p))
        : [{ ...clean, id: uid("pr") }, ...prev.promos];
      return { ...prev, promos: next };
    });
    pushToast("Promo dan siaran informasi berhasil disimpan.");
    return { ok: true };
  };

  const deletePromo = (id) => {
    setState((prev) => ({ ...prev, promos: prev.promos.filter((p) => p.id !== id) }));
    pushToast("Promo dihapus.");
  };

  const updateIngredientStock = (id, nextStock) => {
    const val = Number(nextStock);
    if (Number.isNaN(val) || val < 0) {
      return { ok: false, error: "Stok tidak boleh negatif." };
    }
    setState((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((ing) =>
        ing.id === id ? { ...ing, currentStock: val } : ing
      )
    }));
    pushToast("Simulasi stok bahan baku diperbarui.");
    return { ok: true };
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState((prev) => ({ ...DEFAULT_STATE, session: prev.session }));
    pushToast("Data simulasi dikembalikan ke setelan awal.");
  };

  const value = {
    ...state,
    toasts,
    pushToast,
    loginStaff,
    logoutStaff,
    findMember,
    createTransaction,
    lookupVoucher,
    redeemVoucher,
    adjustMember,
    addStaff,
    toggleStaffActive,
    updateBattlePass,
    savePassTier,
    deletePassTier,
    saveMission,
    deleteMission,
    saveReward,
    deleteReward,
    saveRoulettePrize,
    deleteRoulettePrize,
    updateConversionRatio,
    savePromo,
    deletePromo,
    updateIngredientStock,
    resetDemoData
  };

  return <LoyaltyContext.Provider value={value}>{children}</LoyaltyContext.Provider>;
}

export function useLoyalty() {
  const ctx = useContext(LoyaltyContext);
  if (!ctx) throw new Error("useLoyalty must be used inside LoyaltyProvider");
  return ctx;
}
