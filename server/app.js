const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({
      app: "DUFFY",
          status: "running",
              message: "DUFFY API çalışıyor"
                });
                });

                app.get("/api/health", (req, res) => {
                  res.json({
                      success: true,
                          message: "Sistem sağlıklı"
                            });
                            });

                            app.post("/api/login", (req, res) => {
                              const { email, password } = req.body;

                                if (!email || !password) {
                                    return res.status(400).json({
                                          success: false,
                                                message: "Email ve şifre gerekli"
                                                    });
                                                      }

                                                        return res.json({
                                                            success: true,
                                                                message: "Demo giriş başarılı",
                                                                    token: "demo-token",
                                                                        user: {
                                                                              id: 1,
                                                                                    name: "Demo Kullanıcı",
                                                                                          company: "DUFFY Demo"
                                                                                              }
                                                                                                });
                                                                                                });

                                                                                                app.listen(PORT, () => {
                                                                                                  console.log(`DUFFY API ${PORT} portunda çalışıyor.`);
                                                                                                  });