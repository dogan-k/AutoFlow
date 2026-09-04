import "../styles/Header.css";

function Header() {
  return (
      <header className="header">

            <div className="header-left">
                    <h2>DUFFY ERP</h2>
                          </div>

                                <div className="header-right">

                                        <input
                                                  className="search-box"
                                                            type="text"
                                                                      placeholder="Ara..."
                                                                              />

                                                                                      <button className="notification-btn">
                                                                                                🔔
                                                                                                        </button>

                                                                                                                <div className="user-box">

                                                                                                                          <div className="avatar">
                                                                                                                                      D
                                                                                                                                                </div>

                                                                                                                                                          <div>
                                                                                                                                                                      <strong>Demo Kullanıcı</strong>
                                                                                                                                                                                  <br />
                                                                                                                                                                                              Yönetici
                                                                                                                                                                                                        </div>

                                                                                                                                                                                                                </div>

                                                                                                                                                                                                                      </div>

                                                                                                                                                                                                                          </header>
                                                                                                                                                                                                                            );
                                                                                                                                                                                                                            }

                                                                                                                                                                                                                            export default Header;