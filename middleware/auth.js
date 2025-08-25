const APP_KEY_HEADER = process.env.APP_KEY_HEADER;
const { verifyToken } = require("./jwtauth");

module.exports = (req, res, next) => {
  
  const clientKey = req.headers["x-app-key"];
  if (clientKey !== APP_KEY_HEADER) {
    return res.status(403).json({
      success: false,
      message: "Unauthorized origin",
    });
  }

  const token = req.headers.authorization?.split(" ")[1];
  if (!token) {
    return res.status(440).json({
      success: false,
      message: "No token provided",
    });
  }

  try {
    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(440).json({
      success: false,
      message: "Invalid token",
    });
  }
};
