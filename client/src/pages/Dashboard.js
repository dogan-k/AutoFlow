import "../styles/Dashboard.css";

function Dashboard() {
  return (
      <div className="dashboard">

            <h1>DUFFY ERP</h1>

                  <p className="welcome">
                          Hoş geldiniz.
                                </p>

                                      <div className="dashboard-grid">

                                              <div className="dashboard-card">
                                                        <h3>🏢 Firmalar</h3>
                                                                  <h2>0</h2>
                                                                          </div>

                                                                                  <div className="dashboard-card">
                                                                                            <h3>👥 Personeller</h3>
                                                                                                      <h2>0</h2>
                                                                                                              </div>

                                                                                                                      <div className="dashboard-card">
                                                                                                                                <h3>🚗 Araçlar</h3>
                                                                                                                                          <h2>0</h2>
                                                                                                                                                  </div>

                                                                                                                                                          <div className="dashboard-card">
                                                                                                                                                                    <h3>📋 Operasyonlar</h3>
                                                                                                                                                                              <h2>0</h2>
                                                                                                                                                                                      </div>

                                                                                                                                                                                            </div>

                                                                                                                                                                                                </div>
                                                                                                                                                                                                  );
                                                                                                                                                                                                  }

                                                                                                                                                                                                  export default Dashboard;