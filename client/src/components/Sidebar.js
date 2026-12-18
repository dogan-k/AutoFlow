import { NavLink } from "react-router-dom";
import "../styles/Sidebar.css";

function Sidebar() {

  const menuItems = [
      {
            name: "Gösterge Paneli",
                  icon: "🏠",
                        path: "/"
                            },
                                {
                                      name: "Firmalar",
                                            icon: "🏢",
                                                  path: "/companies"
                                                      },
                                                          {
                                                                name: "Personeller",
                                                                      icon: "👥",
                                                                            path: "/personnel"
                                                                                },
                                                                                    {
                                                                                          name: "İK Yönetimi",
                                                                                          icon: "🧑‍💼",
                                                                                          path: "/hr"
                                                                                    },
                                                                                    {
                                                                                          name: "İzin Yönetimi",
                                                                                          icon: "🗓️",
                                                                                          path: "/leaves"
                                                                                    },
                                                                                    {
                                                                                          name: "Puantaj ve Vardiya",
                                                                                          icon: "⏱️",
                                                                                          path: "/attendance"
                                                                                    },
                                                                                    {
                                                                                          name: "Operasyonlar",
                                                                                                icon: "📋",
                                                                                                      path: "/operations"
                                                                                                          },
                                                                                                          {
                                                                                                              name: "Araçlar",
                                                                                                                icon: "🚚",
                                                                                                                  path: "/vehicles"
                                                                                                                  },
                                                                                                          
                                                                                                              {
                                                                                                                    name: "Evraklar",
                                                                                                                          icon: "📂",
                                                                                                                                path: "/documents"
                                                                                                                                    },
                                                                                                                                        {
                                                                                                                                              name: "Takvim",
                                                                                                                                                    icon: "📅",
                                                                                                                                                          path: "/calendar"
                                                                                                                                                              },
                                                                                                                                                                  {
                                                                                                                                                                        name: "Raporlar",
                                                                                                                                                                              icon: "📊",
                                                                                                                                                                                    path: "/reports"
                                                                                                                                                                                        },
                                                                                                                                                                                            {
                                                                                                                                                                                                  name: "Ayarlar",
                                                                                                                                                                                                        icon: "⚙️",
                                                                                                                                                                                                              path: "/settings"
                                                                                                                                                                                                                  }
                                                                                                                                                                                                                    ];


                                                                                                                                                                                                                      return (

                                                                                                                                                                                                                          <aside className="sidebar">

                                                                                                                                                                                                                                <div className="sidebar-logo">
                                                                                                                                                                                                                                        DUFFY ERP
                                                                                                                                                                                                                                              </div>


                                                                                                                                                                                                                                                    <nav>

                                                                                                                                                                                                                                                            {
                                                                                                                                                                                                                                                                      menuItems.map((item) => (

                                                                                                                                                                                                                                                                                  <NavLink
                                                                                                                                                                                                                                                                                                key={item.path}
                                                                                                                                                                                                                                                                                                              to={item.path}
                                                                                                                                                                                                                                                                                                                            className="menu-item"
                                                                                                                                                                                                                                                                                                                                        >

                                                                                                                                                                                                                                                                                                                                                      <span className="menu-icon">
                                                                                                                                                                                                                                                                                                                                                                      {item.icon}
                                                                                                                                                                                                                                                                                                                                                                                    </span>

                                                                                                                                                                                                                                                                                                                                                                                                  <span>
                                                                                                                                                                                                                                                                                                                                                                                                                  {item.name}
                                                                                                                                                                                                                                                                                                                                                                                                                                </span>

                                                                                                                                                                                                                                                                                                                                                                                                                                            </NavLink>

                                                                                                                                                                                                                                                                                                                                                                                                                                                      ))
                                                                                                                                                                                                                                                                                                                                                                                                                                                              }

                                                                                                                                                                                                                                                                                                                                                                                                                                                                    </nav>

                                                                                                                                                                                                                                                                                                                                                                                                                                                                        </aside>

                                                                                                                                                                                                                                                                                                                                                                                                                                                                          );

                                                                                                                                                                                                                                                                                                                                                                                                                                                                          }

                                                                                                                                                                                                                                                                                                                                                                                                                                                                          export default Sidebar;