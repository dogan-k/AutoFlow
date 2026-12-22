
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import ProtectedRoute from "./components/ProtectedRoute";

import Dashboard from "./pages/Dashboard";
import Companies from "./pages/Companies";
import CompanyLocations from "./pages/CompanyLocations";
import Personnel from "./pages/Personnel";
import HRManagement from "./pages/HRManagement";
import LeaveManagement from "./pages/LeaveManagement";
import AttendanceManagement from "./pages/AttendanceManagement";
import AttendanceQR from "./pages/AttendanceQR";
import Operations from "./pages/Operations";
import Vehicles from "./pages/Vehicles";
import Documents from "./pages/Documents";
import Calendar from "./pages/Calendar";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import Login from "./pages/Login";

import { AuthProvider } from "./context/AuthContext";

import "./App.css";

function MainLayout() {
  return (
    <div className="layout">
        <Sidebar />
        <main className="main">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/companies" element={<Companies />} />
            <Route path="/company-locations" element={<CompanyLocations />} />
            <Route path="/personnel" element={<Personnel />} />
            <Route path="/hr" element={<HRManagement />} />
            <Route path="/leaves" element={<LeaveManagement />} />
            <Route path="/attendance" element={<AttendanceManagement />} />
            <Route path="/attendance/qr" element={<AttendanceQR />} />
            <Route path="/operations" element={<Operations />} />
            <Route path="/vehicles" element={<Vehicles />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
                    path="/*"
                    element={
                      <ProtectedRoute>
                        <>
                                      <Header />
                                      <MainLayout />
                        </>
                      </ProtectedRoute>
                    }
            />
          </Routes>
        </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      