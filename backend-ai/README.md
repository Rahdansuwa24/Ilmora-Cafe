# Backend AI (`Python + FastAPI`)

Microservice AI untuk **Sistem Rekomendasi Menu**, **Forecasting Bahan Baku & Alert Stok Kritis**, serta **Chatbot Informasi Ilmora Cafe** (opsional).  
Status: **Fase 2** (diaktifkan setelah alur Fullstack & PostgreSQL di `backend-web/` stabil).

## Struktur (`app/`)
- `main.py` — Inisialisasi FastAPI, CORS, `/health`, dan registrasi router
- `core/` — Pengaturan environment, logging, `TTLCache`, dan retry `tenacity`
- `schemas/` — Model Pydantic v2 (Request/Response & `response_schema` Gemini)
- `routers/` — `APIRouter` (`/ai/recommendations`, `/ai/forecast`, `/ai/chat`)
- `services/` — Implementasi ML (`scikit-learn`, `statsmodels`) dan client `google-genai`

Lihat kontrak internal di [../docs/api-contract.md](../docs/api-contract.md) dan playbook FastAPI di [../docs/skills.md](../docs/skills.md).
