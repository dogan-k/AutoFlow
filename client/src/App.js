import { BrowserRouter, Routes, Route } from "react-router-dom";

import Header from "./components/Header";
import Sidebar from "./components/Sidebar";

import Dashboard from "./pages/Dashboard";
import Companies from "./pages/Companies";
import Personnel from "./pages/Personnel";
import Operations from "./pages/Operations";
import Documents from "./pages/Documents";
import Calendar from "./pages/Calendar";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";

import "./App.css";

function App() {
  return (
      <BrowserRouter>
            <Header />

                  <div className="layout">
                          <Sidebar />

                                  <main className="main">
                                            <Routes>
                                                        <Route path="/" element={<Dashboard />} />
                                                                    <Route path="/companies" element={<Companies />} />
                                                                                <Route path="/personnel" element={<Personnel />} />
                                                                                            <Route path="/operations" element={<Operations />} />
                                                                                                        <Route path="/documents" element={<Documents />} />
                                                                                                                    <Route path="/calendar" element={<Calendar />} />
                                                                                                                                <Route path="/reports" element={<Reports />} />
                                                                                                                                            <Route path="/settings" element={<Settings />} />
                                                                                                                                                      </Routes>
                                                                                                                                                              </main>
                                                                                                                                                                    </div>
                                                                                                                                                                        </BrowserRouter>
                                                                                                                                                                          );
                                                                                                                                                                          }

                                                                                                                                                                          export default App;