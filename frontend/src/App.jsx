import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { StaffLayout } from "./components/staff/StaffLayout";
import { StateBox } from "./components/ui/primitives";
import { AdminAnalyticsPage } from "./pages/staff/AdminAnalyticsPage";
import { AdminForecastingPage } from "./pages/staff/AdminForecastingPage";
import { AdminGamificationPage } from "./pages/staff/AdminGamificationPage";
import { AdminMembersPage } from "./pages/staff/AdminMembersPage";
import { AdminPromosPage } from "./pages/staff/AdminPromosPage";
import { CashierPosPage } from "./pages/staff/CashierPosPage";
import { StaffLoginPage } from "./pages/staff/StaffLoginPage";
import { useLoyalty } from "./services/loyaltyStore";

const LegacyCustomerPreview = lazy(() => import("./pages/LegacyCustomerPreview"));

function RequireStaff({ children }) {
  const { session } = useLoyalty();
  if (!session || (session.role !== "admin" && session.role !== "kasir")) {
    return <Navigate to="/staff/login" replace />;
  }
  return children;
}

function RequireAdmin({ children }) {
  const { session } = useLoyalty();
  if (!session) return <Navigate to="/staff/login" replace />;
  if (session.role !== "admin") return <Navigate to="/staff/kasir" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/staff/login" replace />} />
        <Route path="/staff/login" element={<StaffLoginPage />} />

        <Route
          path="/staff"
          element={
            <RequireStaff>
              <StaffLayout />
            </RequireStaff>
          }
        >
          <Route index element={<Navigate to="/staff/kasir" replace />} />
          <Route path="kasir" element={<CashierPosPage />} />
          <Route
            path="admin/members"
            element={
              <RequireAdmin>
                <AdminMembersPage />
              </RequireAdmin>
            }
          />
          <Route
            path="admin/gamifikasi"
            element={
              <RequireAdmin>
                <AdminGamificationPage />
              </RequireAdmin>
            }
          />
          <Route
            path="admin/promo"
            element={
              <RequireAdmin>
                <AdminPromosPage />
              </RequireAdmin>
            }
          />
          <Route
            path="admin/analitik"
            element={
              <RequireAdmin>
                <AdminAnalyticsPage />
              </RequireAdmin>
            }
          />
          <Route
            path="admin/forecasting"
            element={
              <RequireAdmin>
                <AdminForecastingPage />
              </RequireAdmin>
            }
          />
        </Route>

        <Route
          path="/customer-preview"
          element={
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center p-6">
                  <StateBox state="loading" title="Memuat pratinjau portal customer..." />
                </div>
              }
            >
              <LegacyCustomerPreview />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/staff/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
