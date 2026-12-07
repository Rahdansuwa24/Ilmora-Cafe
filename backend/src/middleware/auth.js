import jwt from "jsonwebtoken";

export function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Token tidak ada" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Token tidak valid atau kedaluwarsa" });
  }
}

export const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : res.status(403).json({ error: "Akses ditolak" });

// Untuk tim DS / AI: kirim header  x-api-key: <DS_API_KEY>
export function requireApiKey(req, res, next) {
  if (!process.env.DS_API_KEY || req.headers["x-api-key"] !== process.env.DS_API_KEY) {
    return res.status(401).json({ error: "API key salah" });
  }
  next();
}
