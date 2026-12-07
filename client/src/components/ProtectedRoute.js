import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

    if (loading) {
        return (
              <div style={{ padding: "40px", textAlign: "center" }}>
                      Oturum kontrol ediliyor...
                            </div>
                                );
                                  }

                                    if (!isAuthenticated) {
                                        return <Navigate to="/login" replace />;
                                          }

                                            return children;
                                            }

                                            export default ProtectedRoute;