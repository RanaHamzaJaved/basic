const signupService = require("./signupService.js");
const {
  FailedResponse,
  checkMissing,
  ValidResponse,
} = require("../../../utils/http.js");
const APP_KEY_HEADER = process.env.APP_KEY_HEADER;

class SignUpController {
  
  async signUp(req, res) {
    try {

      if (req.headers["x-app-key"] !== APP_KEY_HEADER) {
        return res.status(403).json({
            success: false,
            message: "Unauthorized origin",
          });      
      }

      const result = await signupService.signup(req.body);

      if (!result.success) {
        return res.status(400).json(new FailedResponse(result.message, {
          step : result.step || false
        }));
      }

      return res.status(200).json(
        new ValidResponse(result.message, {
          token: result.token,
          user: result.user,
          step : result.step
        })
      );
    } catch (err) {
      console.error("SignUp Error:", err);
      return res.status(500).json(
        new FailedResponse("Something went wrong", { error: err.message })
      );
    }
  }
}

module.exports = new SignUpController();
