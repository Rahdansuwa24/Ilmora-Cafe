# Ilmora Cafe — backend-ai (FastAPI)

Microservice AI untuk Ilmora Cafe (Capstone Asah 2026, Tim A26-CS189).
Mengikuti kontrak tim `docs/api-contract.md` §4 dan playbook
`docs/skills.md` §3. Dijalankan sebagai service `backend-ai` di
`docker-compose.yml` (profil `ai` / `full`).

## Masalah yang diselesaikan model

Ilmora Cafe belum punya sistem membership yang tahu kapan harus belanja
bahan dan berapa banyak yang harus dibeli. Layanan ini menjawab tiga
kebutuhan itu:

1. **Rekomendasi menu personal** — member yang sudah pernah beli
   mendapat saran menu lain yang mirip seleranya (content-based
   filtering); member baru mendapat menu populer.
2. **Forecasting bahan baku** — perkiraan kebutuhan bahan untuk
   `horizon_days` ke depan dan peringatan stok kritis (habis <= 2 hari).
3. **Chatbot** (opsional) — jawab pertanyaan seputar menu/promo dari
   data kafe, tolak sopan pertanyaan di luar konteks, teruskan keluhan
   ke pemilik kafe.

## Status

Versi `0.1.0` — setup Fase 4. Endpoint hidup dengan model baseline yang
diadaptasi dari prototipe lokal Minggu 1 (data dummy sintetis). Model
final diisi ulang dari data tim DS begitu diterima; skema request/response
tidak berubah. **Jangan dipakai untuk restock beneran sebelum data DS
masuk** — angka masih dari data sintetis + asumsi resep.

## Menjalankan

Lokal:

```bash
cp .env.example .env   # isi GEMINI_API_KEY bila mau narasi generatif
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

Docker (dari root repo):

```bash
docker compose --profile full up -d --build
```

`backend-web` memanggil service ini di `http://backend-ai:8000` saat
`AI_ENABLED=true`; bila service ini mati/timeout, `backend-web` memakai
fallback deterministik (kontrak §4).

## Endpoint

Semua respons memakai envelope tim: sukses
`{"success": true, "data": {...}, "meta": {...}}`, gagal
`{"success": false, "error": {"code", "message", "details"}}`.
Validasi payload otomatis (Pydantic v2, error 422).

### GET /health

```json
{"success": true, "data": {"status": "ok", "service": "backend-ai", "version": "0.1.0", "env": "development"}}
```

### POST /ai/recommendations

Request: `{"member_id": "ILM-001", "transaction_history": [{"menu_id": "M01", "qty": 2}], "menu_catalog": [{"menu_id": "M01", "name": "Es Kopi Ilmora", "tags": ["kopi", "dingin"]}], "top_n": 5}`

Respons (`data`): `{"strategy": "content_based" | "popular_fallback", "items": [{"menu_id", "name", "score", "reason"}]}`.
`score` = cosine similarity profil member vs menu (0–1); `null` pada
fallback populer.

### POST /ai/forecast/ingredients

Request: `{"usage_history": [{"date": "2026-11-01", "ingredient_id": "kopi", "qty": 0.5}], "current_stocks": [{"ingredient_id": "kopi", "name": "Biji Kopi", "stock": 20.5, "unit": "kg"}], "horizon_days": 7}`

Respons (`data`): `{"forecasts": [{"ingredient_id", "name", "predicted_need", "unit", "estimated_days_remaining"}], "critical_alerts": [{"ingredient_id", "name", "estimated_days_remaining", "severity"}], "manager_summary": "..."}`.
`severity`: `critical` (<= 2 hari) atau `warning` (<= 7 hari).
`manager_summary` deterministik bila `GEMINI_API_KEY` kosong; bila ada,
Gemini merangkai ulang dari angka yang sama (angka tidak pernah dihitung
LLM).

### POST /ai/chat

Request: `{"message": "Ada promo apa hari ini?", "context": {"menus": [...], "promos": [...], "cafe_info": {...}}}`

Respons (`data`): `{"reply": "...", "sources": [...]}`; `meta` berisi
`intent` dan `confidence`. Bila pesan di luar konteks kafe, dibalas
tolak sopan (guardrail) dengan `intent: "lainnya"`.

## Perbandingan model (metrik sama, data dummy sintetis)

Angka di bawah dari prototipe lokal Minggu 1 — arah, bukan putusan
final. Model final dibandingkan ulang pada data DS.

### Rekomendasi (content-based vs popular fallback)

| Konfigurasi | precision@5 | recall@5 |
| --- | --- | --- |
| Content-based (cosine similarity atas tag) | 0,100 | 0,301 |
| Popular fallback (member baru) | — | — |

Dipakai: content-based untuk member berriwayat, fallback populer untuk
member baru. Precision rendah karena data sintetis berpola acak.

### Forecasting (MA7 vs regresi linear, hold-out 7 hari terakhir)

| Konfigurasi | MAE total porsi | MAE porsi kopi |
| --- | --- | --- |
| MA7 (rata-rata bergerak 7 hari) | 3,41 | 1,27 |
| Regresi linear (indeks hari) | 3,41 | 1,42 |

Dipakai: **MA7** — seri pada total porsi, lebih baik pada kopi, dan tidak
mengekstrapolasi tren acak. Rencana: bandingkan lagi dengan Holt-Winters
(statsmodels) begitu data DS tiba.

### Chatbot intent (Naive Bayes vs TF-IDF centroid, 80 contoh, 16 uji)

| Konfigurasi | Akurasi uji | Macro F1 | Luar konteks ditolak |
| --- | --- | --- | --- |
| Naive Bayes (dipakai) | 0,688 | 0,654 | 10/10 |
| TF-IDF + centroid cosine | 0,625 | 0,533 | 7/10 |

Dipakai: **Naive Bayes** — macro F1 lebih tinggi dan guardrail menolak
10/10 pertanyaan luar konteks. Catatan: ambang guardrail (persentil-5
confidence latih, 0,9292) ketat — dengan ambang aktif, akurasi uji turun
ke 0,438 karena sebagian pertanyaan valid ikut ditolak. Ambang akan
dikalibrasi ulang pada data intent DS.

## Struktur

```
app/
  main.py            # FastAPI(), CORS, /health, register routers
  core/
    config.py        # BaseSettings (APP_ENV, PORT, GEMINI_API_KEY)
    logging.py
    cache.py         # TTLCache (hasil Gemini)
  schemas/           # Pydantic v2 — request/response kontrak §4
  routers/           # Tipis: recommendations, forecast, chat
  services/
    recommender.py   # Content-based cosine (scikit-learn) + fallback
    forecaster.py    # MA7 + regresi linear, alert stok kritis
    gemini_client.py # google-genai, response_schema, retry, cache
    chatbot.py       # Naive Bayes 4 intent + guardrail + RAG
    intent_examples.py  # 80 contoh latih (20/intent, seimbang)
```

## Variabel environment

Lihat `.env.example`: `APP_ENV`, `PORT`, `GEMINI_API_KEY` (opsional —
tanpa key, narasi memakai template deterministik; angka tetap sama).
Jangan commit file `.env` (sudah di `.dockerignore` dan `.gitignore`).

## Sumber data & batasan

- Model dilatih/divalidasi pada **data dummy sintetis** (generator lokal
  Faker/Pandas, 90 hari). Bukan data asli Ilmora Cafe.
- Resep menu→bahan (mis. gram kopi/porsi) masih asumsi; ganti dengan
  resep asli begitu data DS diterima.
- Kontrak yang dipakai adalah kontrak final tim
  (`docs/api-contract.md` §4) — bentuk endpoint di sini berbeda dari
  draf kontrak awal (`GET /recommendations`, `POST /forecast`).
